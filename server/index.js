import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import { createPaymentVerificationHandler } from "./paymentVerification.js";
import * as Sentry from "@sentry/node";
import mongoSanitize from "express-mongo-sanitize";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Razorpay from "razorpay";
import { requireAdmin, requireUser, publicUser } from "./authMiddleware.js";
import { Counter, Dish, Order, Restaurant, User } from "./models.js";
import { scrubSentryBreadcrumb, scrubSentryEvent } from "./sentryPrivacy.js";

const app = express();
const port = Number(process.env.PORT) || 5000;
const sentryDsn = process.env.SENTRY_DSN?.trim();
const sentryEnabled = Boolean(sentryDsn);
const isProduction = process.env.NODE_ENV === "production";
const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
const razorpayClient =
  razorpayKeyId && razorpayKeySecret
    ? new Razorpay({ key_id: razorpayKeyId, key_secret: razorpayKeySecret })
    : null;
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const dataPath = (filename) =>
  fileURLToPath(new URL(`../src/data/${filename}`, import.meta.url));
const defaultPageSize = 20;
const maxPageSize = 100;
const allowedOrderStatuses = new Set([
  "pending",
  "placed",
  "preparing",
  "out_for_delivery",
  "delivered",
  "cancelled",
]);
let server;
let shuttingDown = false;

app.set("trust proxy", trustProxy === null ? false : trustProxy);

if (sentryEnabled) {
  Sentry.init({
    dsn: sentryDsn,
    environment: process.env.NODE_ENV || "development",
    sendDefaultPii: false,
    beforeSend: scrubSentryEvent,
    beforeBreadcrumb: scrubSentryBreadcrumb,
  });
}

const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.originalUrl.split("?")[0] === "/api/auth/login",
  message: { message: "Too many API requests. Please try again later." },
});
const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again in 15 minutes." },
});

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
}));
app.use("/api", apiRateLimit);
app.use(express.json({ limit: "100kb" }));
const sanitizeRequest = mongoSanitize();
app.use((req, res, next) => {
  const sanitizableRequest = Object.create(req);
  Object.defineProperty(sanitizableRequest, "query", {
    configurable: true,
    enumerable: true,
    writable: true,
    value: { ...req.query },
  });
  sanitizeRequest(sanitizableRequest, res, (error) => {
    if (error) return next(error);
    Object.defineProperty(req, "query", {
      configurable: true,
      enumerable: true,
      value: sanitizableRequest.query,
    });
    return next();
  });
});

function createToken(user) {
  return jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "1d",
  });
}

function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseTrustProxy(value) {
  if (value === undefined || value.trim() === "") return false;
  const normalized = value.trim().toLowerCase();
  if (normalized === "false" || normalized === "0") return false;
  if (normalized === "true") return 1;
  const hopCount = Number(normalized);
  return Number.isInteger(hopCount) && hopCount >= 0 ? hopCount : null;
}

function getPagination(query) {
  const parsePositiveInteger = (value, fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  };
  const page = parsePositiveInteger(query.page, 1);
  const requestedLimit = parsePositiveInteger(query.limit, defaultPageSize);
  const limit =
    requestedLimit === null ? null : Math.min(requestedLimit, maxPageSize);
  const skip = page === null || limit === null ? null : (page - 1) * limit;

  if (page === null || limit === null || !Number.isSafeInteger(skip)) {
    return null;
  }
  return { page, limit, skip };
}

function paginationMetadata(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

function publicOrder(order) {
  const safeOrder = { ...order };
  const orderId = safeOrder._id.toString();
  const customer = safeOrder.customer;
  delete safeOrder._id;
  delete safeOrder.__v;
  delete safeOrder.customer;
  return {
    ...safeOrder,
    orderId,
    paymentMethod: safeOrder.paymentMethod || "COD",
    paymentStatus: safeOrder.paymentStatus || "cod",
    ...(customer && customer._id ? { customer: publicUser(customer) } : {}),
  };
}

async function buildOrderDetails(requestBody) {
  const body =
    requestBody && typeof requestBody === "object" && !Array.isArray(requestBody)
      ? requestBody
      : {};
  const deliveryAddress =
    typeof body.deliveryAddress === "string" ? body.deliveryAddress.trim() : "";
  const contactPhone =
    typeof body.contactPhone === "string" ? body.contactPhone.trim() : "";
  if (deliveryAddress.length < 10 || deliveryAddress.length > 300) {
    return { error: "Enter a delivery address between 10 and 300 characters." };
  }
  if (!/^[6-9]\d{9}$/.test(contactPhone)) {
    return { error: "Enter a valid 10-digit Indian mobile number." };
  }

  const requestedItems = body.items;
  if (
    !Array.isArray(requestedItems) ||
    requestedItems.length === 0 ||
    requestedItems.some(
      (item) =>
        !item ||
        typeof item !== "object" ||
        !Number.isInteger(Number(item.productId)) ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1 ||
        Number(item.quantity) > 99,
    )
  ) {
    return { error: "Your cart is empty or contains invalid quantities." };
  }

  const ids = [...new Set(requestedItems.map((item) => Number(item.productId)))];
  const dishes = await Dish.find({ productId: { $in: ids } }).lean();
  if (dishes.length !== ids.length) {
    return {
      error:
        "A dish in your cart is no longer available. Refresh the menu and try again.",
    };
  }
  const dishesById = new Map(dishes.map((dish) => [dish.productId, dish]));
  const items = requestedItems.map((item) => {
    const dish = dishesById.get(Number(item.productId));
    return {
      productId: dish.productId,
      productName: dish.productName,
      productPrice: dish.productPrice,
      quantity: Number(item.quantity),
      restaurantId: dish.restaurantId,
    };
  });
  const total = items.reduce(
    (sum, item) => sum + item.productPrice * item.quantity,
    0,
  );
  return { deliveryAddress, contactPhone, items, total };
}

async function seedDatabase() {
  const restaurants = JSON.parse(await readFile(dataPath("restaurants.json"), "utf8"));
  const dishes = JSON.parse(await readFile(dataPath("menu.json"), "utf8"));

  if ((await Restaurant.countDocuments()) === 0) {
    await Restaurant.insertMany(restaurants);
  }
  if ((await Dish.countDocuments()) === 0) {
    await Dish.insertMany(dishes);
  }
  const lastRestaurant = await Restaurant.findOne()
    .sort({ restaurantId: -1 })
    .select("restaurantId")
    .lean();
  await Counter.updateOne(
    { _id: "restaurant" },
    { $max: { value: lastRestaurant?.restaurantId || 0 } },
    { upsert: true },
  );
  const lastDish = await Dish.findOne().sort({ productId: -1 }).select("productId").lean();
  await Counter.updateOne(
    { _id: "dish" },
    { $max: { value: lastDish?.productId || 0 } },
    { upsert: true },
  );

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await User.updateOne(
      { email },
      {
        $setOnInsert: {
          name: process.env.ADMIN_NAME || "Administrator",
          email,
          phone: process.env.ADMIN_PHONE || "0000000000",
          passwordHash,
          role: "admin",
        },
      },
      { upsert: true },
    );
  }
}

function healthCheck(req, res) {
  const connected = mongoose.connection.readyState === 1;
  return res
    .status(connected ? 200 : 503)
    .json({ status: connected ? "ok" : "unavailable", database: connected ? "connected" : "disconnected" });
}

app.get("/health", healthCheck);
app.get("/api/health", healthCheck);

app.post("/api/auth/login", loginRateLimit, async (req, res) => {
  const body = req.body || {};
  if (
    typeof body.email !== "string" ||
    !validEmail(body.email.trim()) ||
    typeof body.password !== "string"
  ) {
    return res.status(400).json({ message: "Enter a valid email and password." });
  }
  const email = body.email.trim().toLowerCase();
  const password = body.password;
  if (Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({ message: "Password must be no more than 72 UTF-8 bytes." });
  }
  const user = await User.findOne({ email }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: "Wrong email or password." });
  }
  return res.json({ user: publicUser(user), token: createToken(user) });
});

app.get("/api/auth/me", requireUser, (req, res) => {
  res.json(publicUser(req.user));
});

app.post("/api/users", requireUser, requireAdmin, async (req, res) => {
  const body = req.body || {};
  if (
    typeof body.name !== "string" ||
    body.name.trim().length < 2 ||
    typeof body.email !== "string" ||
    !validEmail(body.email.trim()) ||
    typeof body.phone !== "string" ||
    !/^[6-9]\d{9}$/.test(body.phone.trim()) ||
    typeof body.password !== "string" ||
    Buffer.byteLength(body.password, "utf8") < 8 ||
    Buffer.byteLength(body.password, "utf8") > 72
  ) {
    return res.status(400).json({
      message: "Enter valid account details and a password between 8 and 72 UTF-8 bytes.",
    });
  }

  const email = body.email.trim().toLowerCase();
  if (await User.exists({ email })) {
    return res.status(409).json({ message: "This email is already registered." });
  }

  const user = await User.create({
    name: body.name.trim(),
    email,
    phone: body.phone.trim(),
    passwordHash: await bcrypt.hash(body.password, 12),
    role: "customer",
  });
  return res.status(201).json(publicUser(user));
});

app.get("/api/restaurants", async (req, res) => {
  res.json(await Restaurant.find().sort({ restaurantId: 1 }).lean());
});

function validateRestaurant(body = {}) {
  const rating = Number(body.rating);
  const costForTwo = Number(body.costForTwo);
  const deliveryFee = Number(body.deliveryFee);
  const freeDeliveryAbove = Number(body.freeDeliveryAbove);
  const minOrder = Number(body.minOrder);
  const cuisines = body.cuisines;
  const serviceablePincodes = body.serviceablePincodes;

  if (
    typeof body.name !== "string" ||
    body.name.trim().length < 2 ||
    typeof body.image !== "string" ||
    !body.image.trim() ||
    !Array.isArray(cuisines) ||
    cuisines.length === 0 ||
    cuisines.some((cuisine) => typeof cuisine !== "string" || !cuisine.trim()) ||
    !Number.isFinite(rating) ||
    rating < 0 ||
    rating > 5 ||
    typeof body.deliveryTime !== "string" ||
    !body.deliveryTime.trim() ||
    !Number.isFinite(costForTwo) ||
    costForTwo < 0 ||
    typeof body.area !== "string" ||
    !body.area.trim() ||
    typeof body.address !== "string" ||
    !body.address.trim() ||
    typeof body.pureVeg !== "boolean" ||
    !Array.isArray(serviceablePincodes) ||
    serviceablePincodes.length === 0 ||
    serviceablePincodes.some((pincode) => !/^\d{6}$/.test(String(pincode))) ||
    !Number.isFinite(deliveryFee) ||
    deliveryFee < 0 ||
    !Number.isFinite(freeDeliveryAbove) ||
    freeDeliveryAbove < 0 ||
    !Number.isFinite(minOrder) ||
    minOrder < 0
  ) {
    return null;
  }

  return {
    name: body.name.trim(),
    image: body.image.trim(),
    cuisines: cuisines.map((cuisine) => cuisine.trim()),
    rating,
    deliveryTime: body.deliveryTime.trim(),
    costForTwo,
    area: body.area.trim(),
    address: body.address.trim(),
    pureVeg: body.pureVeg,
    isOpen: true,
    serviceablePincodes: serviceablePincodes.map(String),
    deliveryFee,
    freeDeliveryAbove,
    minOrder,
  };
}

app.post("/api/restaurants", requireUser, requireAdmin, async (req, res) => {
  const restaurant = validateRestaurant(req.body);
  if (!restaurant) {
    return res.status(400).json({ message: "Enter valid restaurant details." });
  }
  const counter = await Counter.findOneAndUpdate(
    { _id: "restaurant" },
    { $inc: { value: 1 } },
    { new: true, upsert: true },
  );
  const created = await Restaurant.create({
    ...restaurant,
    restaurantId: counter.value,
  });
  return res.status(201).json(created.toObject());
});

app.get("/api/dishes", async (req, res) => {
  const pagination = getPagination(req.query);
  if (!pagination) {
    return res.status(400).json({ message: "page and limit must be positive integers." });
  }
  const [items, total] = await Promise.all([
    Dish.find()
      .sort({ productId: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Dish.countDocuments(),
  ]);
  return res.json({
    items,
    pagination: paginationMetadata(pagination.page, pagination.limit, total),
  });
});

function validateDish(body = {}) {
  const restaurantId = Number(body.restaurantId);
  const productPrice = Number(body.productPrice);
  const rating = Number(body.rating);
  const prepTime = Number(body.prepTime);
  const calories = Number(body.calories);
  const categories = body.categories;
  const ingredients = body.ingredients;

  if (
    !Number.isInteger(restaurantId) ||
    !Number.isFinite(productPrice) ||
    productPrice <= 0 ||
    typeof body.productName !== "string" ||
    body.productName.trim().length < 2 ||
    typeof body.productDescription !== "string" ||
    !body.productDescription.trim() ||
    typeof body.productImage !== "string" ||
    !body.productImage.trim() ||
    typeof body.cuisine !== "string" ||
    !body.cuisine.trim() ||
    !["veg", "egg", "nonveg"].includes(body.foodType) ||
    !Array.isArray(categories) ||
    categories.length === 0 ||
    categories.some((category) => typeof category !== "string" || !category.trim()) ||
    !Array.isArray(ingredients) ||
    ingredients.length === 0 ||
    ingredients.some((ingredient) => typeof ingredient !== "string" || !ingredient.trim()) ||
    !Number.isFinite(rating) ||
    rating < 0 ||
    rating > 5 ||
    !Number.isFinite(prepTime) ||
    prepTime < 0 ||
    !Number.isFinite(calories) ||
    calories < 0
  ) {
    return null;
  }

  return {
    restaurantId,
    productName: body.productName.trim(),
    productDescription: body.productDescription.trim(),
    productPrice,
    productImage: body.productImage.trim(),
    foodType: body.foodType,
    ingredients: ingredients.map(String),
    cuisine: String(body.cuisine || "").trim(),
    prepTime,
    calories,
    rating,
    categories: categories.map(String),
  };
}

app.post("/api/dishes", requireUser, requireAdmin, async (req, res) => {
  const dish = validateDish(req.body);
  if (!dish || !(await Restaurant.exists({ restaurantId: dish.restaurantId }))) {
    return res.status(400).json({ message: "Enter valid dish details and choose an existing restaurant." });
  }
  const counter = await Counter.findOneAndUpdate(
    { _id: "dish" },
    { $inc: { value: 1 } },
    { new: true, upsert: true },
  );
  const created = await Dish.create({ ...dish, productId: counter.value });
  return res.status(201).json(created.toObject());
});

app.put("/api/dishes/:productId", requireUser, requireAdmin, async (req, res) => {
  const productId = Number(req.params.productId);
  const dish = validateDish(req.body);
  if (!Number.isInteger(productId) || !dish || !(await Restaurant.exists({ restaurantId: dish.restaurantId }))) {
    return res.status(400).json({ message: "Enter valid dish details and choose an existing restaurant." });
  }
  const updated = await Dish.findOneAndUpdate(
    { productId },
    { ...dish, productId },
    { new: true, runValidators: true },
  );
  if (!updated) {
    return res.status(404).json({ message: "Dish not found." });
  }
  return res.json(updated.toObject());
});

app.delete("/api/dishes/:productId", requireUser, requireAdmin, async (req, res) => {
  const productId = Number(req.params.productId);
  const deleted = await Dish.findOneAndDelete({ productId });
  if (!deleted) {
    return res.status(404).json({ message: "Dish not found." });
  }
  return res.status(204).end();
});

app.post("/api/dishes/reset", requireUser, requireAdmin, async (req, res) => {
  const dishes = JSON.parse(await readFile(dataPath("menu.json"), "utf8"));
  await Dish.deleteMany({});
  await Dish.insertMany(dishes);
  return res.json(dishes);
});

app.post("/api/orders", requireUser, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Administrator accounts cannot place orders." });
  }
  const orderDetails = await buildOrderDetails(req.body);
  if (orderDetails.error) {
    return res.status(400).json({ message: orderDetails.error });
  }
  const order = await Order.create({
    customer: req.user._id,
    ...orderDetails,
    status: "placed",
  });
  return res.status(201).json({
    orderId: order._id.toString(),
    items: order.items,
    total: order.total,
    deliveryAddress: order.deliveryAddress,
    contactPhone: order.contactPhone,
    paymentMethod: order.paymentMethod || "COD",
    paymentStatus: order.paymentStatus || "cod",
    status: order.status,
    createdAt: order.createdAt,
  });
});

app.post("/api/payments/create-order", requireUser, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access is required." });
  }
  const orderDetails = await buildOrderDetails(req.body);
  if (orderDetails.error) {
    return res.status(400).json({ message: orderDetails.error });
  }
  if (!razorpayClient) {
    return res.status(503).json({ message: "Online payments are not configured." });
  }

  const amount = Math.round(orderDetails.total * 100);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return res.status(400).json({ message: "The order amount is invalid." });
  }
  const order = await Order.create({
    customer: req.user._id,
    ...orderDetails,
    paymentMethod: "ONLINE",
    paymentStatus: "pending",
    status: "placed",
  });

  let razorpayOrder;
  try {
    razorpayOrder = await razorpayClient.orders.create({
      amount,
      currency: "INR",
      receipt: order._id.toString(),
    });
    if (typeof razorpayOrder?.id !== "string" || !razorpayOrder.id) {
      throw new Error("Razorpay returned an invalid order.");
    }
  } catch {
    console.error("Razorpay order creation failed.");
    await Order.updateOne(
      { _id: order._id },
      { $set: { paymentStatus: "failed" } },
    );
    return res.status(502).json({
      message: "Unable to start online payment. Please try again.",
    });
  }

  order.razorpayOrderId = razorpayOrder.id;
  await order.save();
  return res.status(201).json({
    orderId: order._id.toString(),
    razorpayOrderId: razorpayOrder.id,
    amount,
    currency: "INR",
    keyId: razorpayKeyId,
  });
});

app.post(
  "/api/payments/verify",
  requireUser,
  createPaymentVerificationHandler({
    Order,
    keySecret: razorpayKeySecret,
    serializeOrder: (order) => publicOrder(order.toObject()),
  }),
);

app.get("/api/orders/me", requireUser, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access is required." });
  }
  const pagination = getPagination(req.query);
  if (!pagination) {
    return res.status(400).json({ message: "page and limit must be positive integers." });
  }
  const filter = { customer: req.user._id };
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .select("-customer")
      .lean(),
    Order.countDocuments(filter),
  ]);
  return res.json({
    items: orders.map(publicOrder),
    pagination: paginationMetadata(pagination.page, pagination.limit, total),
  });
});

app.get("/api/orders", requireUser, requireAdmin, async (req, res) => {
  const pagination = getPagination(req.query);
  if (!pagination) {
    return res.status(400).json({ message: "page and limit must be positive integers." });
  }
  const activeOrdersFilter = {
    paymentStatus: { $nin: ["pending", "failed"] },
  };
  const [orders, total] = await Promise.all([
    Order.find(activeOrdersFilter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("customer", "name email phone role")
      .lean(),
    Order.countDocuments(activeOrdersFilter),
  ]);
  return res.json({
    items: orders.map(publicOrder),
    pagination: paginationMetadata(pagination.page, pagination.limit, total),
  });
});

app.patch("/api/orders/:orderId/status", requireUser, requireAdmin, async (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body || {};
  if (!mongoose.isValidObjectId(orderId) || typeof status !== "string" || !allowedOrderStatuses.has(status)) {
    return res.status(400).json({ message: "Enter a valid order ID and status." });
  }

  const order = await Order.findByIdAndUpdate(
    orderId,
    { status },
    { new: true, runValidators: true },
  )
    .populate("customer", "name email phone role")
    .lean();
  if (!order) {
    return res.status(404).json({ message: "Order not found." });
  }
  return res.json(publicOrder(order));
});

app.use("/api", (req, res) =>
  res.status(404).json({ message: "API route not found." }),
);

app.use((err, req, res, next) => {
  console.error("API request failed", {
    method: req.method,
    path: req.path,
    error: err,
  });
  if (res.headersSent) {
    return next(err);
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "That record already exists." });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ message: "The submitted data is invalid." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "The request body is too large." });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "The request body must be valid JSON." });
  }
  const status = Number(err.status || err.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ message: "The request could not be processed." });
  }
  if (sentryEnabled) {
    Sentry.captureException(err);
  }
  return res.status(500).json({ message: "An unexpected server error occurred." });
});

async function start() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing.");
  }
  if (process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters.");
  }
  if (!process.env.MONGODB_URI?.trim()) {
    throw new Error("MONGODB_URI is missing.");
  }
  if (isProduction && !process.env.CLIENT_URL?.trim()) {
    throw new Error("CLIENT_URL is required when NODE_ENV=production.");
  }
  if (isProduction && !razorpayKeyId) {
    throw new Error("RAZORPAY_KEY_ID is required when NODE_ENV=production.");
  }
  if (isProduction && !razorpayKeySecret) {
    throw new Error("RAZORPAY_KEY_SECRET is required when NODE_ENV=production.");
  }
  if (allowedOrigins.includes("*")) {
    throw new Error("CLIENT_URL must contain explicit origins; '*' is not allowed.");
  }
  if (trustProxy === null) {
    throw new Error("TRUST_PROXY must be false, true, or a non-negative proxy hop count.");
  }
  if (allowedOrigins.some((origin) => {
    try {
      const parsed = new URL(origin);
      return !["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin;
    } catch {
      return true;
    }
  })) {
    throw new Error("Set CLIENT_URL to one or more comma-separated HTTP(S) origins without paths.");
  }
  if (isProduction && allowedOrigins.length === 0) {
    throw new Error("CLIENT_URL must contain at least one allowed origin in production.");
  }
  if (Boolean(process.env.ADMIN_EMAIL) !== Boolean(process.env.ADMIN_PASSWORD)) {
    throw new Error("Set both ADMIN_EMAIL and ADMIN_PASSWORD to create the administrator account.");
  }
  if (
    process.env.ADMIN_EMAIL &&
    (!validEmail(process.env.ADMIN_EMAIL.trim()) ||
      Buffer.byteLength(process.env.ADMIN_PASSWORD, "utf8") < 8 ||
      Buffer.byteLength(process.env.ADMIN_PASSWORD, "utf8") > 72)
  ) {
    throw new Error("Use a valid ADMIN_EMAIL and an ADMIN_PASSWORD between 8 and 72 UTF-8 bytes.");
  }
  const serverSelectionTimeoutMS = Number(
    process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS || 10000,
  );
  if (!Number.isInteger(serverSelectionTimeoutMS) || serverSelectionTimeoutMS < 1000) {
    throw new Error("MONGODB_SERVER_SELECTION_TIMEOUT_MS must be an integer of at least 1000.");
  }
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS,
    autoIndex: false,
  });
  const duplicateEmails = await User.aggregate([
    { $match: { email: { $type: "string" } } },
    {
      $group: {
        _id: { $toLower: { $trim: { input: "$email" } } },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]);
  if (duplicateEmails.length > 0) {
    throw new Error(
      "Startup blocked: duplicate user emails exist; resolve them before creating the unique email index.",
    );
  }
  try {
    await User.createIndexes();
  } catch (error) {
    if (error.code === 11000) {
      throw new Error(
        "Startup blocked: duplicate user emails prevented creation of the unique email index.",
        { cause: error },
      );
    }
    throw error;
  }
  await Order.createIndexes();
  await seedDatabase();
  server = app.listen(port, () => {
    console.log(`API server listening on http://localhost:${port}`);
  });
}

async function shutdown(signal, error, exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (error) {
    console.error(`Shutting down after ${signal}:`, error);
    if (sentryEnabled) Sentry.captureException(error);
  } else {
    console.log(`Received ${signal}; shutting down gracefully.`);
  }

  const timeout = setTimeout(() => {
    console.error("Graceful shutdown timed out.");
    process.exit(exitCode);
  }, 10000);

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((closeError) => (closeError ? reject(closeError) : resolve()));
      });
    }
    await mongoose.disconnect();
    if (sentryEnabled) await Sentry.flush(2000);
    clearTimeout(timeout);
    process.exit(exitCode);
  } catch (shutdownError) {
    console.error("Graceful shutdown failed:", shutdownError);
    clearTimeout(timeout);
    process.exit(exitCode);
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM", null, 0));
process.on("SIGINT", () => void shutdown("SIGINT", null, 0));
process.on("unhandledRejection", (error) =>
  void shutdown("unhandledRejection", error, 1),
);
process.on("uncaughtException", (error) =>
  void shutdown("uncaughtException", error, 1),
);

start().catch((error) => void shutdown("startup failure", error, 1));

import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { requireAdmin, requireUser, publicUser } from "./authMiddleware.js";
import { Counter, Dish, Order, Restaurant, User } from "./models.js";

const app = express();
const port = Number(process.env.PORT) || 5000;
const frontendOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";
const dataPath = (filename) =>
  fileURLToPath(new URL(`../src/data/${filename}`, import.meta.url));

app.use(helmet());
app.use(cors({ origin: frontendOrigin }));
app.use(express.json({ limit: "100kb" }));

function createToken(user) {
  return jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}

function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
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

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, phone, password } = req.body || {};
  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    !validEmail(email) ||
    typeof phone !== "string" ||
    !/^[6-9]\d{9}$/.test(phone.trim()) ||
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({ message: "Enter valid account details and a password between 8 and 72 UTF-8 bytes." });
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) {
    return res.status(409).json({ message: "This email is already registered. Please login." });
  }

  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    phone: phone.trim(),
    passwordHash: await bcrypt.hash(password, 12),
  });
  return res.status(201).json({ user: publicUser(user), token: createToken(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (Buffer.byteLength(password, "utf8") > 72) {
    return res.status(401).json({ message: "Wrong email or password." });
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

app.get("/api/restaurants", async (req, res) => {
  res.json(await Restaurant.find().sort({ restaurantId: 1 }).lean());
});

app.get("/api/dishes", async (req, res) => {
  res.json(await Dish.find().sort({ productId: 1 }).lean());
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
  const requestedItems = req.body && req.body.items;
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
    return res.status(400).json({ message: "Your cart is empty or contains invalid quantities." });
  }

  const ids = [...new Set(requestedItems.map((item) => Number(item.productId)))];
  const dishes = await Dish.find({ productId: { $in: ids } }).lean();
  if (dishes.length !== ids.length) {
    return res.status(400).json({ message: "A dish in your cart is no longer available. Refresh the menu and try again." });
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
  const total = items.reduce((sum, item) => sum + item.productPrice * item.quantity, 0);
  const order = await Order.create({ customer: req.user._id, items, total });
  return res.status(201).json({
    orderId: order._id.toString(),
    items: order.items,
    total: order.total,
    status: order.status,
    createdAt: order.createdAt,
  });
});

app.get("/api/orders/me", requireUser, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access is required." });
  }
  const orders = await Order.find({ customer: req.user._id })
    .sort({ createdAt: -1 })
    .select("-customer")
    .lean();
  return res.json(orders.map((order) => ({ ...order, orderId: order._id.toString() })));
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "That record already exists." });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ message: "The submitted data is invalid." });
  }
  return res.status(500).json({ message: "An unexpected server error occurred." });
});

async function start() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("Set MONGODB_URI and a JWT_SECRET of at least 32 characters in .env.");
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
  await mongoose.connect(process.env.MONGODB_URI);
  await seedDatabase();
  app.listen(port, () => {
    console.log(`API server listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("Could not start the API server:", error);
  process.exitCode = 1;
});

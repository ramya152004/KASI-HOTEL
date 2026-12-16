import { rateLimit } from "express-rate-limit";
import {
  generateGeminiReply,
  parseChatModels,
} from "./geminiProvider.js";

const maximumHistoryLength = 6;
const maximumInputLength = 500;
const maximumDishCount = 40;
const maximumOrderCount = 5;

export function createChatRateLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    keyGenerator: (req) => req.user._id.toString(),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many chat requests. Please try again in a minute." },
  });
}

function validateChatInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Send a message and optional chat history." };
  }
  if (
    typeof body.message !== "string" ||
    body.message.trim().length < 1 ||
    body.message.trim().length > maximumInputLength
  ) {
    return { error: "Message must be between 1 and 500 characters." };
  }
  if (body.history !== undefined && !Array.isArray(body.history)) {
    return { error: "Chat history must be a list." };
  }

  const history = body.history || [];
  if (
    history.length > maximumHistoryLength ||
    history.some(
      (entry) =>
        !entry ||
        typeof entry !== "object" ||
        !["user", "assistant"].includes(entry.role) ||
        typeof entry.content !== "string" ||
        entry.content.trim().length > maximumInputLength,
    )
  ) {
    return {
      error: "Chat history may contain up to 6 user or assistant messages of 500 characters each.",
    };
  }

  return {
    message: body.message.trim(),
    history: history.map((entry) => ({
      role: entry.role,
      content: entry.content.trim(),
    })),
  };
}

function foodTypeLabel(foodType) {
  if (foodType === "veg") return "veg";
  if (foodType === "nonveg") return "non-veg";
  if (foodType === "egg") return "egg";
  return "unknown";
}

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function buildChatContext({ Dish, Restaurant, Order, userId }) {
  const [dishRecords, orders] = await Promise.all([
    Dish.find({})
      .sort({ productName: 1 })
      .limit(maximumDishCount)
      .select("productName productPrice foodType restaurantId")
      .lean(),
    Order.find({ customer: userId })
      .sort({ createdAt: -1 })
      .limit(maximumOrderCount)
      .select(
        "_id items.productName items.quantity total status paymentMethod paymentStatus createdAt",
      )
      .lean(),
  ]);
  const restaurantIds = [
    ...new Set(
      dishRecords
        .map((dish) => Number(dish.restaurantId))
        .filter((id) => Number.isInteger(id)),
    ),
  ];
  const restaurants = restaurantIds.length
    ? await Restaurant.find({ restaurantId: { $in: restaurantIds } })
        .select("restaurantId name")
        .lean()
    : [];
  const restaurantNames = new Map(
    restaurants.map((restaurant) => [
      restaurant.restaurantId,
      restaurant.name,
    ]),
  );

  return {
    dishes: dishRecords.map((dish) => ({
      name: String(dish.productName || "").trim(),
      price: Number(dish.productPrice),
      foodType: foodTypeLabel(dish.foodType),
      restaurantName: restaurantNames.get(Number(dish.restaurantId)) || "Unknown restaurant",
    })),
    orders: orders.map((order) => ({
      orderId: String(order._id),
      items: (Array.isArray(order.items) ? order.items : []).map((item) => ({
        name: String(item.productName || "").trim(),
        quantity: Number(item.quantity) || 0,
      })),
      total: Number(order.total) || 0,
      status: String(order.status || "unknown"),
      paymentStatus: String(
        order.paymentStatus || (order.paymentMethod === "ONLINE" ? "pending" : "cod"),
      ),
      date: validDate(order.createdAt),
    })),
  };
}

function basicReply(message, context) {
  const query = message.toLowerCase();
  if (
    (/\b(place|cancel|change|update)\b/.test(query) && /\border\b/.test(query)) ||
    /\b(take payment|pay for my order)\b/.test(query)
  ) {
    return "I can't place, change, or cancel orders or take payments. Please use the app to manage your order.";
  }

  if (/\b(my order|my orders|order status|track my|recent order|last order)\b/.test(query)) {
    if (!context.orders.length) {
      return "I couldn't find any recent orders in your order history.";
    }
    return `Your recent orders: ${context.orders
      .slice(0, 3)
      .map((order) => {
        const items = order.items
          .map((item) => `${item.quantity} x ${item.name}`)
          .join(", ");
        return `#${order.orderId}: ${items}; total ₹${order.total}; status ${order.status}; payment ${order.paymentStatus}; date ${order.date || "unavailable"}`;
      })
      .join(" | ")}`;
  }

  const nonVegRequested = /\bnon[\s-]?veg\b/.test(query);
  const vegetarianRequested = /\bveg(etarian)?\b/.test(query) && !nonVegRequested;
  const underPrice = query.match(/\bunder\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\b/);
  let dishes = context.dishes;
  if (nonVegRequested) {
    dishes = dishes.filter((dish) => dish.foodType === "non-veg");
  } else if (vegetarianRequested) {
    dishes = dishes.filter((dish) => dish.foodType === "veg");
  }
  if (underPrice) {
    dishes = dishes.filter((dish) => dish.price <= Number(underPrice[1]));
  }
  if (/\b(cheapest|lowest price|least expensive)\b/.test(query)) {
    dishes = [...dishes].sort((first, second) => first.price - second.price).slice(0, 1);
  } else if (underPrice || nonVegRequested || vegetarianRequested) {
    dishes = dishes.slice(0, 5);
  } else if (/\b(menu|dishes|food|recommend|suggest)\b/.test(query)) {
    dishes = dishes.slice(0, 5);
  } else {
    return "I can help with menu items, prices, or your recent orders. I don't have that information.";
  }

  if (!dishes.length) {
    return "I couldn't find a matching dish in the available menu.";
  }
  return dishes
    .map(
      (dish) =>
        `${dish.name}, ₹${dish.price}, ${dish.foodType}, ${dish.restaurantName}`,
    )
    .join("; ");
}

export function createChatHandler({
  Dish,
  Restaurant,
  Order,
  apiKey = process.env.GEMINI_API_KEY?.trim(),
  models = parseChatModels(process.env.CHAT_MODEL),
  provider = generateGeminiReply,
  logModel = (model) => console.log(`Chat model: ${model}`),
}) {
  return async (req, res) => {
    const input = validateChatInput(req.body);
    if (input.error) {
      return res.status(400).json({ message: input.error });
    }

    const context = await buildChatContext({
      Dish,
      Restaurant,
      Order,
      userId: req.user._id,
    });

    if (apiKey) {
      let generated;
      try {
        generated = await provider({
          apiKey,
          models,
          history: input.history,
          message: input.message,
          context,
        });
      } catch {
        generated = null;
      }
      if (
        generated &&
        typeof generated.model === "string" &&
        typeof generated.reply === "string" &&
        generated.reply.trim()
      ) {
        logModel(generated.model);
        return res.json({
          reply: generated.reply.trim().slice(0, 1200),
          source: "ai",
        });
      }
    }

    return res.json({
      reply: basicReply(input.message, context),
      source: "basic",
    });
  };
}

import jwt from "jsonwebtoken";
import { User } from "./models.js";
import mongoose from "mongoose";

export async function requireUser(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string" || !mongoose.isValidObjectId(payload.sub)) {
      return res.status(401).json({ message: "Your session token is invalid. Please log in again." });
    }
    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ message: "Your session is no longer valid." });
    }
    req.user = user;
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Your session has expired. Please log in again." });
    }
    if (error.name === "JsonWebTokenError" || error.name === "NotBeforeError") {
      return res.status(401).json({ message: "Your session token is invalid. Please log in again." });
    }
    return next(error);
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Administrator access is required." });
  }
  return next();
}

export function publicUser(user) {
  return {
    userId: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
  };
}

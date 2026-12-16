import mongoose from "mongoose";

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["customer", "admin"], default: "customer" },
  },
  { timestamps: true },
);
userSchema.index({ email: 1 }, { unique: true });

const restaurantSchema = new Schema(
  { restaurantId: { type: Number, required: true, unique: true }, name: String },
  { strict: false, timestamps: true },
);

const dishSchema = new Schema(
  { productId: { type: Number, required: true, unique: true }, restaurantId: Number },
  { strict: false, timestamps: true },
);

const orderSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    items: [
      {
        productId: Number,
        productName: String,
        productPrice: Number,
        quantity: Number,
        restaurantId: Number,
      },
    ],
    total: { type: Number, required: true },
    status: { type: String, enum: ["pending", "preparing", "delivered", "cancelled"], default: "pending" },
  },
  { timestamps: true },
);
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });

const counterSchema = new Schema(
  { _id: String, value: { type: Number, required: true, default: 0 } },
  { versionKey: false },
);

export const User = mongoose.model("User", userSchema);
export const Restaurant = mongoose.model("Restaurant", restaurantSchema);
export const Dish = mongoose.model("Dish", dishSchema);
export const Order = mongoose.model("Order", orderSchema);
export const Counter = mongoose.model("Counter", counterSchema);

import mongoose from "mongoose";

const { Schema } = mongoose;
const stripUserInternals = (doc, value) => {
  delete value.passwordHash;
  delete value.__v;
  return value;
};

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["customer", "admin"], default: "customer" },
  },
  {
    timestamps: true,
    toJSON: { transform: stripUserInternals },
    toObject: { transform: stripUserInternals },
  },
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
    deliveryAddress: { type: String, required: true, trim: true, minlength: 10, maxlength: 300 },
    contactPhone: { type: String, required: true, trim: true, match: /^[6-9]\d{9}$/ },
    paymentMethod: { type: String, enum: ["COD", "ONLINE"], default: "COD" },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cod"],
      default: "cod",
    },
    razorpayOrderId: { type: String, trim: true },
    razorpayPaymentId: { type: String, trim: true },
    paidAt: { type: Date },
    status: {
      type: String,
      enum: ["pending", "placed", "preparing", "out_for_delivery", "delivered", "cancelled"],
      default: "placed",
    },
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

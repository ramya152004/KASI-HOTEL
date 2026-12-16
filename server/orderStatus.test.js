import assert from "node:assert/strict";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import test from "node:test";
import { requireAdmin, requireUser } from "./authMiddleware.js";
import {
  createCorsOptions,
  rejectDisallowedPreflight,
} from "./corsConfig.js";
import { User } from "./models.js";
import { createOrderStatusHandler } from "./orderStatusRoute.js";

test("admin PATCH preflight and status update work without counting OPTIONS", async (t) => {
  const jwtSecret = "order-status-test-secret-with-at-least-32-characters";
  const clientOrigin = "http://client.example.test";
  const adminId = new mongoose.Types.ObjectId().toString();
  const orderId = new mongoose.Types.ObjectId().toString();
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = mongoose.model("Order").findByIdAndUpdate;
  let orderStatus = "placed";
  let failNextUpdate = false;

  process.env.JWT_SECRET = jwtSecret;
  User.findById = async (id) =>
    id === adminId ? { _id: new mongoose.Types.ObjectId(adminId), role: "admin" } : null;
  mongoose.model("Order").findByIdAndUpdate = (id, update) => ({
    populate() {
      return this;
    },
    lean() {
      if (failNextUpdate) {
        failNextUpdate = false;
        return Promise.reject(new Error("Simulated database failure"));
      }
      orderStatus = update.status;
      return Promise.resolve({
        _id: new mongoose.Types.ObjectId(id),
        status: orderStatus,
      });
    },
  });

  const app = express();
  app.use(cors(createCorsOptions([clientOrigin])));
  app.use(rejectDisallowedPreflight);
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 2,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(express.json());
  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.patch(
    "/api/orders/:orderId/status",
    requireUser,
    requireAdmin,
    createOrderStatusHandler({
      Order: mongoose.model("Order"),
      serializeOrder: (order) => ({
        orderId: order._id.toString(),
        status: order.status,
      }),
    }),
  );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    return res.status(500).json({ message: "An unexpected server error occurred." });
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    mongoose.model("Order").findByIdAndUpdate = originalFindByIdAndUpdate;
    User.findById = originalFindById;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const adminToken = jwt.sign({ sub: adminId }, jwtSecret, {
    algorithm: "HS256",
  });
  const preflight = await fetch(`${baseUrl}/api/orders/${orderId}/status`, {
    method: "OPTIONS",
    headers: {
      Origin: clientOrigin,
      "Access-Control-Request-Method": "PATCH",
      "Access-Control-Request-Headers": "authorization,content-type",
    },
  });

  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("ratelimit-limit"), null);
  assert.equal(preflight.headers.get("access-control-allow-origin"), clientOrigin);
  assert.deepEqual(
    preflight.headers
      .get("access-control-allow-methods")
      .split(",")
      .map((method) => method.trim()),
    ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  );
  assert.deepEqual(
    preflight.headers
      .get("access-control-allow-headers")
      .split(",")
      .map((header) => header.trim().toLowerCase())
      .sort(),
    ["authorization", "content-type"],
  );

  const patchOrder = () =>
    fetch(`${baseUrl}/api/orders/${orderId}/status`, {
      method: "PATCH",
      headers: {
        Origin: clientOrigin,
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "preparing" }),
    });
  const success = await patchOrder();
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("access-control-allow-origin"), clientOrigin);
  assert.equal(success.headers.get("ratelimit-remaining"), "1");
  assert.deepEqual(await success.json(), {
    orderId,
    status: "preparing",
  });
  assert.equal(orderStatus, "preparing");

  failNextUpdate = true;
  const failedUpdate = await patchOrder();
  assert.equal(failedUpdate.status, 500);
  assert.deepEqual(await failedUpdate.json(), {
    message: "An unexpected server error occurred.",
  });

  const rejectedOriginPreflight = await fetch(
    `${baseUrl}/api/orders/${orderId}/status`,
    {
      method: "OPTIONS",
      headers: {
        Origin: "http://unlisted.example.test",
        "Access-Control-Request-Method": "PATCH",
      },
    },
  );
  assert.equal(rejectedOriginPreflight.status, 403);
  assert.equal(rejectedOriginPreflight.headers.get("ratelimit-limit"), null);

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
});

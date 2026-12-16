# KASI Hotel

A restaurant ordering app built with React, Redux Toolkit, Express, and MongoDB.

## Requirements

- Node.js 20.19+ (or 22.12+)
- MongoDB running locally, or a MongoDB Atlas connection string

## Configure MongoDB and the API

1. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell).
2. Set `MONGODB_URI` to your local MongoDB URL or Atlas connection string.
3. Generate a private JWT secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set it as `JWT_SECRET`.
4. Set `CLIENT_URL` to the frontend origin, or a comma-separated list of allowed origins (for example `https://app.example.com`).
5. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create the first administrator account. Do not commit `.env`.
6. Set `TRUST_PROXY=1` only when deployed behind one trusted reverse proxy; it defaults to `false` for local development.
7. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to your Razorpay test-mode credentials. Keep the secret server-side and out of frontend `VITE_` variables.
8. Optionally set `GEMINI_API_KEY` and `CHAT_MODEL` to enable AI chat. `CHAT_MODEL` accepts comma-separated model names in priority order; without a key, chat uses its rule-based fallback. In Google AI Studio, choose a model and click **Get code** to find its valid model name. Keep the API key server-side.
9. Optionally set `SENTRY_DSN` to enable server error reporting. Leave it empty to disable Sentry.

The API refuses to start without a JWT secret of at least 32 characters and a MongoDB URI; production also requires an explicit `CLIENT_URL` allowlist (wildcard origins are rejected) and both Razorpay credentials. MongoDB connection selection timeout is configurable with `MONGODB_SERVER_SELECTION_TIMEOUT_MS`; Atlas connection options can also be supplied in the `MONGODB_URI`. The first API startup imports the sample restaurants and menu from `src/data/` if those MongoDB collections are empty. The admin account is created only when both admin environment variables are set. Public sign-up is disabled; admins create customer accounts with `POST /api/users`.

## Install and run

```bash
npm install
npm run server:dev
```

In a second terminal:

```bash
npm run dev
```

The frontend runs at `http://localhost:5173`, and the API at `http://localhost:5000`. Change `VITE_API_URL` and `CLIENT_URL` in `.env` if those addresses differ. Login is limited to 5 attempts per IP per 15 minutes; other API routes are limited to 300 requests per IP per 15 minutes. List endpoints accept `page` and `limit` query parameters; `limit` is capped at 100.

For production, `npm start` sets `NODE_ENV=production`. The unauthenticated `GET /health` reports database connectivity and returns 503 while disconnected.

On Linux deployments with PM2 installed, start the API with `pm2 start ecosystem.config.cjs --env production`. PM2 restarts the process after a crash; the server also closes its HTTP listener and MongoDB connection on `SIGTERM`. Place the app behind HTTPS and configure the proxy and persistent backups in the hosting environment.

## API routes

| Method | Route | Access |
|---|---|---|
| `GET` | `/health`, `/api/health` | Public |
| `POST` | `/api/auth/login` | Public |
| `GET` | `/api/auth/me` | Logged in |
| `POST` | `/api/users` | Admin |
| `GET` | `/api/restaurants` | Public |
| `POST` | `/api/restaurants` | Admin |
| `GET` | `/api/dishes?page=1&limit=20` | Public, paginated |
| `POST`, `PUT`, `DELETE` | `/api/dishes` | Admin |
| `POST` | `/api/dishes/reset` | Admin |
| `POST` | `/api/orders` | Customer |
| `POST` | `/api/chat` | Logged in, per-user rate limited |
| `POST` | `/api/payments/create-order` | Customer, rate limited |
| `POST` | `/api/payments/verify` | Customer, rate limited |
| `GET` | `/api/orders?page=1&limit=20` | Admin, paginated |
| `GET` | `/api/orders/me?page=1&limit=20` | Customer, own orders, paginated |
| `PATCH` | `/api/orders/:orderId/status` | Admin |

Admin-only routes require both a valid JWT and the admin role. Customer order history is scoped to the authenticated customer. Order prices and totals are calculated from the database.

Checkout requires a delivery address and a valid 10-digit Indian mobile number; these are stored with each order. Admins can update order status to placed, preparing, out for delivery, delivered, or cancelled.

The rate-limited `POST /api/payments/create-order` accepts dish IDs and quantities plus delivery details; the server calculates the amount and returns a Razorpay order with the public key ID. After checkout, the rate-limited `POST /api/payments/verify` verifies Razorpay's HMAC signature before marking the order paid. The Razorpay key secret stays server-side. Unpaid or failed online orders are excluded from the admin active-order list.

The cart defaults to Cash on Delivery. Selecting Pay Online loads Razorpay Checkout on demand, and the cart is cleared only after the server confirms the payment signature. Payment method and status are shown in customer and admin order history.

`POST /api/chat` accepts a message and up to six short history entries. It can use the configured Gemini model list or answer with a rule-based fallback. When Gemini is enabled, the server sends the message, recent conversation, menu data, and only the authenticated user's last five orders; it excludes contact details, delivery addresses, and other users' data.

## Frontend structure

```
src/
├─ App.jsx                    Routes and initial API loading
├─ store/                     Redux state and API thunks
├─ pages/                     Customer, admin, and order-history screens
├─ components/                Shared layout, restaurant, dish, and cart UI
├─ data/                      Initial MongoDB seed data
└─ utils/api.js                API client and bearer-token handling

server/
├─ index.js                   Express API and startup seeding
├─ models.js                  Mongoose models
└─ authMiddleware.js          JWT and administrator authorization
```

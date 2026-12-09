# KASI Hotel

A restaurant ordering app built with React, Redux Toolkit, Express, and MongoDB.

## Requirements

- Node.js 20.19+ (or 22.12+)
- MongoDB running locally, or a MongoDB Atlas connection string

## Configure MongoDB and the API

1. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell).
2. Set `MONGODB_URI` to your local MongoDB URL or Atlas connection string.
3. Replace `JWT_SECRET` with a private random value of at least 32 characters.
4. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create the first administrator account. Do not commit `.env`.

The first API startup imports the sample restaurants and menu from `src/data/` if those MongoDB collections are empty. The admin account is created only when both admin environment variables are set.

## Install and run

```bash
npm install
npm run server:dev
```

In a second terminal:

```bash
npm run dev
```

The frontend runs at `http://localhost:5173`, and the API at `http://localhost:5000`. `VITE_API_URL` and `CORS_ORIGIN` can be changed in `.env` if those addresses differ.

## API routes

| Method | Route | Access |
|---|---|---|
| `GET` | `/api/health` | Public |
| `POST` | `/api/auth/register` | Public |
| `POST` | `/api/auth/login` | Public |
| `GET` | `/api/auth/me` | Logged in |
| `GET` | `/api/restaurants` | Public |
| `GET` | `/api/dishes` | Public |
| `POST`, `PUT`, `DELETE` | `/api/dishes` | Admin |
| `POST` | `/api/dishes/reset` | Admin |
| `POST` | `/api/orders` | Customer |
| `GET` | `/api/orders/me` | Customer |

Orders are stored with server-verified dish prices. Payment processing is not included; an order is saved with `pending` status.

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

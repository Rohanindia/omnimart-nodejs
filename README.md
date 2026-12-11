# 🛒 OmniMart — E-Commerce Web Application

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-libSQL%20%2F%20Turso-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel%20%7C%20Render-000000?style=for-the-badge&logo=vercel&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

> A full-stack e-commerce platform built with **Node.js, Express, SQLite** and vanilla JavaScript.
> Multi-role authentication (Admin, Vendor, User), product catalog, cart & checkout, order tracking, admin panel.
>
> **v2:** PHP + MySQL were replaced by Node.js + SQLite. No XAMPP needed — it runs with one command and deploys to Vercel or Render.

---

## ✨ Features

- 🔐 **Multi-Role Authentication** — Admin, Vendor, and User roles (bcrypt passwords, signed session cookies)
- 🛍️ **Product Listing & Categories** — Browse, search, filter and sort
- 🛒 **Shopping Cart & Checkout** — Cash on Delivery / UPI / Card selection
- 📦 **Order Management** — Users track orders, admins update status
- 👤 **User Profile** — Edit details and change password
- 🏪 **Vendor Dashboard**
- 🛠️ **Admin Panel** — Revenue/orders/users/products stats with live charts, product add/delete, order status, users, contact messages
- 📩 **Contact Form** — Messages stored in the database (viewable in Admin → Messages)
- 📱 **Responsive Design**

---

## 🚀 Run locally (2 commands)

Requires [Node.js 18+](https://nodejs.org).

```bash
npm install
npm start
```

Open **http://localhost:3000**. On first start the SQLite database `data/omnimart.db` is created automatically with sample products.

---

## 📥 Bring over your existing MySQL data (products, users, orders…)

Your old data lives in your local MySQL `omnimart_db`. Move it into SQLite once:

1. **Export it**: open phpMyAdmin → click `omnimart_db` → **Export** → Format **SQL** → **Go**.
   (Command line alternative: `mysqldump -u root omnimart_db > omnimart_db.sql`)
2. Put the file in the project folder and run:

   ```bash
   npm run db:import -- omnimart_db.sql
   ```

What the importer guarantees:

- Every row keeps its **original id** → product links, orders and order items stay connected.
- Existing **passwords keep working** (PHP bcrypt `$2y$` hashes are verified by Node).
- Any **extra columns or tables** you added in MySQL are copied too — nothing is dropped.
- Tables in the dump **replace** the sample data. Add `--keep` to merge instead, or `--dry-run` to preview.

To import straight into your production database, set `DATABASE_URL` / `DATABASE_AUTH_TOKEN` (see below) before running the command.

> ⚠️ Don't commit the `.sql` file or `data/omnimart.db` — they contain users' emails and password hashes (both are in `.gitignore`).

---

## ☁️ Deployment

### Why a hosted SQLite for Vercel
Vercel functions have a **read-only, temporary filesystem**, so a plain `omnimart.db` file there would lose every new order and signup. The app uses **libSQL**, which speaks SQLite and can point at either a local file or **[Turso](https://turso.tech)** (hosted SQLite, free tier). Same SQL, same code, only `DATABASE_URL` changes.

### Option A — Vercel + Turso (recommended)

1. **Create the database**, either way:
   - **Easiest:** in your Vercel project → **Storage → Create Database → Turso**. Vercel adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to the project automatically (the app reads those names too). Copy both values from the project's Environment Variables page for step 2.
   - **Or** sign up at [turso.tech](https://turso.tech), create a database named `omnimart`, and copy its URL (`libsql://omnimart-<you>.turso.io`) and a database token. With the Turso CLI: `turso db show omnimart --url` and `turso db tokens create omnimart`.
2. **Load your data into it** (from your computer):
   ```bash
   # macOS/Linux
   DATABASE_URL=libsql://omnimart-<you>.turso.io DATABASE_AUTH_TOKEN=<token> npm run db:import -- omnimart_db.sql
   # Windows PowerShell
   $env:DATABASE_URL="libsql://omnimart-<you>.turso.io"; $env:DATABASE_AUTH_TOKEN="<token>"; npm run db:import -- omnimart_db.sql
   ```
   (Skip this to start with the sample catalog — it's created automatically on first request.)
3. **Deploy**: push to GitHub → [vercel.com/new](https://vercel.com/new) → import the repo → add Environment Variables (skip the two database ones if the Storage integration already added them):
   | Name | Value |
   |------|-------|
   | `DATABASE_URL` | `libsql://omnimart-<you>.turso.io` |
   | `DATABASE_AUTH_TOKEN` | your Turso token |
   | `SESSION_SECRET` | any long random string |

   Leave the framework as **Other**; `vercel.json` already configures everything. Click **Deploy**.

### Option B — Render (whole app on Render)

1. Push to GitHub → Render → **New → Blueprint** → pick the repo (uses `render.yaml`).
2. Database, either:
   - **Free plan:** set `DATABASE_URL` + `DATABASE_AUTH_TOKEN` to your Turso database (as in Option A), or
   - **Paid plan with a persistent disk:** follow the comments in `render.yaml` and use `DATABASE_URL=file:/var/data/omnimart.db`. Upload your data once with the importer from Render's Shell tab.

> Render's free plan has no persistent disk: a plain SQLite file there is wiped on every deploy/restart. Use Turso or the disk.

### Option C — Vercel + Render together

Run the app on Render (Option B) and serve it on your Vercel domain by proxying. Replace `vercel.json` with:

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "https://omnimart.onrender.com/$1" }]
}
```

Pages and the backend are served from one Express app, so splitting it into two hosts gains nothing over Option A. Option C is only useful if you specifically want Render's always-on server behind a Vercel URL.

---

## 👥 Default Login Credentials (sample data)

| Role | Email | Password |
|------|-------|----------|
| 👑 Admin | `rohandevadiga@gmail.com` | `rohan` |
| 🏪 Vendor | `aman@gmail.com` | `aman` |
| 👤 User | Register a new account | — |

After importing your MySQL data, your existing accounts and passwords apply instead.

---

## 🗂️ Project Structure

```
omnimart/
├── api/index.js            # Vercel serverless entry
├── server.js               # Local / Render entry (npm start)
├── src/
│   ├── app.js              # All routes (pages + API) — replaces every .php file
│   ├── db.js               # SQLite connection (local file or Turso)
│   ├── schema.js           # Tables (same columns as the old MySQL DB)
│   ├── seed.js             # Sample data for an empty database
│   └── helpers.js          # Formatting helpers (₹ amounts, dates, stars)
├── views/                  # EJS page templates
│   ├── partials/           # navbar, footer, cart, sidebars
│   ├── account/            # user dashboard, orders, profile
│   ├── admin/              # admin dashboard, orders, products, users, messages
│   └── vendor/
├── public/                 # css/, js/, images/ (served as static files)
├── scripts/
│   ├── import-mysql.js     # MySQL dump -> SQLite
│   └── init-db.js          # Create tables + show row counts
├── data/                   # Local SQLite database lives here (git-ignored)
├── vercel.json
└── render.yaml
```

---

## 🔗 URLs

| Page | New URL | Old PHP URL (auto-redirects) |
|------|---------|------------------------------|
| Home | `/` | `/index.php` |
| Products | `/products?category=&search=&sort=` | `/products.php` |
| Product | `/product/:id` | `/product.php?id=` |
| Checkout | `/checkout` | `/checkout.php` |
| Login / Register | `/login`, `/register` | `/frontend/login.php`, `/frontend/register.php` |
| My account | `/account`, `/account/orders`, `/account/profile` | `/frontend/*.php` |
| Admin | `/admin`, `/admin/orders`, `/admin/products`, `/admin/users`, `/admin/messages` | `/admin/*.php` |
| Vendor | `/vendor` | `/vendor/dashboard.php` |

### API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/products` | In-stock products (JSON) |
| POST | `/api/orders` | Place order (form: address fields + `cartData` JSON) |
| POST | `/api/orders/status` | Admin: `{ id, status }` (JSON) |
| POST | `/api/contact` | Contact form |
| POST | `/api/register` | Register (JSON response) |
| GET | `/healthz` | Health check |

---

## 🗄️ Database Schema

| Table | Description |
|-------|-------------|
| `users` | All users with roles (admin/vendor/user), phone, address |
| `categories` | Product categories with slug and image |
| `products` | Price, original price, category, brand, image, stock, rating, reviews, featured |
| `orders` | Customer orders with total, address, payment method, status |
| `order_items` | Items inside each order |
| `contact_messages` | Contact form messages |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | HTML5, CSS3, JavaScript, EJS templates |
| Backend | Node.js + Express 5 |
| Database | SQLite (libSQL — local file or Turso) |
| Auth | Signed cookie sessions + bcrypt |
| Hosting | Vercel, Render, or any Node host |

---

## 👨‍💻 Author

**Rohan Devadiga** — [@Rohanindia](https://github.com/Rohanindia/omnimartt) · rohandevadiga@gmail.com

## 📄 License

MIT

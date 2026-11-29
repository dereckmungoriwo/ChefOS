# ChefOS POS

A multi-role restaurant point-of-sale system built with plain **HTML, CSS and JavaScript**: ordering, a kitchen display, stock tracking, sales reports and staff management, all in the browser with no build step.

> **Project status: working frontend prototype.**
> All data is currently stored in the browser (`localStorage`). A **Django REST Framework + PostgreSQL** backend and **AWS** hosting are planned (see [Roadmap](#roadmap)). The code is organised so that adding the backend means replacing a few small modules, not rewriting the pages.

---

## Contents

1. [Features](#features)
2. [Quick start](#quick-start)
3. [Sign in and roles](#sign-in-and-roles)
4. [Project structure](#project-structure)
5. [How the code is organised](#how-the-code-is-organised)
6. [Core modules](#core-modules)
7. [Data model](#data-model)
8. [Business rules](#business-rules)
9. [Customising](#customising)
10. [Backup, restore and reset](#backup-restore-and-reset)
11. [Manual test checklist](#manual-test-checklist)
12. [Troubleshooting](#troubleshooting)
13. [Known limitations](#known-limitations)
14. [Roadmap](#roadmap)

---

## Features

| Page | File | What it does |
|---|---|---|
| **Login** | `login.html` | Username and password sign-in. Shows your logo and business name. |
| **POS** | `index.html` | Menu with categories and search, cart, table number (or takeaway), "Send to Kitchen". Stops you selling more than the ingredients allow. |
| **Orders** | `orders.html` | All orders with status filters, search, order details, receipt printing and "Mark as Complete". |
| **ChefOS Line** (kitchen display) | `kds.html` | Three columns: New, Preparing, Ready. Timers turn yellow after 10 minutes and red after 20. Optional beep for new orders. |
| **ChefOS Stock** | `inventory.html` | Ingredient stock with minimum levels, restocking, history, supplier and cost, and low-stock alerts. |
| **ChefOS Insights** | `reports.html` | Revenue, orders, average order, busiest table, charts, top dishes, staff performance, kitchen speed, peak hours, CSV export and print/PDF. |
| **Settings** | `settings.html` | Business name and logo, currency, stock defaults, password change, staff accounts, backup/restore. |

Across all pages: dark mode, live updates between browser tabs, a low-stock badge on the sidebar, and role-based menus.

---

## Quick start

You need a modern browser and an internet connection (icons and charts load from a CDN, see [Known limitations](#known-limitations)). There is nothing to install or build.

**Serve the folder over HTTP**, so every page shares the same browser storage. Opening the files directly (`file://`) can make each page keep its own separate data, especially in Firefox.

From inside the `ChefOS` folder, run **one** of these:

```bash
# Python 3 (already installed on most computers)
python3 -m http.server 8000

# or Node.js
npx serve -l 8000
```

Then open <http://localhost:8000/login.html>.

If you use VS Code, the **Live Server** extension also works: right-click `login.html` and choose *Open with Live Server*.

**First run:** the app creates its starting data automatically: a stock item for every ingredient used in the menu, and the three demo accounts. To start over at any time, see [Backup, restore and reset](#backup-restore-and-reset).

---

## Sign in and roles

### Demo accounts

| Username | Password | Role |
|---|---|---|
| `dereck` | `manager123` | Manager |
| `cashier` | `cashier123` | Cashier |
| `chef` | `chef123` | Chef |

The login page lists these while they still use their starting passwords. Once you change a password, that account disappears from the list. **Change these passwords** (Settings > My Account) and set `DEMO_MODE = false` in `assets/js/pages/login.js` before showing the app to anyone.

### What each role can open

| Page | Manager | Cashier | Chef |
|---|:-:|:-:|:-:|
| POS (`index.html`) | yes | yes | no |
| Orders | yes | yes | no |
| ChefOS Line (kitchen) | yes | no | yes |
| ChefOS Stock | yes | no | no |
| ChefOS Insights | yes | no | no |
| Settings | everything | own password only | own password only |

Links a person cannot open are hidden from their sidebar, and typing a blocked address sends them to their own home page (managers and cashiers: POS, chefs: kitchen). A sign-in lasts 12 hours.

The access table lives in one place: `PAGE_ACCESS` in `assets/js/core/auth.js`.

---

## Project structure

```
ChefOS/
├── index.html            POS (the home page after sign-in)
├── login.html
├── orders.html
├── kds.html              Kitchen display ("ChefOS Line")
├── inventory.html        Stock ("ChefOS Stock")
├── reports.html          Reports ("ChefOS Insights")
├── settings.html
├── README.md
│
└── assets/
    ├── css/
    │   ├── global.css    Colours, dark theme, sidebar, top bar, buttons, forms,
    │   │                 modals, tables, toasts: everything shared
    │   ├── login.css     One small stylesheet per page:
    │   ├── pos.css         only what that page alone needs
    │   ├── orders.css
    │   ├── kds.css
    │   ├── inventory.css
    │   ├── reports.css
    │   └── settings.css
    │
    ├── js/
    │   ├── core/         Shared modules, used by several pages (see next section)
    │   ├── pages/        One script per page (the screen itself)
    │   └── data/         Plain data: menu, starting stock, demo accounts
    │
    └── images/           Put your menu photos and logo here (see Customising)
```

Everything under `assets/js/core/` is documented in [Core modules](#core-modules). The page scripts in `assets/js/pages/` are named after their page: `pos.js` belongs to `index.html`, `kds.js` to `kds.html`, and so on.

---

## How the code is organised

Three layers, each only talking to the one below it:

```
 pages/*.js        what is on screen (render, click handlers)
     │
 core/*.js         rules: stock, accounts, analytics, backup, receipts
     │
 core/storage.js   the ONLY file that touches localStorage
```

Why this matters: when the Django API arrives, the pages and most rules stay exactly as they are. Only `storage.js` (and the few modules that hold rules the server must own) change.

### Conventions used everywhere

- **One CSS and one JS file per page**, plus shared ones. Shared look goes in `global.css`; page-only styles stay in that page's CSS file.
- **Sidebar and top bar are built once** by `core/shell.js`. A page only contains an empty `<aside id="sidebar">` and a `<header id="topbar" data-title="..." data-motto="...">`.
- **Script loading.** Every protected page starts with `<html data-auth="required">` and loads `storage.js` and `auth.js` *synchronously in `<head>`*, so signed-out visitors are redirected before the page appears. All other scripts use `defer`, listed in dependency order (data, then core, then the page script).
- **Text typed by people or loaded from storage is escaped before it goes into `innerHTML`** (`ChefUtils.escapeHtml`). Buttons in generated lists use `data-action` and `data-id` attributes with one click listener per list.
- **No inline JavaScript or styles** in the HTML files.
- **Live updates:** pages listen for the browser `storage` event, so an order placed in one tab appears in another without refreshing.
- **Accessibility:** skip link, labelled controls, `aria-pressed` on toggle buttons, focus kept inside open dialogs, and focus returned when they close.

### Adding a new page

1. Copy a small page such as `orders.html`; keep the `<html data-auth="required">`, the two head scripts and the empty `sidebar` / `topbar` elements.
2. Add the link to `NAV` in `assets/js/core/shell.js`.
3. Add the page and its allowed roles to `PAGE_ACCESS` in `assets/js/core/auth.js`.
4. Create `assets/css/<page>.css` and `assets/js/pages/<page>.js`.
5. Read and save data **only** through `ChefStorage` (or a core module built on it).

---

## Core modules

Each file defines one global object with the same name pattern.

| File | Global | Purpose |
|---|---|---|
| `storage.js` | `ChefStorage` | All reading and writing of saved data; cross-tab change events; bulk replace for restore. |
| `auth.js` | `ChefAuth` | Who is signed in, session expiry, role access, the page guard. |
| `users.js` | `ChefUsers` | Staff accounts, sign-in check, password rules, add / edit / deactivate / delete with safety rules. |
| `crypto.js` | `ChefCrypto` | Salted, repeated SHA-256 password hashing (pure JavaScript). |
| `settings.js` | `ChefSettings` | Settings defaults and validation; drops invalid values. |
| `branding.js` | `ChefBranding` | Logo upload (checks type and size, shrinks to 240 px) and removal. |
| `stock.js` | `ChefStock` | Stock rules: first-time setup, status (good / low / out), add, edit, restock, deduct for an order. |
| `analytics.js` | `ChefAnalytics` | Pure report calculations: date ranges, revenue series, top items, staff, kitchen times, CSV. |
| `backup.js` | `ChefBackup` | Create, fully validate and restore backups; reset orders and stock. |
| `receipt.js` | `ChefReceipt` | Builds and prints receipts through a hidden frame. |
| `utils.js` | `ChefUtils` | Escaping, currency formatting, dates, debounce, small order helpers. |
| `toast.js` | `ChefToast` | Pop-up messages (`ChefToast.show('Saved')`). |
| `modal.js` | `ChefModal` | Dialog behaviour: Escape, click outside, keep Tab inside, return focus. |
| `shell.js` | `ChefShell` | Builds the sidebar and top bar. |
| `layout.js` | (none) | Wires the theme, clock, signed-in user, logo, low-stock badge and currency labels. |

`analytics.js` has no screen or storage code, so each calculation can be checked on its own with plain numbers.

---

## Data model

Everything is saved as JSON under these `localStorage` keys. This is also the blueprint for the database tables.

| Key | Holds |
|---|---|
| `chefos_orders` | All orders, newest last. One list; the `status` field says where each order is. |
| `chefos_stock` | Stock items (ingredients). |
| `chefos_users` | Staff accounts. |
| `chefos_settings` | Business settings (the table below). |
| `chefos_user` | The current sign-in session. |
| `chefos_cart` | The POS cart in progress. |
| `chefos_theme` | `"light"` or `"dark"` for this device. |

Older versions used `chefos_inventory`, `chefos_inventory_detailed`, `chefos_completed_orders` and `chefos_processed_orders`. They are merged into the keys above on first load and then deleted.

### Order

```js
{
  id: "ORD1767225600123",        // "ORD" + creation time; staff see the last 6 characters
  table: "5",                    // table number, or "Takeaway"
  items: [{ id: "pancakes", name: "Classic Pancakes", price: 65, qty: 2 }],
  total: 130,
  status: "pending",             // pending | preparing | ready | completed
  placedBy: "Demo Cashier",      // who rang it up (missing on very old orders)
  fullTimestamp: "2026-11-28T08:00:00.000Z",
  orderTime: 1767225600123,
  history: [{ status: "preparing", at: "2026-11-28T08:05:00.000Z" }, /* ... */],
  completedAt: "2026-11-28T08:25:00.000Z"   // only once completed
}
```

### Stock item

```js
{
  id: "beef_patty",              // also the ingredient key used in menu recipes
  name: "Beef Patty",
  category: "meat",              // ingredients | breakfast | main | salads | desserts |
                                 // beverages | dairy | produce | meat | seafood
  unit: "pcs",                   // kg | g | lbs | oz | L | ml | pcs | box | bottle | can
  currentStock: 20,
  minStock: 5,                   // "low" at or below this, "out" at zero
  supplier: "", cost: 0, notes: "",
  lastUpdated: "2026-11-28T08:00:00.000Z",
  history: [{ date, action, quantity, oldStock, newStock, notes }]
                                 // action: created | restock | adjustment | sale_deduction
}
```

### Staff account

```js
{
  username: "cashier",           // lowercase, 3 to 30 characters
  name: "Demo Cashier",
  role: "cashier",               // manager | cashier | chef
  active: true,
  createdAt: "...", passwordChangedAt: null,
  passwordHash: "sha256x$5000$<salt>$<hash>"   // never the password itself
}
```

### Settings

| Field | Meaning | Default |
|---|---|---|
| `businessName` | Shown in the sidebar, login page, receipts | `""` (shows "ChefOS POS") |
| `address`, `phone` | Shown on receipts | `""` |
| `receiptFooter` | Last line of a receipt | "Thank you for dining with us!" |
| `currencyCode` | `ZAR`, `USD`, `EUR`, `GBP`, `BWP`, `NAD`, `ZMW`, `KES`, `NGN` | `ZAR` |
| `defaultMinStock` | Starting minimum for new stock items | `5` |
| `lowStockAlerts` | Toast on the POS when an order makes an item low | `true` |
| `kdsSound` | Beep on the kitchen screen for new orders | `true` |
| `logo` | PNG image as a data URL | none |
| `lastBackupAt` | When the last backup was downloaded | none |

---

## Business rules

- **Order flow:** `pending` (sent from the POS) → `preparing` → `ready` → `completed`. The kitchen screen moves orders forward and has an undo button. Cashiers can complete an order only once it is Ready; managers can complete any open order.
- **Stock is deducted once, when the order is placed**, using each dish's recipe (`ingredients` in `menuItems.js`). This keeps the POS honest while orders are still in the kitchen.
- **Availability on the POS** = the ingredient with the least stock left for that dish, including what is already in the cart. A dish with no ingredient listed is never blocked.
- **Stock status:** `out` at zero, `low` at or below the item's minimum, otherwise `good`.
- **Revenue** counts every order placed in the period. ChefOS has no payment tracking yet, so tick "Completed orders only" on the Insights page to count only served orders.
- **"vs previous period" figures** compare with the period of equal length straight before the selected one (for example, today against yesterday). If there is nothing to compare with, the page says so instead of showing a made-up percentage.
- **Staff accounts:** there must always be at least one active manager; nobody can delete or deactivate themselves; a deactivated or deleted person is signed out on their next page load; a role change applies immediately.
- **Passwords:** at least 8 characters with at least one letter and one number.

---

## Customising

### Menu items and recipes

Edit `assets/js/data/menuItems.js`. Each dish looks like this:

```js
{
  id: "pancakes",                          // unique, never changes
  name: "Classic Pancakes",
  description: "Fluffy pancakes with Nutella and berries",
  price: 65,
  category: "Breakfast",                   // Breakfast | Main Course | Salads | Desserts | Drinks
  image: "assets/images/pancakes.jpg",
  ingredients: { flour: 2, eggs: 2, milk: 1 }   // units used per dish
}
```

**Ingredient keys must match stock item ids** (lowercase words joined with underscores, such as `beef_patty`). The app creates a stock item for every ingredient in the menu **only the first time it runs**. If you later use an ingredient that has no stock item, that dish shows as **Out of stock** on the POS until you add the ingredient on the Stock page. Give it a name that matches the key: the id is the name in lowercase with spaces turned into underscores (so "Beef Patty" becomes `beef_patty`).

Recipe quantities are plain counts. If you set a stock item's unit to `kg`, the app still subtracts "1 per unit used", so it does not convert units.

### Images

The menu expects 30 photos in `assets/images/`. Until they exist, each card shows a placeholder icon, so the app works without them.

```
pancakes.jpg      eggs-benedict.jpg   breakfast-burrito.jpg  french-toast.jpg   omelette.jpg
avocado-toast.jpg burger.jpg          salmon.jpg             pasta.jpg          steak.jpg
ribs.jpg          fish-chips.jpg      caesar-salad.jpg       greek-salad.jpg    caprese-salad.jpg
cobb-salad.jpg    quinoa-salad.jpg    asian-salad.jpg        chocolate-cake.jpg cheesecake.jpg
tiramisu.jpg      brownie.jpg         creme-brulee.jpg       apple-pie.jpg      cappuccino.jpg
orange-juice.jpg  iced-tea.jpg        smoothie.jpg           cola.jpg           water.jpg
```

Roughly 600 × 400 px and under 150 KB each keeps the POS fast. Change the file names in `menuItems.js` if yours differ.

### Logo, name, currency

Settings > Business Profile and Settings > Currency & Stock Defaults (managers). The logo is also available through the small camera button at the top of the sidebar.

### Colours

All colours are variables at the top of `assets/css/global.css` (`--primary`, `--accent`, and so on), with a second set for dark mode under `.dark-theme`.

### Staff

Add real staff under Settings > Staff Accounts, then deactivate the demo accounts (keep at least one active manager).

---

## Backup, restore and reset

All data lives in **this browser on this device**, so back up regularly (Settings > Data & Backup).

- **Download backup** creates `chefos-backup-YYYY-MM-DD.json` with orders, stock, settings and staff accounts. Staff passwords are included only as scrambled hashes, but keep the file private.
- **Restore** replaces the data in the file. The whole file is checked first, and if saving fails halfway everything is put back. You must type `RESTORE` to confirm.
- **Clear orders & reset stock** deletes all orders and the cart and returns stock to its starting amounts. Settings and staff are kept. You must type `DELETE` to confirm.
- **Full reset to a brand-new install:** open the browser's developer tools on the app, go to *Application > Local Storage*, and clear the site's data (or run `localStorage.clear()` in the console). You will be signed out and the demo accounts come back.

Moving to a new computer: download a backup, open the app there, sign in with a demo manager account, then restore the file.

---

## Manual test checklist

There is no automated test suite in this folder yet, so use this after any change. Test in the browser you will really use, and on a tablet if the restaurant will.

1. **Sign in** as `dereck` / `manager123`. Wrong password shows an error; the demo accounts are listed.
2. **POS:** add a few dishes, change quantities, search, switch categories with the keyboard arrows, enter a table number, **Send to Kitchen**. The cart clears and a message appears.
3. **Stock cap:** on the Stock page set an ingredient to a small number, return to the POS, and confirm you cannot add more portions than it allows.
4. **Kitchen:** open `kds.html` (sign in as `chef` in a private window to check roles). Start, mark ready, undo, complete.
5. **Orders:** open the new order, print the receipt, complete it. Filters and search work.
6. **Stock:** the ingredients went down once, not twice. Restock one; check its history; the sidebar badge updates when something is low.
7. **Insights:** today's figures match what you ordered; try each period, a custom range, **Export > CSV** and **Print**.
8. **Settings:** change your password and sign in again with it; add a cashier; reset their password; deactivate them and confirm they are signed out; download a backup; restore it.
9. **Roles:** as `cashier`, the Stock and Insights links are hidden and typing their address redirects you.
10. **Dark mode** on every page, and one tab left open while you place an order in another (it should update by itself).

---

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| Page keeps redirecting to the login page | Not signed in, the session expired (12 hours), or your account was deactivated. Sign in again. |
| Each page seems to have its own data (an order placed on the POS is missing in Orders) | You opened the files with `file://`. Serve the folder over HTTP (see [Quick start](#quick-start)). |
| Icons are missing (empty squares) | Font Awesome could not load; check your internet connection. |
| Charts missing on the Insights page | Chart.js could not load. The page shows a note and all the numbers still work. |
| Every dish shows "Out of stock" | Stock was cleared or edited to zero. Restock on the Stock page, or use Settings > Clear orders & reset stock. |
| One dish shows "Out of stock" while others work | One of its ingredients has no stock item (deleted, or newly added to the recipe). Add it on the Stock page with the matching id (for example `flour`). |
| "Could not save" messages | Browser storage is full or blocked (private windows and some privacy settings do this). Free space, or allow site data. |
| Locked out of every manager account | Clear the site's local storage (see [reset](#backup-restore-and-reset)); demo accounts return. Restore your backup afterwards. |
| Menu photos missing | Add the files to `assets/images/` with the exact names listed above. |

---

## Known limitations

Please read these before using ChefOS in a real restaurant.

- **Data is per browser, per device.** Two tablets do **not** share orders. Only tabs in the *same* browser stay in sync. Real multi-device use needs the backend.
- **Security is for a prototype.** Passwords are salted and hashed, but all checks run in the browser, so a person with access to the device could read or change stored data. Role checks and password rules must be enforced by the server once it exists.
- **Needs internet for icons and charts** (Font Awesome 6.4.0 and Chart.js 4.4.7 from public CDNs). To run fully offline, download these two libraries into `assets/` and change the links.
- **No payments.** Cash/card recording, payment status and payment receipts ("ChefOS Pay") are not built. Receipts show the order, not a payment.
- **No order cancellation or refunds.** Cancelling would also need a rule for returning ingredients to stock.
- **Recipes do not convert units** (see [Customising](#customising)).
- **Printing uses the browser's print dialog.** Any installed printer works, but direct thermal-printer support is not built.
- **Real-device testing is still to do.** The pages were checked in simulated-browser runs during development; try them on your actual tablet, phone and printer.

---

## Roadmap

The planned architecture:

```
ChefOS Frontend      HTML · CSS · JavaScript          (this repository)
        │  JSON over HTTPS
Backend API          Python · Django REST Framework
        │
PostgreSQL           Users · Menu · Orders · Stock · (Payments)
        │
AWS Cloud            Hosting · Backups · Monitoring
```

### 1. Django backend (next)

Suggested layout (replacing the `app.py / models.py / routes.py / database.py` sketch with Django's standard structure):

```
backend/
├── manage.py
├── config/                settings, urls
├── accounts/              custom User (username, name, role, active)
├── menu/                  MenuItem, Category, Recipe (dish ↔ ingredient quantity)
├── stock/                 StockItem, StockMovement (restock, adjustment, sale)
├── orders/                Order, OrderItem, OrderStatusEvent
├── reports/               sales, top items, staff, kitchen-time endpoints
└── requirements.txt
```

How today's data maps across:

| Frontend today | Django |
|---|---|
| `chefos_users` | `User` model with a `role` field; Django hashes passwords (replaces `crypto.js`). |
| `chefos_stock` (+ item `history`) | `StockItem` and `StockMovement` tables. |
| `chefos_orders` (+ `items`, `history`) | `Order`, `OrderItem`, `OrderStatusEvent` tables. |
| `chefos_settings` | A single-row `BusinessSettings` table; logo stored as an uploaded file. |
| `ChefAnalytics` | API endpoints that return the same numbers from SQL. |

Starting endpoints: `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password`, `GET /api/menu`, `POST /api/orders`, `PATCH /api/orders/{id}/status`, `GET /api/orders`, `GET|POST /api/stock`, `POST /api/stock/{id}/restock`, `GET|POST|PATCH|DELETE /api/users`, `GET|PATCH /api/settings`, `GET /api/reports/...`.

Two rules the server must own: **creating an order and deducting its ingredients must happen in one database transaction** (so two cashiers cannot sell the last portion twice), and **every endpoint must check the caller's role**.

Frontend work for this step: rewrite `storage.js` to call the API, make `ChefStock.deductForOrder`, `ChefUsers` and `ChefBackup` thin wrappers over it, and move `ChefAuth` to session or token authentication.

### 2. Payments (ChefOS Pay)

Cash and card recording, payment status on orders, receipts that show payment, and revenue based on paid orders.

### 3. AWS deployment

A common starting point: the static frontend on **S3 + CloudFront**, the Django app on **Elastic Beanstalk or ECS**, the database on **RDS for PostgreSQL** with automated backups, **Route 53 + ACM** for the domain and HTTPS, and **CloudWatch** for logs and alarms. Secrets such as the database password belong in AWS Secrets Manager or environment variables, never in the repository.

### Other ideas

Supplier records and purchase orders, order cancellation with stock return, unit conversion in recipes, direct receipt-printer support, and an installable offline-capable (PWA) version for unreliable restaurant Wi-Fi.

---

## Author

Built by **Dereck Mungoriwo** as a software development and cloud computing portfolio project.
Contact: <dereck.mungoriwo@outlook.com>

*Add a licence file before publishing the code publicly.*

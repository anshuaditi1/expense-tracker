# AI-Assisted Expense Tracker (Full-Stack)

Program 05 · AI Assisted Software Development Lab (BASDLI507)

**Stack:** React 18 + Vite + Recharts (frontend) · Node.js + Express 5 + SQLite via Node built-in `node:sqlite` (backend, REST API)

## Quick start (production mode, one command after build)
```bash
npm run install:all     # install server + client dependencies
npm run build           # build React app into client/dist
npm start               # http://localhost:4000  (API + UI together)
```

## Development mode (hot reload)
```bash
npm run dev:server      # terminal 1 → API on :4000
npm run dev:client      # terminal 2 → UI on :5173 (proxies /api to :4000)
```

## Tests
```bash
npm test                # API smoke tests against an in-memory database
```
Requires Node 22.5+ (works on Node 22 and 24; no C++ build tools needed).

## Features (mapped to the lab slides)
| Phase | Feature |
|---|---|
| Core | Navbar, friendly empty state, add/edit expense modal, table sorted by date (desc), coloured category tags, delete with confirmation |
| Validation | amount > 0 · category required · note ≤ 120 chars · date defaults to today (checked in browser **and** on the server) |
| Data layer | 6 seeded categories; add (name + colour), rename/recolour, delete is blocked when in use unless you reassign expenses to another category. Expenses reference category **id**. Data persists in SQLite (`server/expenses.db`) |
| Analytics | A1 monthly total with % change vs last month · A2 category donut · A3 6-month trend bars · A4 CSV export |

## REST API
| Method | Endpoint | Notes |
|---|---|---|
| GET | `/api/categories` | includes `usage_count` |
| POST | `/api/categories` | `{name, color}` |
| PUT | `/api/categories/:id` | rename / recolour |
| DELETE | `/api/categories/:id[?reassignTo=ID]` | `409` if in use and no `reassignTo` |
| GET | `/api/expenses[?month=YYYY-MM]` | |
| POST | `/api/expenses` | `{amount, category_id, date?, note?}` |
| PUT | `/api/expenses/:id` | |
| DELETE | `/api/expenses/:id` | |
| GET | `/api/analytics/summary?month=` | total, previous, changePct |
| GET | `/api/analytics/breakdown?month=` | per-category totals |
| GET | `/api/analytics/trend?month=` | last 6 months |
| GET | `/api/export.csv` | all expenses, with headers |

## Project layout
```
server/  index.js · app.js (routes) · db.js (schema+seed) · validate.js · test.js
client/  src/App.jsx · api.js · utils.js · components/{ExpenseForm,ExpenseTable,CategoryManager,Analytics}.jsx · styles.css
```
Set `PORT` or `DB_FILE` env vars to change the port or database location.

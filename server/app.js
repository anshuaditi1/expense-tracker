const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const db = require('./db');
const { validateExpense, validateCategory, isMonth } = require('./validate');

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const bad = (res, errors) => res.status(400).json({ error: 'Validation failed', errors });
const catExists = (id) => !!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(id);
const curMonth = () => new Date().toISOString().slice(0, 7);
const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};
const getMonth = (req, res) => {
  const m = req.query.month || curMonth();
  if (!isMonth(m)) { res.status(400).json({ error: 'month must be YYYY-MM' }); return null; }
  return m;
};

const EXPENSE_SELECT = `
  SELECT e.id, e.amount, e.category_id, e.date, e.note,
         c.name AS category_name, c.color AS category_color
  FROM expenses e JOIN categories c ON c.id = e.category_id`;

// ---------- Categories ----------
app.get('/api/categories', (_req, res) => {
  res.json(db.prepare(`
    SELECT c.id, c.name, c.color, COUNT(e.id) AS usage_count
    FROM categories c LEFT JOIN expenses e ON e.category_id = c.id
    GROUP BY c.id ORDER BY c.id`).all());
});

app.post('/api/categories', (req, res) => {
  const { errors, value } = validateCategory(req.body);
  if (Object.keys(errors).length) return bad(res, errors);
  try {
    const r = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)').run(value.name, value.color);
    res.status(201).json({ id: r.lastInsertRowid, ...value, usage_count: 0 });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return bad(res, { name: 'A category with this name already exists' });
    throw e;
  }
});

app.put('/api/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!catExists(id)) return res.status(404).json({ error: 'Category not found' });
  const { errors, value } = validateCategory(req.body);
  if (Object.keys(errors).length) return bad(res, errors);
  try {
    db.prepare('UPDATE categories SET name = ?, color = ? WHERE id = ?').run(value.name, value.color, id);
    res.json({ id, ...value });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return bad(res, { name: 'A category with this name already exists' });
    throw e;
  }
});

// Delete: blocked (409) if in use, unless ?reassignTo=<id> moves the expenses first.
app.delete('/api/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!catExists(id)) return res.status(404).json({ error: 'Category not found' });
  const used = db.prepare('SELECT COUNT(*) AS n FROM expenses WHERE category_id = ?').get(id).n;
  const reassignTo = req.query.reassignTo ? Number(req.query.reassignTo) : null;
  if (used && !reassignTo)
    return res.status(409).json({ error: `Category is used by ${used} expense(s). Reassign them first.`, usage_count: used });
  if (used) {
    if (reassignTo === id || !catExists(reassignTo)) return res.status(400).json({ error: 'Invalid reassignTo category' });
  }
  db.exec('BEGIN');
  try {
    if (used) db.prepare('UPDATE expenses SET category_id = ? WHERE category_id = ?').run(reassignTo, id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  res.status(204).end();
});

// ---------- Expenses ----------
app.get('/api/expenses', (req, res) => {
  const { month } = req.query;
  if (month && !isMonth(month)) return res.status(400).json({ error: 'month must be YYYY-MM' });
  const rows = month
    ? db.prepare(`${EXPENSE_SELECT} WHERE substr(e.date,1,7) = ? ORDER BY e.date DESC, e.id DESC`).all(month)
    : db.prepare(`${EXPENSE_SELECT} ORDER BY e.date DESC, e.id DESC`).all();
  res.json(rows);
});

app.post('/api/expenses', (req, res) => {
  const { errors, value } = validateExpense(req.body, catExists);
  if (Object.keys(errors).length) return bad(res, errors);
  const r = db.prepare('INSERT INTO expenses (amount, category_id, date, note) VALUES (?,?,?,?)')
    .run(value.amount, value.category_id, value.date, value.note);
  res.status(201).json(db.prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).get(r.lastInsertRowid));
});

app.put('/api/expenses/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM expenses WHERE id = ?').get(id)) return res.status(404).json({ error: 'Expense not found' });
  const { errors, value } = validateExpense(req.body, catExists);
  if (Object.keys(errors).length) return bad(res, errors);
  db.prepare('UPDATE expenses SET amount=?, category_id=?, date=?, note=? WHERE id=?')
    .run(value.amount, value.category_id, value.date, value.note, id);
  res.json(db.prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).get(id));
});

app.delete('/api/expenses/:id', (req, res) => {
  const r = db.prepare('DELETE FROM expenses WHERE id = ?').run(Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: 'Expense not found' });
  res.status(204).end();
});

// ---------- Analytics ----------
const monthTotal = (m) =>
  db.prepare("SELECT COALESCE(SUM(amount),0) AS t FROM expenses WHERE substr(date,1,7) = ?").get(m).t;

// A1: total + % change vs previous month
app.get('/api/analytics/summary', (req, res) => {
  const month = getMonth(req, res); if (!month) return;
  const total = monthTotal(month);
  const previous = monthTotal(shiftMonth(month, -1));
  const count = db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE substr(date,1,7) = ?").get(month).n;
  const changePct = previous > 0 ? ((total - previous) / previous) * 100 : null;
  res.json({ month, total, previous, count, changePct });
});

// A2: spend by category for the month
app.get('/api/analytics/breakdown', (req, res) => {
  const month = getMonth(req, res); if (!month) return;
  res.json(db.prepare(`
    SELECT c.id, c.name, c.color, ROUND(SUM(e.amount),2) AS total
    FROM expenses e JOIN categories c ON c.id = e.category_id
    WHERE substr(e.date,1,7) = ?
    GROUP BY c.id ORDER BY total DESC`).all(month));
});

// A3: last 6 months ending at `month` (gaps filled with 0)
app.get('/api/analytics/trend', (req, res) => {
  const month = getMonth(req, res); if (!month) return;
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const m = shiftMonth(month, -i);
    out.push({ month: m, total: monthTotal(m) });
  }
  res.json(out);
});

// A4: CSV export of all expenses
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
app.get('/api/export.csv', (_req, res) => {
  const rows = db.prepare(`${EXPENSE_SELECT} ORDER BY e.date DESC, e.id DESC`).all();
  const lines = ['id,date,category,amount,note',
    ...rows.map((r) => [r.id, r.date, r.category_name, r.amount.toFixed(2), r.note].map(csvCell).join(','))];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="expenses.csv"');
  res.send('\ufeff' + lines.join('\r\n') + '\r\n');
});

// ---------- Monthly budget ----------
app.get('/api/budget', (_req, res) => {
  const r = db.prepare("SELECT value FROM settings WHERE key = 'budget'").get();
  res.json({ amount: r ? Number(r.value) : 0 });
});
app.put('/api/budget', (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1e9) return bad(res, { amount: 'Budget must be 0 or more' });
  db.prepare("INSERT INTO settings (key, value) VALUES ('budget', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(amount));
  res.json({ amount });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// ---------- Serve built frontend (production) ----------
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;

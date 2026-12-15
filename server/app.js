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
const curMonth = () => new Date().toISOString().slice(0, 7);
const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};
const getMonth = (req, res) => {
  const m = req.query.month || curMonth();
  if (!isMonth(m)) {
    res.status(400).json({ error: 'month must be YYYY-MM' });
    return null;
  }
  return m;
};

// ---------- Categories ----------
app.get('/api/categories', async (_req, res) => {
  res.json(await db.listCategories());
});

app.post('/api/categories', async (req, res) => {
  const { errors, value } = validateCategory(req.body);
  if (Object.keys(errors).length) return bad(res, errors);
  try {
    res.status(201).json(await db.createCategory(value));
  } catch (e) {
    if (e.code === 'DUPLICATE_CATEGORY') return bad(res, { name: e.message });
    throw e;
  }
});

app.put('/api/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!(await db.categoryExists(id))) return res.status(404).json({ error: 'Category not found' });
  const { errors, value } = validateCategory(req.body);
  if (Object.keys(errors).length) return bad(res, errors);
  try {
    const updated = await db.updateCategory(id, value);
    if (!updated) return res.status(404).json({ error: 'Category not found' });
    res.json(updated);
  } catch (e) {
    if (e.code === 'DUPLICATE_CATEGORY') return bad(res, { name: e.message });
    throw e;
  }
});

// Delete: blocked (409) if in use, unless ?reassignTo=<id> moves the expenses first.
app.delete('/api/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  const reassignTo = req.query.reassignTo ? Number(req.query.reassignTo) : null;
  const result = await db.deleteCategory(id, reassignTo);
  if (result.status === 'not_found') return res.status(404).json({ error: 'Category not found' });
  if (result.status === 'in_use') {
    return res.status(409).json({
      error: `Category is used by ${result.usage_count} expense(s). Reassign them first.`,
      usage_count: result.usage_count,
    });
  }
  if (result.status === 'invalid_reassign') return res.status(400).json({ error: 'Invalid reassignTo category' });
  res.status(204).end();
});

// ---------- Expenses ----------
app.get('/api/expenses', async (req, res) => {
  const { month } = req.query;
  if (month && !isMonth(month)) return res.status(400).json({ error: 'month must be YYYY-MM' });
  res.json(await db.listExpenses(month));
});

app.post('/api/expenses', async (req, res) => {
  const { errors, value } = await validateExpense(req.body, (id) => db.categoryExists(id));
  if (Object.keys(errors).length) return bad(res, errors);
  res.status(201).json(await db.createExpense(value));
});

app.put('/api/expenses/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!(await db.expenseExists(id))) return res.status(404).json({ error: 'Expense not found' });
  const { errors, value } = await validateExpense(req.body, (cid) => db.categoryExists(cid));
  if (Object.keys(errors).length) return bad(res, errors);
  const updated = await db.updateExpense(id, value);
  if (!updated) return res.status(404).json({ error: 'Expense not found' });
  res.json(updated);
});

app.delete('/api/expenses/:id', async (req, res) => {
  const deleted = await db.deleteExpense(Number(req.params.id));
  if (!deleted) return res.status(404).json({ error: 'Expense not found' });
  res.status(204).end();
});

// ---------- Analytics ----------
// A1: total + % change vs previous month
app.get('/api/analytics/summary', async (req, res) => {
  const month = getMonth(req, res);
  if (!month) return;
  res.json(await db.getSummary(month, shiftMonth(month, -1)));
});

// A2: spend by category for the month
app.get('/api/analytics/breakdown', async (req, res) => {
  const month = getMonth(req, res);
  if (!month) return;
  res.json(await db.getBreakdown(month));
});

// A3: last 6 months ending at `month` (gaps filled with 0)
app.get('/api/analytics/trend', async (req, res) => {
  const month = getMonth(req, res);
  if (!month) return;
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonth(month, -i));
  res.json(await db.getTrend(months));
});

// A4: CSV export of all expenses
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
app.get('/api/export.csv', async (_req, res) => {
  const rows = await db.listExpenses();
  const lines = [
    'id,date,category,amount,note',
    ...rows.map((r) => [r.id, r.date, r.category_name, r.amount.toFixed(2), r.note].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="expenses.csv"');
  res.send('\ufeff' + lines.join('\r\n') + '\r\n');
});

// ---------- Monthly budget ----------
app.get('/api/budget', async (_req, res) => {
  res.json({ amount: await db.getBudget() });
});

app.put('/api/budget', async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1e9) return bad(res, { amount: 'Budget must be 0 or more' });
  res.json({ amount: await db.setBudget(amount) });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// ---------- Serve built frontend (production when running Express standalone) ----------
const dist = path.join(__dirname, '..', 'client', 'dist');
if (!process.env.VERCEL && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;

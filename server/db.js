const path = require('path');

const DEFAULT_CATEGORIES = [
  ['Food', '#fb923c'],
  ['Transport', '#38bdf8'],
  ['Bills', '#f87171'],
  ['Shopping', '#2dd4bf'],
  ['Entertainment', '#facc15'],
  ['Other', '#94a3b8'],
];

const EXPENSE_SELECT = `
  SELECT e.id, e.amount, e.category_id, e.date, e.note,
         c.name AS category_name, c.color AS category_color
  FROM expenses e JOIN categories c ON c.id = e.category_id`;

function duplicateError() {
  const err = new Error('A category with this name already exists');
  err.code = 'DUPLICATE_CATEGORY';
  return err;
}

function isUniqueViolation(err) {
  return err?.code === '23505' || /UNIQUE|duplicate key/i.test(String(err?.message));
}

function normalizeExpense(row) {
  return row ? { ...row, id: Number(row.id), amount: Number(row.amount), category_id: Number(row.category_id) } : null;
}

function createSqliteStore() {
  const { DatabaseSync } = require('node:sqlite');
  const DB_FILE = process.env.DB_FILE || (process.env.VERCEL ? '/tmp/expenses.db' : path.join(__dirname, 'expenses.db'));
  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS expenses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    amount      REAL NOT NULL CHECK (amount > 0),
    category_id INTEGER NOT NULL REFERENCES categories(id),
    date        TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 120)
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
  `);

  const seeded = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
  if (!seeded) {
    const ins = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)');
    DEFAULT_CATEGORIES.forEach(([n, c]) => ins.run(n, c));
  }
  db.exec("UPDATE categories SET color='#2dd4bf' WHERE lower(color)='#a855f7'; UPDATE categories SET color='#facc15' WHERE lower(color)='#ec4899';");

  const catExists = (id) => !!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(id);
  const monthTotal = (m) => db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM expenses WHERE substr(date, 1, 7) = ?').get(m).t;

  return {
    async listCategories() {
      return db.prepare(`
        SELECT c.id, c.name, c.color, COUNT(e.id) AS usage_count
        FROM categories c LEFT JOIN expenses e ON e.category_id = c.id
        GROUP BY c.id ORDER BY c.id`).all();
    },
    async categoryExists(id) {
      return catExists(id);
    },
    async createCategory({ name, color }) {
      try {
        const r = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)').run(name, color);
        return { id: Number(r.lastInsertRowid), name, color, usage_count: 0 };
      } catch (e) {
        if (isUniqueViolation(e)) throw duplicateError();
        throw e;
      }
    },
    async updateCategory(id, { name, color }) {
      if (!catExists(id)) return null;
      try {
        db.prepare('UPDATE categories SET name = ?, color = ? WHERE id = ?').run(name, color, id);
        return { id, name, color };
      } catch (e) {
        if (isUniqueViolation(e)) throw duplicateError();
        throw e;
      }
    },
    async deleteCategory(id, reassignTo) {
      if (!catExists(id)) return { status: 'not_found' };
      const used = db.prepare('SELECT COUNT(*) AS n FROM expenses WHERE category_id = ?').get(id).n;
      if (used && !reassignTo) return { status: 'in_use', usage_count: used };
      if (used && (reassignTo === id || !catExists(reassignTo))) return { status: 'invalid_reassign' };
      db.exec('BEGIN');
      try {
        if (used) db.prepare('UPDATE expenses SET category_id = ? WHERE category_id = ?').run(reassignTo, id);
        db.prepare('DELETE FROM categories WHERE id = ?').run(id);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      return { status: 'deleted' };
    },
    async listExpenses(month) {
      const rows = month
        ? db.prepare(`${EXPENSE_SELECT} WHERE substr(e.date, 1, 7) = ? ORDER BY e.date DESC, e.id DESC`).all(month)
        : db.prepare(`${EXPENSE_SELECT} ORDER BY e.date DESC, e.id DESC`).all();
      return rows.map(normalizeExpense);
    },
    async createExpense({ amount, category_id, date, note }) {
      const r = db.prepare('INSERT INTO expenses (amount, category_id, date, note) VALUES (?,?,?,?)').run(amount, category_id, date, note);
      return normalizeExpense(db.prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).get(r.lastInsertRowid));
    },
    async expenseExists(id) {
      return !!db.prepare('SELECT 1 FROM expenses WHERE id = ?').get(id);
    },
    async updateExpense(id, { amount, category_id, date, note }) {
      if (!db.prepare('SELECT 1 FROM expenses WHERE id = ?').get(id)) return null;
      db.prepare('UPDATE expenses SET amount=?, category_id=?, date=?, note=? WHERE id=?').run(amount, category_id, date, note, id);
      return normalizeExpense(db.prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).get(id));
    },
    async deleteExpense(id) {
      return db.prepare('DELETE FROM expenses WHERE id = ?').run(id).changes > 0;
    },
    async getSummary(month, prevMonth) {
      const total = monthTotal(month);
      const previous = monthTotal(prevMonth);
      const count = db.prepare('SELECT COUNT(*) AS n FROM expenses WHERE substr(date, 1, 7) = ?').get(month).n;
      const changePct = previous > 0 ? ((total - previous) / previous) * 100 : null;
      return { month, total, previous, count, changePct };
    },
    async getBreakdown(month) {
      return db.prepare(`
        SELECT c.id, c.name, c.color, ROUND(SUM(e.amount), 2) AS total
        FROM expenses e JOIN categories c ON c.id = e.category_id
        WHERE substr(e.date, 1, 7) = ?
        GROUP BY c.id ORDER BY total DESC`).all(month);
    },
    async getTrend(months) {
      const placeholders = months.map(() => '?').join(',');
      const rows = db.prepare(`
        SELECT substr(date, 1, 7) AS month, COALESCE(SUM(amount), 0) AS total
        FROM expenses WHERE substr(date, 1, 7) IN (${placeholders})
        GROUP BY 1`).all(...months);
      const byMonth = new Map(rows.map((r) => [r.month, Number(r.total)]));
      return months.map((m) => ({ month: m, total: byMonth.get(m) ?? 0 }));
    },
    async getBudget() {
      const r = db.prepare("SELECT value FROM settings WHERE key = 'budget'").get();
      return r ? Number(r.value) : 0;
    },
    async setBudget(amount) {
      db.prepare("INSERT INTO settings (key, value) VALUES ('budget', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(amount));
      return amount;
    },
  };
}

function createPostgresStore(connectionString) {
  const { neon } = require('@neondatabase/serverless');
  const sql = neon(connectionString);
  let readyPromise = null;

  async function init() {
    await sql.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id    SERIAL PRIMARY KEY,
        name  TEXT NOT NULL,
        color TEXT NOT NULL
      )`);
    await sql.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_lower ON categories (LOWER(name))');
    await sql.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id          SERIAL PRIMARY KEY,
        amount      DOUBLE PRECISION NOT NULL CHECK (amount > 0),
        category_id INTEGER NOT NULL REFERENCES categories(id),
        date        TEXT NOT NULL,
        note        TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 120)
      )`);
    await sql.query('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    await sql.query('CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date)');

    const [{ n }] = await sql.query('SELECT COUNT(*)::int AS n FROM categories');
    if (n === 0) {
      for (const [name, color] of DEFAULT_CATEGORIES) {
        await sql.query('INSERT INTO categories (name, color) VALUES ($1, $2) ON CONFLICT DO NOTHING', [name, color]);
      }
    }
  }

  function ensureReady() {
    if (!readyPromise) {
      readyPromise = init().catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    return readyPromise;
  }

  async function query(text, params = []) {
    await ensureReady();
    return sql.query(text, params);
  }

  async function catExists(id) {
    if (!Number.isInteger(id) || id <= 0) return false;
    const rows = await query('SELECT 1 FROM categories WHERE id = $1', [id]);
    return rows.length > 0;
  }

  return {
    async listCategories() {
      return query(`
        SELECT c.id, c.name, c.color, COUNT(e.id)::int AS usage_count
        FROM categories c LEFT JOIN expenses e ON e.category_id = c.id
        GROUP BY c.id ORDER BY c.id`);
    },
    async categoryExists(id) {
      return catExists(id);
    },
    async createCategory({ name, color }) {
      try {
        const [row] = await query('INSERT INTO categories (name, color) VALUES ($1, $2) RETURNING id, name, color', [name, color]);
        return { ...row, usage_count: 0 };
      } catch (e) {
        if (isUniqueViolation(e)) throw duplicateError();
        throw e;
      }
    },
    async updateCategory(id, { name, color }) {
      if (!(await catExists(id))) return null;
      try {
        const [row] = await query('UPDATE categories SET name = $1, color = $2 WHERE id = $3 RETURNING id, name, color', [name, color, id]);
        return row || null;
      } catch (e) {
        if (isUniqueViolation(e)) throw duplicateError();
        throw e;
      }
    },
    async deleteCategory(id, reassignTo) {
      if (!(await catExists(id))) return { status: 'not_found' };
      const [{ n: used }] = await query('SELECT COUNT(*)::int AS n FROM expenses WHERE category_id = $1', [id]);
      if (used && !reassignTo) return { status: 'in_use', usage_count: used };
      if (used && (reassignTo === id || !(await catExists(reassignTo)))) return { status: 'invalid_reassign' };

      await ensureReady();
      await sql.transaction((txn) => {
        const ops = [];
        if (used) ops.push(txn.query('UPDATE expenses SET category_id = $1 WHERE category_id = $2', [reassignTo, id]));
        ops.push(txn.query('DELETE FROM categories WHERE id = $1', [id]));
        return ops;
      });
      return { status: 'deleted' };
    },
    async listExpenses(month) {
      const rows = month
        ? await query(`${EXPENSE_SELECT} WHERE substr(e.date, 1, 7) = $1 ORDER BY e.date DESC, e.id DESC`, [month])
        : await query(`${EXPENSE_SELECT} ORDER BY e.date DESC, e.id DESC`);
      return rows.map(normalizeExpense);
    },
    async createExpense({ amount, category_id, date, note }) {
      const [inserted] = await query(
        'INSERT INTO expenses (amount, category_id, date, note) VALUES ($1, $2, $3, $4) RETURNING id',
        [amount, category_id, date, note],
      );
      const [row] = await query(`${EXPENSE_SELECT} WHERE e.id = $1`, [inserted.id]);
      return normalizeExpense(row);
    },
    async expenseExists(id) {
      if (!Number.isInteger(id) || id <= 0) return false;
      const rows = await query('SELECT 1 FROM expenses WHERE id = $1', [id]);
      return rows.length > 0;
    },
    async updateExpense(id, { amount, category_id, date, note }) {
      if (!(await this.expenseExists(id))) return null;
      await query('UPDATE expenses SET amount = $1, category_id = $2, date = $3, note = $4 WHERE id = $5', [amount, category_id, date, note, id]);
      const [row] = await query(`${EXPENSE_SELECT} WHERE e.id = $1`, [id]);
      return normalizeExpense(row);
    },
    async deleteExpense(id) {
      if (!Number.isInteger(id) || id <= 0) return false;
      const rows = await query('DELETE FROM expenses WHERE id = $1 RETURNING id', [id]);
      return rows.length > 0;
    },
    async getSummary(month, prevMonth) {
      const [row] = await query(
        `SELECT
           COALESCE(SUM(CASE WHEN substr(date, 1, 7) = $1 THEN amount ELSE 0 END), 0)::float8 AS total,
           COALESCE(SUM(CASE WHEN substr(date, 1, 7) = $2 THEN amount ELSE 0 END), 0)::float8 AS previous,
           COUNT(*) FILTER (WHERE substr(date, 1, 7) = $1)::int AS count
         FROM expenses WHERE substr(date, 1, 7) IN ($1, $2)`,
        [month, prevMonth],
      );
      const changePct = row.previous > 0 ? ((row.total - row.previous) / row.previous) * 100 : null;
      return { month, total: Number(row.total), previous: Number(row.previous), count: Number(row.count), changePct };
    },
    async getBreakdown(month) {
      const rows = await query(`
        SELECT c.id, c.name, c.color, ROUND(SUM(e.amount)::numeric, 2)::float8 AS total
        FROM expenses e JOIN categories c ON c.id = e.category_id
        WHERE substr(e.date, 1, 7) = $1
        GROUP BY c.id ORDER BY total DESC`, [month]);
      return rows.map((r) => ({ ...r, id: Number(r.id), total: Number(r.total) }));
    },
    async getTrend(months) {
      const rows = await query(`
        SELECT substr(date, 1, 7) AS month, COALESCE(SUM(amount), 0)::float8 AS total
        FROM expenses WHERE substr(date, 1, 7) = ANY($1)
        GROUP BY 1`, [months]);
      const byMonth = new Map(rows.map((r) => [r.month, Number(r.total)]));
      return months.map((m) => ({ month: m, total: byMonth.get(m) ?? 0 }));
    },
    async getBudget() {
      const [row] = await query("SELECT value FROM settings WHERE key = 'budget'");
      return row ? Number(row.value) : 0;
    },
    async setBudget(amount) {
      await query(
        "INSERT INTO settings (key, value) VALUES ('budget', $1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [String(amount)],
      );
      return amount;
    },
  };
}

const pgUrl = process.env.DB_FILE !== ':memory:' && (process.env.DATABASE_URL || process.env.POSTGRES_URL);
module.exports = pgUrl ? createPostgresStore(pgUrl) : createSqliteStore();

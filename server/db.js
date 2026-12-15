const path = require('path');
const { DatabaseSync } = require('node:sqlite'); // built into Node 22.5+, no native build needed

const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'expenses.db');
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
  date        TEXT NOT NULL,              -- YYYY-MM-DD
  note        TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 120)
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
`);

// Seed default categories on first run
const seeded = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
if (!seeded) {
  const ins = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)');
  [
       ['Food', '#fb923c'], ['Transport', '#38bdf8'], ['Bills', '#f87171'],
    ['Shopping', '#2dd4bf'], ['Entertainment', '#facc15'], ['Other', '#94a3b8'],].forEach(([n, c]) => ins.run(n, c));
}
db.exec("UPDATE categories SET color='#2dd4bf' WHERE lower(color)='#a855f7'; UPDATE categories SET color='#facc15' WHERE lower(color)='#ec4899';");
module.exports = db;

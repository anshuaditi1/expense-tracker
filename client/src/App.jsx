import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { currentMonth, monthLabel, shiftMonth } from './utils.js';
import ExpenseForm from './components/ExpenseForm.jsx';
import ExpenseTable from './components/ExpenseTable.jsx';
import CategoryManager from './components/CategoryManager.jsx';
import Dashboard from './components/Dashboard.jsx';
import Analytics from './components/Analytics.jsx';

export default function App() {
  const [tab, setTab] = useState('expenses');
  const [month, setMonth] = useState(currentMonth());
  const [categories, setCategories] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [formFor, setFormFor] = useState(null); // null | 'new' | expense object
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0); // bump to refresh analytics
  const [budget, setBudget] = useState(0);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('theme', theme); }, [theme]);

  const refresh = useCallback(async () => {
    try {
      const [c, e, b] = await Promise.all([api.categories(), api.expenses(month), api.budget()]);
      setCategories(c);
      setBudget(b.amount);
      setExpenses(e);
      setError('');
      setVersion((v) => v + 1);
    } catch (err) {
      setError('Could not reach the server. Is the backend running? (' + err.message + ')');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { refresh(); }, [refresh]);

  const total = useMemo(() => expenses.reduce((s, e) => s + e.amount, 0), [expenses]);
  const isCurrent = month === currentMonth();

    return (
    <div className="app">
      <div className="live-bg" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
        <div className="grid" />
        {Array.from({ length: 14 }, (_, i) => (
          <i
            key={i}
            className="coin"
            style={{
              left: `${(i * 7 + 5) % 100}%`,
              animationDelay: `${-i * 1.7}s`,
              animationDuration: `${14 + (i % 5) * 3}s`,
              fontSize: `${14 + (i % 4) * 6}px`,
            }}
          >
            {['₹', '💸', '✦', '◆'][i % 4]}
          </i>
        ))}
      </div>

      <header className="navbar">
        <h1><span className="logo">💸</span> Expense Tracker <span className="sub">INR</span></h1>
        <nav className="tabs" aria-label="Primary">
          <button className={`tab ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>Expenses</button>
          <button className={`tab ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>Analytics</button>
          <button className={`tab ${tab === 'categories' ? 'active' : ''}`} onClick={() => setTab('categories')}>Categories</button>
        </nav>
        <button className="btn icon" aria-label="Toggle theme" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
        <button className="btn primary" onClick={() => setFormFor('new')}>＋ Add Expense</button>
      </header>

      <main className="main">
        {error && <div className="alert">{error}</div>}

        {tab !== 'categories' && (
          <div className="month-bar">
            <button className="btn icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <strong className="month-name">{monthLabel(month)}</strong>
            <button className="btn icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent}>›</button>
            {!isCurrent && <button className="btn ghost" onClick={() => setMonth(currentMonth())}>This month</button>}
            <a className="btn ghost export" href="/api/export.csv" download>⬇ Export CSV</a>
          </div>
        )}

        {loading ? <p className="muted">Loading…</p> : (
          <>
            {tab === 'expenses' && (
              <>
              <Dashboard expenses={expenses} month={month} total={total} budget={budget} onSaveBudget={async (a) => { await api.setBudget(a); setBudget(a); }} />
              <ExpenseTable
                expenses={expenses}
                categories={categories}
                onEdit={setFormFor}
                onDelete={async (id) => { await api.deleteExpense(id); refresh(); }}
                onAdd={() => setFormFor('new')}
              />
              </>
            )}
            {tab === 'analytics' && <Analytics month={month} version={version} expenses={expenses} budget={budget} />}
            {tab === 'categories' && <CategoryManager categories={categories} onChange={refresh} />}
          </>
        )}
      </main>

      {formFor && (
        <ExpenseForm
          categories={categories}
          expense={formFor === 'new' ? null : formFor}
          onClose={() => setFormFor(null)}
          onSaved={() => { setFormFor(null); refresh(); }}
        />
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { fmtDate, inr } from '../utils.js';

export default function ExpenseTable({ expenses, categories, onEdit, onDelete, onAdd }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState('date');

  // Filtering and sorting stay client-side (as in the lab slides).
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return expenses
      .filter((e) => (!cat || String(e.category_id) === cat) && (!t || e.note.toLowerCase().includes(t) || e.category_name.toLowerCase().includes(t)))
      .sort((a, b) =>
        sort === 'high' ? b.amount - a.amount : sort === 'low' ? a.amount - b.amount : sort === 'old' ? a.date.localeCompare(b.date) || a.id - b.id : b.date.localeCompare(a.date) || b.id - a.id);
  }, [expenses, q, cat, sort]);
  const total = rows.reduce((s, e) => s + e.amount, 0);

  if (!expenses.length) {
    return (
      <div className="empty card">
        <div className="empty-icon">🧾</div>
        <h2>No expenses this month</h2>
        <p className="muted">Add your first expense to start tracking where your money goes.</p>
        <button className="btn primary" onClick={onAdd}>＋ Add Expense</button>
      </div>
    );
  }

  const confirmDelete = (e) => {
    if (window.confirm(`Delete ${inr(e.amount)} (${e.category_name}) on ${fmtDate(e.date)}?`)) onDelete(e.id);
  };

  return (
    <div className="card">
      <div className="filters">
        <input className="grow" type="search" placeholder="🔍 Search notes or categories…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="date">Newest first</option><option value="old">Oldest first</option>
          <option value="high">Amount: high → low</option><option value="low">Amount: low → high</option>
        </select>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Category</th><th>Note</th><th className="num">Amount</th><th aria-label="Actions"></th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="nowrap">{fmtDate(e.date)}</td>
                <td><span className="tag" style={{ background: e.category_color + '26', color: e.category_color, borderColor: e.category_color + '66' }}>● {e.category_name}</span></td>
                <td className="note">{e.note || <span className="muted">—</span>}</td>
                <td className="num strong">{inr(e.amount)}</td>
                <td className="actions">
                  <button className="btn small ghost" onClick={() => onEdit(e)}>Edit</button>
                  <button className="btn small danger" onClick={() => confirmDelete(e)}>Delete</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="5" className="muted" style={{ textAlign: 'center', padding: '2rem' }}>No expenses match your filters.</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan="3">{rows.length === expenses.length ? 'Total' : 'Filtered total'} ({rows.length})</td><td className="num strong">{inr(total)}</td><td></td></tr></tfoot>
        </table>
      </div>
    </div>
  );
}

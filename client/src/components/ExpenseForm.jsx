import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { todayStr } from '../utils.js';

// Client-side validation mirrors the server's rules (server remains the source of truth).
function validate(f) {
  const e = {};
  const amt = Number(f.amount);
  if (f.amount === '' || !Number.isFinite(amt) || amt <= 0) e.amount = 'Enter an amount greater than 0';
  if (!f.category_id) e.category_id = 'Please choose a category';
  if (!f.date) e.date = 'Date is required';
  if (f.note.length > 120) e.note = 'Note must be 120 characters or fewer';
  return e;
}

export default function ExpenseForm({ categories, expense, onClose, onSaved }) {
  const [f, setF] = useState({
    amount: expense ? String(expense.amount) : '',
    category_id: expense ? String(expense.category_id) : '',
    date: expense ? expense.date : todayStr(),
    note: expense ? expense.note : '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const first = useRef(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(ev) {
    ev.preventDefault();
    const errs = validate(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setServerError('');
    try {
      const body = { ...f, amount: Number(f.amount), category_id: Number(f.category_id) };
      expense ? await api.updateExpense(expense.id, body) : await api.addExpense(body);
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      setServerError(err.message);
      setSaving(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} noValidate role="dialog" aria-modal="true" aria-label="Expense form">
        <h2>{expense ? 'Edit Expense' : 'Add Expense'}</h2>

        <label>Amount (₹)
          <input ref={first} type="number" step="0.01" min="0" inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder="0.00" />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </label>

        <label>Category
          <select value={f.category_id} onChange={set('category_id')}>
            <option value="">Select a category…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.category_id && <span className="field-error">{errors.category_id}</span>}
        </label>

        <label>Date
          <input type="date" value={f.date} onChange={set('date')} />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </label>

        <label>Note <span className="muted small">(optional)</span>
          <textarea rows="2" value={f.note} onChange={set('note')} placeholder="What was it for?" />
          <span className={f.note.length > 120 ? 'field-error' : 'muted small right'}>{f.note.length}/120</span>
          {errors.note && f.note.length <= 120 && <span className="field-error">{errors.note}</span>}
        </label>

        {serverError && !Object.keys(errors).length && <div className="alert">{serverError}</div>}

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving…' : expense ? 'Save changes' : 'Add expense'}</button>
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import { api } from '../api.js';

function Row({ cat, others, onChange }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cat.name);
  const [color, setColor] = useState(cat.color);
  const [err, setErr] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [target, setTarget] = useState('');

  async function save() {
    try { await api.updateCategory(cat.id, { name, color }); setEditing(false); setErr(''); onChange(); }
    catch (e) { setErr(e.errors?.name || e.errors?.color || e.message); }
  }
  async function remove() {
    try { await api.deleteCategory(cat.id, target || undefined); onChange(); }
    catch (e) { setErr(e.message); }
  }
  function startDelete() {
    setErr('');
    if (cat.usage_count === 0) {
      if (window.confirm(`Delete category "${cat.name}"?`)) remove();
    } else {
      setDeleting(true);
    }
  }

  return (
    <li className="cat-row">
      {editing ? (
        <>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colour" />
          <input className="grow" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
          <button className="btn small primary" onClick={save}>Save</button>
          <button className="btn small ghost" onClick={() => { setEditing(false); setName(cat.name); setColor(cat.color); setErr(''); }}>Cancel</button>
        </>
      ) : (
        <>
          <span className="dot" style={{ background: cat.color }} />
          <span className="grow strong">{cat.name}</span>
          <span className="muted small">{cat.usage_count} expense{cat.usage_count === 1 ? '' : 's'}</span>
          <button className="btn small ghost" onClick={() => setEditing(true)}>Edit</button>
          <button className="btn small danger" onClick={startDelete} disabled={others.length === 0 && cat.usage_count > 0}>Delete</button>
        </>
      )}
      {deleting && (
        <div className="reassign">
          <span>“{cat.name}” is used by {cat.usage_count} expense(s). Move them to:</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose category…</option>
            {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="btn small danger" disabled={!target} onClick={remove}>Reassign &amp; delete</button>
          <button className="btn small ghost" onClick={() => setDeleting(false)}>Cancel</button>
        </div>
      )}
      {err && <div className="field-error full">{err}</div>}
    </li>
  );
}

export default function CategoryManager({ categories, onChange }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#14b8a6');
  const [err, setErr] = useState('');

  async function add(e) {
    e.preventDefault();
    try { await api.addCategory({ name, color }); setName(''); setErr(''); onChange(); }
    catch (e2) { setErr(e2.errors?.name || e2.errors?.color || e2.message); }
  }

  return (
    <div className="card pad">
      <h2>Categories</h2>
      <form className="cat-add" onSubmit={add}>
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colour" />
        <input className="grow" placeholder="New category name" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit">Add category</button>
      </form>
      {err && <div className="field-error">{err}</div>}
      <ul className="cat-list">
        {categories.map((c) => (
          <Row key={c.id} cat={c} others={categories.filter((o) => o.id !== c.id)} onChange={onChange} />
        ))}
      </ul>
    </div>
  );
}

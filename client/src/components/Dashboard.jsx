import { useState } from 'react';
import { inr } from '../utils.js';

export default function Dashboard({ expenses, month, total, budget, onSaveBudget }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const now = new Date();
  const isCur = now.getFullYear() === y && now.getMonth() + 1 === m;
  const elapsed = isCur ? now.getDate() : daysInMonth;
  const avg = total / elapsed;
  const projected = isCur ? avg * daysInMonth : total;

  const cats = {};
  expenses.forEach((e) => {
    cats[e.category_name] = cats[e.category_name] || { name: e.category_name, color: e.category_color, t: 0 };
    cats[e.category_name].t += e.amount;
  });
  const top = Object.values(cats).sort((a, b) => b.t - a.t)[0];
  const biggest = [...expenses].sort((a, b) => b.amount - a.amount)[0];

  const pct = budget > 0 ? (total / budget) * 100 : 0;
  const state = pct > 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
  const left = budget - total;

  const save = async () => { await onSaveBudget(Number(val) || 0); setEditing(false); };

  return (
    <section className="dash">
      <div className="card pad budget">
        <div className="row">
          <div>
            <div className="muted small upper">Monthly budget</div>
            <div className="big">{budget > 0 ? inr(total) : inr(total)}<span className="muted of"> {budget > 0 && `/ ${inr(budget)}`}</span></div>
          </div>
          {editing ? (
            <div className="row gap">
              <input type="number" min="0" autoFocus value={val} placeholder="e.g. 20000" onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
              <button className="btn small primary" onClick={save}>Save</button>
              <button className="btn small ghost" onClick={() => setEditing(false)}>×</button>
            </div>
          ) : (
            <button className="btn small ghost" onClick={() => { setVal(budget || ''); setEditing(true); }}>{budget > 0 ? '✎ Edit budget' : '＋ Set budget'}</button>
          )}
        </div>
        {budget > 0 ? (
          <>
            <div className="bar"><div className={`fill ${state}`} style={{ width: Math.min(pct, 100) + '%' }} /></div>
            <div className={`bmsg ${state}`}>
              {state === 'over' ? `⚠ Over budget by ${inr(-left)}` : state === 'warn' ? `⚡ ${pct.toFixed(0)}% used — only ${inr(left)} left` : `✓ On track — ${inr(left)} left (${pct.toFixed(0)}% used)`}
            </div>
          </>
        ) : <div className="muted small">Set a monthly budget to track your spending and get alerts.</div>}
      </div>

      <div className="stat"><span className="ico">📅</span><div className="muted small upper">Daily average</div><div className="val">{inr(Math.round(avg))}</div></div>
      <div className="stat"><span className="ico">🔮</span><div className="muted small upper">{isCur ? 'Projected month-end' : 'Month total'}</div><div className="val">{inr(Math.round(projected))}</div></div>
      <div className="stat"><span className="ico">🏆</span><div className="muted small upper">Top category</div><div className="val" style={top ? { color: top.color } : {}}>{top ? top.name : '—'}</div></div>
      <div className="stat"><span className="ico">💎</span><div className="muted small upper">Biggest expense</div><div className="val">{biggest ? inr(biggest.amount) : '—'}</div></div>
    </section>
  );
}

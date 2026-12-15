import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { fmtDate, inr, monthLabel } from '../utils.js';

const CYAN = '#22d3ee', GREEN = '#34d399', GOLD = '#fbbf24';
const WK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function Analytics({ month, version, expenses = [], budget = 0 }) {
  const [summary, setSummary] = useState(null);
  const [breakdown, setBreakdown] = useState([]);
  const [trend, setTrend] = useState([]);

  useEffect(() => {
    let live = true;
    Promise.all([api.summary(month), api.breakdown(month), api.trend(month)]).then(([s, b, t]) => {
      if (!live) return;
      setSummary(s); setBreakdown(b);
      setTrend(t.map((x) => ({ ...x, label: monthLabel(x.month, true) })));
    });
    return () => { live = false; };
  }, [month, version]);

  const d = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const n = new Date(y, m, 0).getDate();
    const now = new Date();
    const upto = now.getFullYear() === y && now.getMonth() + 1 === m ? now.getDate() : n;
    const days = Array.from({ length: n }, (_, i) => ({ day: i + 1, total: 0, cum: null }));
    const wk = WK.map((name) => ({ name, total: 0 }));
    expenses.forEach((e) => {
      days[Number(e.date.slice(8, 10)) - 1].total += e.amount;
      wk[new Date(e.date + 'T00:00:00').getDay()].total += e.amount;
    });
    let run = 0;
    days.forEach((x) => { run += x.total; if (x.day <= upto) x.cum = run; });
    return {
      days, wk, upto, offset: new Date(y, m - 1, 1).getDay(),
      max: Math.max(...days.map((x) => x.total), 0),
      busiest: days.reduce((a, b) => (b.total > a.total ? b : a), days[0]),
      noSpend: days.slice(0, upto).filter((x) => x.total === 0).length,
      top: [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5),
    };
  }, [month, expenses]);

  if (!summary) return <p className="muted">Loading…</p>;
  const { total, previous, changePct, count } = summary;
  const up = changePct > 0;

  return (
    <div className="analytics">
      <div className="kpis wide">
        <div className="kpi"><span className="muted small upper">Total spend</span><b className="grad-text">{inr(total)}</b>
          <span className={changePct === null ? 'muted small' : up ? 'delta up' : 'delta down'}>
            {changePct === null ? 'No previous month' : `${up ? '▲' : '▼'} ${Math.abs(changePct).toFixed(1)}% vs ${inr(previous)}`}</span></div>
        <div className="kpi"><span className="muted small upper">Transactions</span><b>{count}</b><span className="muted small">Avg {inr(count ? Math.round(total / count) : 0)} each</span></div>
        <div className="kpi"><span className="muted small upper">Busiest day</span><b>{d.busiest.total ? `Day ${d.busiest.day}` : '—'}</b><span className="muted small">{d.busiest.total ? inr(d.busiest.total) : 'No spending yet'}</span></div>
        <div className="kpi"><span className="muted small upper">No-spend days</span><b>{d.noSpend}</b><span className="muted small">of {d.upto} days so far 🌿</span></div>
      </div>

      <div className="card pad">
        <h3>Category breakdown</h3>
        {breakdown.length === 0 ? <p className="muted">No expenses this month.</p> : (
          <div className="donut">
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={breakdown} dataKey="total" nameKey="name" innerRadius={72} outerRadius={104} paddingAngle={3} stroke="none">
                  {breakdown.map((x) => <Cell key={x.id} fill={x.color} />)}
                </Pie>
                <Tooltip formatter={(v) => inr(v)} />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center"><span className="muted small">Total</span><b>{inr(total)}</b></div>
          </div>
        )}
      </div>

      <div className="card pad">
        <h3>Where it went</h3>
        {breakdown.length === 0 ? <p className="muted">Nothing yet.</p> : breakdown.map((x) => (
          <div className="share" key={x.id}>
            <div className="row"><span className="strong"><i className="dot" style={{ background: x.color, color: x.color }} /> {x.name}</span><span>{inr(x.total)} <span className="muted small">· {((x.total / total) * 100).toFixed(0)}%</span></span></div>
            <div className="bar thin"><div className="fill" style={{ width: (x.total / total) * 100 + '%', background: x.color }} /></div>
          </div>
        ))}
      </div>

      <div className="card pad wide">
        <h3>Cumulative spend {budget > 0 && <span className="muted small">vs budget {inr(budget)}</span>}</h3>
        <ResponsiveContainer width="100%" height={250}>
          <AreaChart data={d.days}>
            <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CYAN} stopOpacity={0.55} /><stop offset="100%" stopColor={GREEN} stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="day" /><YAxis tickFormatter={(v) => '₹' + v} width={70} />
            <Tooltip formatter={(v) => inr(v)} labelFormatter={(x) => 'Day ' + x} />
            {budget > 0 && <ReferenceLine y={budget} stroke={GOLD} strokeDasharray="6 4" strokeWidth={2} label={{ value: 'Budget', fill: GOLD, position: 'insideTopRight' }} />}
            <Area type="monotone" dataKey="cum" name="Spent so far" stroke={CYAN} strokeWidth={3} fill="url(#cg)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="card pad">
        <h3>Spending calendar</h3>
        <div className="heat">
          {WK.map((w) => <span key={w} className="hw muted small">{w[0]}</span>)}
          {Array.from({ length: d.offset }, (_, i) => <span key={'b' + i} />)}
          {d.days.map((x) => (
            <span key={x.day} className={x.total ? 'cell on' : 'cell'} style={{ '--i': d.max ? Math.max(0.18, x.total / d.max) : 0 }} title={`Day ${x.day}: ${inr(x.total)}`}>{x.day}</span>
          ))}
        </div>
        <div className="muted small legend">Less <i className="cell on" style={{ '--i': 0.2 }} /><i className="cell on" style={{ '--i': 0.6 }} /><i className="cell on" style={{ '--i': 1 }} /> More</div>
      </div>

      <div className="card pad">
        <h3>By day of week</h3>
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={d.wk}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" /><YAxis tickFormatter={(v) => '₹' + v} width={64} />
            <Tooltip formatter={(v) => inr(v)} cursor={{ fill: 'rgba(34,211,238,.08)' }} />
            <Bar dataKey="total" name="Spent" radius={[6, 6, 0, 0]}>
              {d.wk.map((x, i) => <Cell key={i} fill={x.total === Math.max(...d.wk.map((w) => w.total)) && x.total > 0 ? GOLD : CYAN} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="card pad">
        <h3>Last 6 months</h3>
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={trend}>
            <defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={GREEN} /><stop offset="100%" stopColor={CYAN} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" /><YAxis tickFormatter={(v) => '₹' + v} width={64} />
            <Tooltip formatter={(v) => inr(v)} cursor={{ fill: 'rgba(52,211,153,.08)' }} />
            <Bar dataKey="total" name="Total spend" fill="url(#tg)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="card pad">
        <h3>Top 5 expenses</h3>
        {d.top.length === 0 ? <p className="muted">Nothing yet.</p> : d.top.map((e, i) => (
          <div className="toprow" key={e.id}>
            <span className="rank">{i + 1}</span>
            <div className="grow"><div className="strong">{e.note || e.category_name}</div><div className="muted small">{e.category_name} · {fmtDate(e.date)}</div></div>
            <b>{inr(e.amount)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
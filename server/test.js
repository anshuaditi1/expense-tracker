// Minimal API smoke tests (run: npm test). Uses a throw-away in-memory DB.
process.env.DB_FILE = ':memory:';
const assert = require('assert');
const app = require('./app');

const server = app.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/api`;
  const j = (p, o = {}) => fetch(base + p, { headers: { 'Content-Type': 'application/json' }, ...o,
    body: o.body && JSON.stringify(o.body) });
  try {
    const cats = await (await j('/categories')).json();
    assert.strictEqual(cats.length, 6);
    const food = cats[0].id, bills = cats[2].id;

    let r = await j('/expenses', { method: 'POST', body: { amount: 0, category_id: food } });
    assert.strictEqual(r.status, 400);                               // amount > 0
    r = await j('/expenses', { method: 'POST', body: { amount: 5 } });
    assert.strictEqual(r.status, 400);                               // category required
    r = await j('/expenses', { method: 'POST', body: { amount: 5, category_id: food, note: 'x'.repeat(121) } });
    assert.strictEqual(r.status, 400);                               // note <= 120

    r = await j('/expenses', { method: 'POST', body: { amount: 450, category_id: food, date: '2026-11-03', note: 'Groceries, "bulk"' } });
    assert.strictEqual(r.status, 201);
    const e = await r.json();
    await j('/expenses', { method: 'POST', body: { amount: 1800, category_id: bills, date: '2026-11-05' } });
    await j('/expenses', { method: 'POST', body: { amount: 1000, category_id: food, date: '2026-10-05' } });

    const s = await (await j('/analytics/summary?month=2026-11')).json();
    assert.strictEqual(s.total, 2250); assert.strictEqual(s.changePct, 125);
    const b = await (await j('/analytics/breakdown?month=2026-11')).json();
    assert.strictEqual(b.length, 2);
    const t = await (await j('/analytics/trend?month=2026-11')).json();
    assert.strictEqual(t.length, 6); assert.strictEqual(t[5].total, 2250);

    r = await j(`/categories/${food}`, { method: 'DELETE' });
    assert.strictEqual(r.status, 409);                               // in use -> blocked
    r = await j(`/categories/${food}?reassignTo=${bills}`, { method: 'DELETE' });
    assert.strictEqual(r.status, 204);                               // reassign works
    const all = await (await j('/expenses')).json();
    assert.ok(all.every((x) => x.category_id === bills));

    r = await j('/categories', { method: 'POST', body: { name: 'bills', color: '#000000' } });
    assert.strictEqual(r.status, 400);                               // duplicate (case-insensitive)

    const csv = await (await j('/export.csv')).text();
    assert.ok(csv.includes('id,date,category,amount,note'));
    r = await j(`/expenses/${e.id}`, { method: 'DELETE' });
    assert.strictEqual(r.status, 204);
    console.log('All API tests passed ✔');
  } catch (err) { console.error('FAIL', err); process.exitCode = 1; }
  finally { server.close(); }
});

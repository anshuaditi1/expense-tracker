// Validation rules from the lab: amount > 0 · category required · note <= 120 chars · date defaults to today
const todayStr = () => new Date().toISOString().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const isColor = (s) => /^#[0-9a-fA-F]{6}$/.test(s);

async function validateExpense(body, categoryExists) {
  const errors = {};
  const amount = Number(body.amount);
  if (body.amount === '' || body.amount == null || !Number.isFinite(amount) || amount <= 0)
    errors.amount = 'Amount must be a number greater than 0';
  else if (amount > 1e9) errors.amount = 'Amount is too large';
  const category_id = Number(body.category_id);
  if (!body.category_id || !Number.isInteger(category_id)) errors.category_id = 'Category is required';
  else if (!(await categoryExists(category_id))) errors.category_id = 'Category does not exist';
  const date = body.date || todayStr();
  if (!isDate(date)) errors.date = 'Date must be YYYY-MM-DD';
  const note = (body.note ?? '').toString().trim();
  if (note.length > 120) errors.note = 'Note must be 120 characters or fewer';
  return {
    errors,
    value: { amount: Math.round(amount * 100) / 100, category_id, date, note },
  };
}

function validateCategory(body) {
  const errors = {};
  const name = (body.name ?? '').toString().trim();
  if (!name) errors.name = 'Name is required';
  else if (name.length > 30) errors.name = 'Name must be 30 characters or fewer';
  if (!isColor(body.color || '')) errors.color = 'Color must be a hex value like #ff8800';
  return { errors, value: { name, color: body.color } };
}

module.exports = { validateExpense, validateCategory, isMonth, todayStr };

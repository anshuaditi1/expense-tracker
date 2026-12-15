// Thin wrapper around the REST API. Throws {status, message, errors} on failure.
async function request(path, options = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.errors = data.errors || {};
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  categories: () => request('/categories'),
  addCategory: (b) => request('/categories', { method: 'POST', body: b }),
  updateCategory: (id, b) => request(`/categories/${id}`, { method: 'PUT', body: b }),
  deleteCategory: (id, reassignTo) =>
    request(`/categories/${id}${reassignTo ? `?reassignTo=${reassignTo}` : ''}`, { method: 'DELETE' }),

  expenses: (month) => request(`/expenses${month ? `?month=${month}` : ''}`),
  addExpense: (b) => request('/expenses', { method: 'POST', body: b }),
  updateExpense: (id, b) => request(`/expenses/${id}`, { method: 'PUT', body: b }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),

  budget: () => request('/budget'),
  setBudget: (amount) => request('/budget', { method: 'PUT', body: { amount } }),

  summary: (m) => request(`/analytics/summary?month=${m}`),
  breakdown: (m) => request(`/analytics/breakdown?month=${m}`),
  trend: (m) => request(`/analytics/trend?month=${m}`),
};

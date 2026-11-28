const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getStats: (range = 'all') => request(`/stats?range=${encodeURIComponent(range)}`),
  getLogs: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
    });
    return request(`/logs?${qs.toString()}`);
  },
  ruleAction: (payload) =>
    request('/rules/action', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAllowedDomains: () => request('/allowed-domains'),
  addAllowedDomain: (domain, label) =>
    request('/allowed-domains', {
      method: 'POST',
      body: JSON.stringify({ domain, label }),
    }),
  deleteAllowedDomain: (id) =>
    request(`/allowed-domains/${id}`, {
      method: 'DELETE',
    }),
  testGateway: (origin, domain, path = '/gateway/test/live-odds') =>
    fetch(path, {
      headers: {
        'X-Forwarded-Host': domain,
        Origin: origin,
      },
    }).then(async (r) => ({ status: r.status, body: await r.json() })),
};

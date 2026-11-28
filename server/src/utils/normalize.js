export function extractHostname(value = '') {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null' || trimmed === '-') return '';
  try {
    const withProto = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return trimmed.split(':')[0].toLowerCase();
  }
}

export function normalizeOrigin(originHeader = '', refererHeader = '') {
  const raw = (originHeader || '').trim();
  if (raw && raw !== 'null' && raw !== '-') {
    try {
      const u = new URL(raw.includes('://') ? raw : `https://${raw}`);
      return `${u.protocol}//${u.host}`.toLowerCase();
    } catch {
      return raw.toLowerCase();
    }
  }
  const ref = (refererHeader || '').trim();
  if (ref && ref !== 'null' && ref !== '-') {
    try {
      const u = new URL(ref);
      return `${u.protocol}//${u.host}`.toLowerCase();
    } catch {
      return ref.toLowerCase();
    }
  }
  return 'direct-no-origin';
}

export function detectBypass({ origin, domain, userAgent, allowedHosts = [] }) {
  const originHost = extractHostname(origin);
  const targetDomain = extractHostname(domain);
  const ua = (userAgent || '').toLowerCase();

  const automatedTools = ['curl/', 'python-requests', 'postmanruntime', 'axios/', 'go-http-client', 'wget/', 'scrapy', 'node-fetch', 'undici'];
  const matchedTool = automatedTools.find((t) => ua.includes(t));

  if (origin === 'direct-no-origin') {
    if (matchedTool) {
      return {
        isBypassAttempt: true,
        bypassReason: `Direct API bypass via automated client (${matchedTool.replace('/', '')}) without Origin`,
      };
    }
    return {
      isBypassAttempt: true,
      bypassReason: 'Direct API request with missing Origin & Referer headers',
    };
  }

  if (allowedHosts.length > 0 && originHost && !allowedHosts.includes(originHost)) {
    return {
      isBypassAttempt: true,
      bypassReason: `Unauthorized Origin (${originHost}) calling API on ${targetDomain || 'VPS'}`,
    };
  }

  if (originHost && targetDomain && originHost !== targetDomain && allowedHosts.length === 0) {
    return {
      isBypassAttempt: true,
      bypassReason: `Cross-origin API usage: ${originHost} -> ${targetDomain}`,
    };
  }

  return { isBypassAttempt: false, bypassReason: '' };
}

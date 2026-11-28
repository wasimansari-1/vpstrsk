/**
 * Drop-in Middleware for any existing Express.js API running on KM2 (72.61.172.110).
 * Checks KM2 Tracker for Block / Custom News and logs every request + response.
 */
export function km2TrackerMiddleware({
  trackerUrl = 'http://127.0.0.1:5050',
  ingestKey = 'km2-ingest-secret-change-me',
} = {}) {
  return async (req, res, next) => {
    const start = Date.now();
    const origin = req.headers.origin || req.headers.referer || '';
    const domain = req.headers['x-forwarded-host'] || req.headers.host || '72.61.172.110';
    const ip = req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.ip;

    try {
      const checkRes = await fetch(
        `${trackerUrl}/api/check-origin?origin=${encodeURIComponent(origin)}&domain=${encodeURIComponent(domain)}&ip=${encodeURIComponent(ip)}`
      );
      const policy = await checkRes.json();

      if (policy.customNewsEnabled && policy.customNewsMode === 'override') {
        fetch(`${trackerUrl}/api/ingest`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-ingest-key': ingestKey },
          body: JSON.stringify({
            domain,
            origin,
            clientIp: ip,
            userAgent: req.headers['user-agent'],
            method: req.method,
            path: req.originalUrl,
            statusCode: 200,
            responseType: 'custom_news',
            responseSummary: `Custom News Sent: ${policy.customNewsMessage}`,
            latencyMs: Date.now() - start,
          }),
        }).catch(() => {});

        return res.status(200).json({
          status: 'notice',
          title: policy.customNewsTitle,
          news: policy.customNewsMessage,
        });
      }

      if (policy.blocked) {
        return res.status(403).json({ error: 'Blocked by KM2 Guard' });
      }
    } catch {
      // Fail open if tracker is restarting
    }

    res.on('finish', () => {
      fetch(`${trackerUrl}/api/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ingest-key': ingestKey },
        body: JSON.stringify({
          domain,
          origin,
          clientIp: ip,
          userAgent: req.headers['user-agent'],
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          responseSummary: `HTTP ${res.statusCode}`,
          latencyMs: Date.now() - start,
        }),
      }).catch(() => {});
    });

    return next();
  };
}

import express from 'express';
import { findMatchingRule, getAllowedHosts, recordLog } from '../middleware/gatewayGuard.js';
import { detectBypass, extractHostname, normalizeOrigin } from '../utils/normalize.js';

const router = express.Router();

// Check origin policy (used by Nginx auth_request or external Node/Python APIs)
router.get('/check-origin', async (req, res) => {
  try {
    const domain = extractHostname(req.query.domain || req.headers['x-forwarded-host'] || req.headers.host || '');
    const origin = normalizeOrigin(req.query.origin || req.headers.origin || '', req.query.referer || req.headers.referer || '');
    const clientIp = (req.query.ip || req.headers['x-real-ip'] || req.ip || '').toString().replace('::ffff:', '');

    const rule = await findMatchingRule({ origin, domain, clientIp });

    if (rule?.customNewsEnabled) {
      return res.json({
        allowed: rule.status !== 'blocked',
        blocked: rule.status === 'blocked',
        customNewsEnabled: true,
        customNewsMode: rule.customNewsMode,
        customNewsTitle: rule.customNewsTitle,
        customNewsMessage: rule.customNewsMessage,
        origin,
        domain,
      });
    }

    if (rule?.status === 'blocked') {
      return res.status(403).json({
        allowed: false,
        blocked: true,
        customNewsEnabled: false,
        origin,
        domain,
        reason: `Blocked by KM2 rule (${rule.identifier})`,
      });
    }

    return res.json({
      allowed: true,
      blocked: false,
      customNewsEnabled: false,
      origin,
      domain,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Ingest telemetry from Nginx / PM2 / external apps on KM2 VPS
router.post('/ingest', async (req, res) => {
  try {
    const ingestKey = process.env.INGEST_KEY;
    if (ingestKey && req.headers['x-ingest-key'] !== ingestKey && req.query.key !== ingestKey) {
      return res.status(401).json({ error: 'Invalid ingest key' });
    }

    const items = Array.isArray(req.body) ? req.body : [req.body];
    const allowedHosts = await getAllowedHosts();
    const saved = [];

    for (const item of items) {
      if (!item) continue;
      const domain = extractHostname(item.domain || item.host || process.env.VPS_IP || '72.61.172.110');
      const rawOrigin = item.origin || '';
      const referer = item.referer || '';
      const origin = normalizeOrigin(rawOrigin, referer);
      const clientIp = (item.clientIp || item.ip || 'unknown').toString().replace('::ffff:', '');
      const userAgent = item.userAgent || '';
      const statusCode = Number(item.statusCode || 200);

      const detected = detectBypass({ origin, domain, userAgent, allowedHosts });
      const isBypassAttempt = typeof item.isBypassAttempt === 'boolean' ? item.isBypassAttempt : detected.isBypassAttempt;
      const bypassReason = item.bypassReason || detected.bypassReason;

      let responseType = item.responseType;
      if (!responseType) {
        if (statusCode === 403) responseType = 'blocked';
        else if (statusCode >= 400) responseType = 'error';
        else if (isBypassAttempt) responseType = 'bypass_detected';
        else responseType = 'api_success';
      }

      const log = await recordLog({
        vpsName: process.env.VPS_NAME || 'KM2',
        vpsIp: process.env.VPS_IP || '72.61.172.110',
        domain,
        origin,
        rawOrigin,
        referer,
        clientIp,
        userAgent,
        method: (item.method || 'GET').toUpperCase(),
        path: item.path || '/',
        statusCode,
        responseType,
        responseSummary: item.responseSummary || `HTTP ${statusCode}`,
        isBypassAttempt,
        bypassReason,
        latencyMs: Number(item.latencyMs || 0),
        timestamp: item.timestamp ? new Date(item.timestamp) : new Date(),
      });
      saved.push(log._id);
    }

    return res.status(201).json({ ok: true, count: saved.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;

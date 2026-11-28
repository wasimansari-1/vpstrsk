import OriginRule from '../models/OriginRule.js';
import AllowedDomain from '../models/AllowedDomain.js';
import RequestLog from '../models/RequestLog.js';
import { trackerBus } from '../utils/eventBus.js';
import { detectBypass, extractHostname, normalizeOrigin } from '../utils/normalize.js';

export async function findMatchingRule({ origin, domain, clientIp }) {
  const originHost = extractHostname(origin);
  const domainHost = extractHostname(domain);
  const candidates = [origin, originHost, domainHost, clientIp].filter(Boolean);
  if (candidates.length === 0) return null;

  const rules = await OriginRule.find({ identifier: { $in: candidates } }).lean();
  if (!rules.length) return null;

  // Priority: exact origin > originHost > clientIp > domainHost
  for (const candidate of candidates) {
    const match = rules.find((r) => r.identifier === candidate);
    if (match) return match;
  }
  return rules[0];
}

export async function getAllowedHosts() {
  const envDomains = (process.env.ALLOWED_DOMAINS || '')
    .split(',')
    .map((d) => extractHostname(d))
    .filter(Boolean);

  const dbDomains = await AllowedDomain.find({ active: true }).lean();
  const all = new Set([...envDomains, ...dbDomains.map((d) => extractHostname(d.domain))]);
  return Array.from(all);
}

export async function recordLog(entry) {
  const log = await RequestLog.create(entry);
  trackerBus.emit('request', log.toObject());
  return log;
}

export function gatewayGuard(req, res, next) {
  const start = Date.now();
  const domain = extractHostname(req.headers['x-forwarded-host'] || req.headers.host || process.env.VPS_IP || '72.61.172.110');
  const rawOrigin = req.headers.origin || '';
  const referer = req.headers.referer || '';
  const origin = normalizeOrigin(rawOrigin, referer);
  const clientIp =
    (req.headers['cf-connecting-ip'] ||
      req.headers['x-real-ip'] ||
      (req.headers['x-forwarded-for'] || '').split(',')[0] ||
      req.socket?.remoteAddress ||
      'unknown')
      .toString()
      .replace('::ffff:', '')
      .trim();
  const userAgent = req.headers['user-agent'] || '';
  const path = req.originalUrl || req.url;

  (async () => {
    try {
      const [rule, allowedHosts] = await Promise.all([
        findMatchingRule({ origin, domain, clientIp }),
        getAllowedHosts(),
      ]);

      const { isBypassAttempt, bypassReason } = detectBypass({
        origin,
        domain,
        userAgent,
        allowedHosts,
      });

      // 1. Custom News Override (works even if blocked or monitored)
      if (rule?.customNewsEnabled && rule.customNewsMode === 'override') {
        const newsPayload = {
          status: rule.status === 'blocked' ? 'blocked_with_notice' : 'notice',
          title: rule.customNewsTitle || 'KM2 Notice',
          news: rule.customNewsMessage || 'Unauthorized API access detected by KM2 Guard.',
          message: rule.customNewsMessage || 'Unauthorized API access detected by KM2 Guard.',
          origin,
          domain,
          timestamp: new Date().toISOString(),
        };

        await recordLog({
          vpsName: process.env.VPS_NAME || 'KM2',
          vpsIp: process.env.VPS_IP || '72.61.172.110',
          domain,
          origin,
          rawOrigin,
          referer,
          clientIp,
          userAgent,
          method: req.method,
          path,
          statusCode: 200,
          responseType: 'custom_news',
          responseSummary: `Custom News Sent: "${(rule.customNewsMessage || '').slice(0, 140)}"`,
          isBypassAttempt,
          bypassReason,
          latencyMs: Date.now() - start,
        });

        return res.status(200).json(newsPayload);
      }

      // 2. Blocked Origin / Domain / IP
      if (rule?.status === 'blocked') {
        const blockPayload = {
          error: 'Access Blocked by KM2 VPS Guard',
          code: 'KM2_ORIGIN_BLOCKED',
          origin,
          domain,
          timestamp: new Date().toISOString(),
        };

        await recordLog({
          vpsName: process.env.VPS_NAME || 'KM2',
          vpsIp: process.env.VPS_IP || '72.61.172.110',
          domain,
          origin,
          rawOrigin,
          referer,
          clientIp,
          userAgent,
          method: req.method,
          path,
          statusCode: 403,
          responseType: 'blocked',
          responseSummary: `403 Blocked (${rule.identifier})`,
          isBypassAttempt: true,
          bypassReason: bypassReason || `Blocked rule matched: ${rule.identifier}`,
          latencyMs: Date.now() - start,
        });

        return res.status(403).json(blockPayload);
      }

      // Attach context so downstream proxy/demo handler can log actual upstream response or inject news
      req.km2Context = {
        start,
        domain,
        origin,
        rawOrigin,
        referer,
        clientIp,
        userAgent,
        path,
        rule,
        isBypassAttempt,
        bypassReason,
      };

      return next();
    } catch (err) {
      console.error('gatewayGuard error:', err);
      return next();
    }
  })();
}

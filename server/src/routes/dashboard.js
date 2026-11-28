import express from 'express';
import RequestLog from '../models/RequestLog.js';
import OriginRule from '../models/OriginRule.js';
import { trackerBus } from '../utils/eventBus.js';

const router = express.Router();

function getRangeDate(range) {
  const now = Date.now();
  switch (range) {
    case '1h':
      return new Date(now - 60 * 60 * 1000);
    case '6h':
      return new Date(now - 6 * 60 * 60 * 1000);
    case '24h':
      return new Date(now - 24 * 60 * 60 * 1000);
    case '7d':
      return new Date(now - 7 * 24 * 60 * 60 * 1000);
    case 'all':
    default:
      return null;
  }
}

router.get('/stats', async (req, res) => {
  try {
    const range = req.query.range || 'all';
    const since = getRangeDate(range);
    const match = since ? { timestamp: { $gte: since } } : {};

    const [
      summaryAgg,
      domainAgg,
      originAgg,
      rules,
      timelineAgg,
    ] = await Promise.all([
      RequestLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
            blockedRequests: { $sum: { $cond: [{ $eq: ['$responseType', 'blocked'] }, 1, 0] } },
            bypassAttempts: { $sum: { $cond: ['$isBypassAttempt', 1, 0] } },
            errorResponses: { $sum: { $cond: [{ $gte: ['$statusCode', 400] }, 1, 0] } },
            customNewsSent: { $sum: { $cond: [{ $eq: ['$responseType', 'custom_news'] }, 1, 0] } },
            avgLatencyMs: { $avg: '$latencyMs' },
            uniqueDomains: { $addToSet: '$domain' },
            uniqueOrigins: { $addToSet: '$origin' },
          },
        },
      ]),
      RequestLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$domain',
            totalRequests: { $sum: 1 },
            uniqueOrigins: { $addToSet: '$origin' },
            bypassCount: { $sum: { $cond: ['$isBypassAttempt', 1, 0] } },
            blockedCount: { $sum: { $cond: [{ $eq: ['$responseType', 'blocked'] }, 1, 0] } },
            errorCount: { $sum: { $cond: [{ $gte: ['$statusCode', 400] }, 1, 0] } },
            lastSeen: { $max: '$timestamp' },
          },
        },
        { $sort: { totalRequests: -1, _id: 1 } },
      ]),
      RequestLog.aggregate([
        { $match: match },
        {
          $addFields: {
            cleanPath: {
              $arrayElemAt: [{ $split: ['$path', '?'] }, 0],
            },
          },
        },
        {
          $group: {
            _id: { origin: '$origin', cleanPath: '$cleanPath' },
            pathCount: { $sum: 1 },
            domainsHit: { $addToSet: '$domain' },
            ips: { $addToSet: '$clientIp' },
            bypassCount: { $sum: { $cond: ['$isBypassAttempt', 1, 0] } },
            blockedCount: { $sum: { $cond: [{ $eq: ['$responseType', 'blocked'] }, 1, 0] } },
            errorCount: { $sum: { $cond: [{ $gte: ['$statusCode', 400] }, 1, 0] } },
            customNewsCount: { $sum: { $cond: [{ $eq: ['$responseType', 'custom_news'] }, 1, 0] } },
            lastSeen: { $max: '$timestamp' },
            firstSeen: { $min: '$timestamp' },
            lastStatusCode: { $last: '$statusCode' },
            lastResponseSummary: { $last: '$responseSummary' },
          },
        },
        { $sort: { pathCount: -1 } },
        {
          $group: {
            _id: '$_id.origin',
            totalRequests: { $sum: '$pathCount' },
            endpoints: {
              $push: {
                path: '$_id.cleanPath',
                count: '$pathCount',
              },
            },
            domainsHitSets: { $push: '$domainsHit' },
            ipsSets: { $push: '$ips' },
            bypassCount: { $sum: '$bypassCount' },
            blockedCount: { $sum: '$blockedCount' },
            errorCount: { $sum: '$errorCount' },
            customNewsCount: { $sum: '$customNewsCount' },
            lastSeen: { $max: '$lastSeen' },
            firstSeen: { $min: '$firstSeen' },
            lastStatusCode: { $first: '$lastStatusCode' },
            lastResponseSummary: { $first: '$lastResponseSummary' },
          },
        },
        { $sort: { totalRequests: -1, _id: 1 } },
      ]),
      OriginRule.find().lean(),
      RequestLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d %H:00', date: '$timestamp' },
            },
            total: { $sum: 1 },
            bypass: { $sum: { $cond: ['$isBypassAttempt', 1, 0] } },
            blocked: { $sum: { $cond: [{ $eq: ['$responseType', 'blocked'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 48 },
      ]),
    ]);

    const ruleMap = new Map(rules.map((r) => [r.identifier, r]));
    const summaryRaw = summaryAgg[0] || {
      totalRequests: 0,
      blockedRequests: 0,
      bypassAttempts: 0,
      errorResponses: 0,
      customNewsSent: 0,
      avgLatencyMs: 0,
      uniqueDomains: [],
      uniqueOrigins: [],
    };

    const origins = originAgg.map((o) => {
      const rule = ruleMap.get(o._id) || null;
      const domainsHit = Array.from(new Set((o.domainsHitSets || []).flat()));
      const ips = Array.from(new Set((o.ipsSets || []).flat()));
      const endpoints = (o.endpoints || []).slice(0, 8);
      return {
        origin: o._id,
        totalRequests: o.totalRequests,
        domainsHit,
        ips,
        pathsCount: (o.endpoints || []).length,
        endpoints,
        bypassCount: o.bypassCount,
        blockedCount: o.blockedCount,
        errorCount: o.errorCount,
        customNewsCount: o.customNewsCount,
        firstSeen: o.firstSeen,
        lastSeen: o.lastSeen,
        lastStatusCode: o.lastStatusCode,
        lastResponseSummary: o.lastResponseSummary,
        rule: rule
          ? {
              status: rule.status,
              customNewsEnabled: rule.customNewsEnabled,
              customNewsTitle: rule.customNewsTitle,
              customNewsMessage: rule.customNewsMessage,
              customNewsMode: rule.customNewsMode,
            }
          : {
              status: 'monitored',
              customNewsEnabled: false,
              customNewsTitle: 'KM2 Notice',
              customNewsMessage: '',
              customNewsMode: 'override',
            },
      };
    });

    const domains = domainAgg.map((d) => ({
      domain: d._id,
      totalRequests: d.totalRequests,
      uniqueOriginsCount: d.uniqueOrigins.length,
      origins: d.uniqueOrigins,
      bypassCount: d.bypassCount,
      blockedCount: d.blockedCount,
      errorCount: d.errorCount,
      lastSeen: d.lastSeen,
    }));

    return res.json({
      vps: {
        name: process.env.VPS_NAME || 'KM2',
        ip: process.env.VPS_IP || '72.61.172.110',
      },
      summary: {
        totalRequests: summaryRaw.totalRequests,
        blockedRequests: summaryRaw.blockedRequests,
        bypassAttempts: summaryRaw.bypassAttempts,
        errorResponses: summaryRaw.errorResponses,
        customNewsSent: summaryRaw.customNewsSent,
        avgLatencyMs: Math.round(summaryRaw.avgLatencyMs || 0),
        uniqueDomainsCount: summaryRaw.uniqueDomains.length,
        uniqueOriginsCount: summaryRaw.uniqueOrigins.length,
        activeCustomNewsRules: rules.filter((r) => r.customNewsEnabled).length,
        activeBlockedRules: rules.filter((r) => r.status === 'blocked').length,
      },
      domains,
      origins,
      timeline: timelineAgg.map((t) => ({
        bucket: t._id,
        total: t.total,
        bypass: t.bypass,
        blocked: t.blocked,
      })),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/logs', async (req, res) => {
  try {
    const {
      origin,
      domain,
      responseType,
      bypassOnly,
      search,
      limit = 50,
      page = 1,
    } = req.query;

    const filter = {};
    if (origin) filter.origin = origin;
    if (domain) filter.domain = domain;
    if (responseType) filter.responseType = responseType;
    if (bypassOnly === 'true') filter.isBypassAttempt = true;
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { origin: regex },
        { domain: regex },
        { path: regex },
        { clientIp: regex },
        { responseSummary: regex },
        { bypassReason: regex },
      ];
    }

    const parsedLimit = Math.min(Number(limit) || 50, 200);
    const parsedPage = Math.max(Number(page) || 1, 1);

    const [logs, total] = await Promise.all([
      RequestLog.find(filter)
        .sort({ timestamp: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit)
        .lean(),
      RequestLog.countDocuments(filter),
    ]);

    return res.json({
      logs,
      total,
      page: parsedPage,
      pages: Math.ceil(total / parsedLimit),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Server-Sent Events for live request stream
router.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const onRequest = (log) => {
    res.write(`event: request\ndata: ${JSON.stringify(log)}\n\n`);
  };
  const onRuleUpdate = (rule) => {
    res.write(`event: rule\ndata: ${JSON.stringify(rule)}\n\n`);
  };

  trackerBus.on('request', onRequest);
  trackerBus.on('rule', onRuleUpdate);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    trackerBus.off('request', onRequest);
    trackerBus.off('rule', onRuleUpdate);
  });
});

export default router;

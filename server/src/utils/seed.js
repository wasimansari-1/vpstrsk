import dotenv from 'dotenv';
import mongoose from 'mongoose';
import RequestLog from '../models/RequestLog.js';
import OriginRule from '../models/OriginRule.js';
import AllowedDomain from '../models/AllowedDomain.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/km2_vps_tracker';

async function seed() {
  await mongoose.connect(MONGO_URI);

  await AllowedDomain.deleteMany({});
  await OriginRule.deleteMany({});
  await RequestLog.deleteMany({});

  await AllowedDomain.insertMany([
    { domain: 'api.km2-official.com', label: 'Primary Production API', active: true },
    { domain: 'app.km2-official.com', label: 'Official Frontend', active: true },
  ]);

  await OriginRule.insertMany([
    {
      identifier: 'https://app.km2-official.com',
      type: 'origin',
      status: 'allowed',
      customNewsEnabled: false,
      notes: 'Official web client',
    },
    {
      identifier: 'https://clone-domain-a.xyz',
      type: 'origin',
      status: 'monitored',
      customNewsEnabled: true,
      customNewsTitle: 'KM2 Security Notice',
      customNewsMessage: 'This site is using unauthorized KM2 APIs. Official portal: app.km2-official.com',
      customNewsMode: 'override',
      notes: 'Bypassing /api/v1/odds across multiple domains',
    },
    {
      identifier: 'https://scraper-hub.net',
      type: 'origin',
      status: 'blocked',
      customNewsEnabled: false,
      blockedAt: new Date(Date.now() - 3600 * 1000),
      notes: 'Blocked for automated API scraping',
    },
  ]);

  const now = Date.now();
  const sampleLogs = [
    {
      domain: 'api.km2-official.com',
      origin: 'https://app.km2-official.com',
      clientIp: '103.42.19.88',
      userAgent: 'Mozilla/5.0 Chrome/126.0',
      method: 'GET',
      path: '/api/v1/live-odds',
      statusCode: 200,
      responseType: 'api_success',
      responseSummary: '{"status":"ok","markets":24}',
      isBypassAttempt: false,
      latencyMs: 14,
      timestamp: new Date(now - 1000 * 60 * 50),
    },
    {
      domain: 'api.km2-official.com',
      origin: 'https://clone-domain-a.xyz',
      clientIp: '185.220.101.4',
      userAgent: 'Mozilla/5.0 Chrome/125.0',
      method: 'GET',
      path: '/api/v1/live-odds',
      statusCode: 200,
      responseType: 'custom_news',
      responseSummary: 'Custom News Sent: "This site is using unauthorized KM2 APIs..."',
      isBypassAttempt: true,
      bypassReason: 'Unauthorized Origin (clone-domain-a.xyz) calling API on api.km2-official.com',
      latencyMs: 6,
      timestamp: new Date(now - 1000 * 60 * 35),
    },
    {
      domain: '72.61.172.110',
      origin: 'https://clone-domain-b.com',
      clientIp: '45.134.26.77',
      userAgent: 'Mozilla/5.0 Safari/537.36',
      method: 'POST',
      path: '/api/v1/stream-token',
      statusCode: 200,
      responseType: 'bypass_detected',
      responseSummary: '{"token":"eyJhbGci..."}',
      isBypassAttempt: true,
      bypassReason: 'Unauthorized Origin (clone-domain-b.com) calling API on 72.61.172.110',
      latencyMs: 19,
      timestamp: new Date(now - 1000 * 60 * 20),
    },
    {
      domain: 'api.km2-official.com',
      origin: 'https://scraper-hub.net',
      clientIp: '91.108.4.12',
      userAgent: 'Mozilla/5.0 Firefox/127.0',
      method: 'GET',
      path: '/api/v1/tables',
      statusCode: 403,
      responseType: 'blocked',
      responseSummary: '403 Blocked (https://scraper-hub.net)',
      isBypassAttempt: true,
      bypassReason: 'Blocked rule matched: https://scraper-hub.net',
      latencyMs: 3,
      timestamp: new Date(now - 1000 * 60 * 10),
    },
    {
      domain: '72.61.172.110',
      origin: 'direct-no-origin',
      clientIp: '194.26.135.90',
      userAgent: 'python-requests/2.31.0',
      method: 'GET',
      path: '/api/v1/markets',
      statusCode: 500,
      responseType: 'error',
      responseSummary: '{"error":"Missing required auth signature"}',
      isBypassAttempt: true,
      bypassReason: 'Direct API bypass via automated client (python-requests) without Origin',
      latencyMs: 9,
      timestamp: new Date(now - 1000 * 60 * 3),
    },
  ];

  await RequestLog.insertMany(sampleLogs);
  console.log('KM2 seed data inserted successfully.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

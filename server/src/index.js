import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import { createProxyMiddleware } from 'http-proxy-middleware';

import dashboardRoutes from './routes/dashboard.js';
import rulesRoutes from './routes/rules.js';
import ingestRoutes from './routes/ingest.js';
import { gatewayGuard, recordLog } from './middleware/gatewayGuard.js';
import { startNginxTailer } from './utils/nginxTailer.js';
import { startDbRetention } from './utils/dbRetention.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5050;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/km2_vps_tracker';

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    vpsName: process.env.VPS_NAME || 'KM2',
    vpsIp: process.env.VPS_IP || '72.61.172.110',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptimeSec: Math.round(process.uptime()),
  });
});

// Dashboard, Rules & Ingest APIs
app.use('/api', dashboardRoutes);
app.use('/api', rulesRoutes);
app.use('/api', ingestRoutes);

// Built-in Gateway Test Endpoint (simulates an API behind KM2 Guard)
app.all('/gateway/test/*', gatewayGuard, async (req, res) => {
  const ctx = req.km2Context;
  const basePayload = {
    ok: true,
    endpoint: req.path,
    data: { server: 'KM2', ip: process.env.VPS_IP || '72.61.172.110', sample: [101, 202, 303] },
    timestamp: new Date().toISOString(),
  };

  let finalPayload = basePayload;
  let responseType = ctx.isBypassAttempt ? 'bypass_detected' : 'api_success';
  let responseSummary = JSON.stringify(basePayload).slice(0, 160);

  if (ctx.rule?.customNewsEnabled && ctx.rule.customNewsMode === 'inject') {
    finalPayload = {
      ...basePayload,
      news: {
        title: ctx.rule.customNewsTitle || 'KM2 Notice',
        message: ctx.rule.customNewsMessage,
      },
    };
    responseType = 'custom_news';
    responseSummary = `API + Injected News: "${ctx.rule.customNewsMessage.slice(0, 120)}"`;
  }

  await recordLog({
    vpsName: process.env.VPS_NAME || 'KM2',
    vpsIp: process.env.VPS_IP || '72.61.172.110',
    domain: ctx.domain,
    origin: ctx.origin,
    rawOrigin: ctx.rawOrigin,
    referer: ctx.referer,
    clientIp: ctx.clientIp,
    userAgent: ctx.userAgent,
    method: req.method,
    path: ctx.path,
    statusCode: 200,
    responseType,
    responseSummary,
    isBypassAttempt: ctx.isBypassAttempt,
    bypassReason: ctx.bypassReason,
    latencyMs: Date.now() - ctx.start,
  });

  res.status(200).json(finalPayload);
});

// Reverse Proxy Gateway for Upstream VPS APIs (when UPSTREAM_API_URL is set)
const upstreamUrl = process.env.UPSTREAM_API_URL;
if (upstreamUrl) {
  app.use(
    '/gateway/proxy',
    gatewayGuard,
    createProxyMiddleware({
      target: upstreamUrl,
      changeOrigin: true,
      pathRewrite: { '^/gateway/proxy': '' },
      selfHandleResponse: true,
      on: {
        proxyRes: (proxyRes, req, res) => {
          const chunks = [];
          proxyRes.on('data', (chunk) => chunks.push(chunk));
          proxyRes.on('end', async () => {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const ctx = req.km2Context;
            const statusCode = proxyRes.statusCode || 200;
            let bodyToSend = rawBody;
            let responseType = statusCode >= 400 ? 'error' : ctx.isBypassAttempt ? 'bypass_detected' : 'api_success';
            let responseSummary = rawBody.slice(0, 160) || `HTTP ${statusCode}`;

            if (ctx?.rule?.customNewsEnabled && ctx.rule.customNewsMode === 'inject') {
              try {
                const parsed = JSON.parse(rawBody);
                parsed.news = {
                  title: ctx.rule.customNewsTitle || 'KM2 Notice',
                  message: ctx.rule.customNewsMessage,
                };
                bodyToSend = JSON.stringify(parsed);
                responseType = 'custom_news';
                responseSummary = `Proxied API + Injected News: "${ctx.rule.customNewsMessage.slice(0, 100)}"`;
              } catch {
                // Non-JSON upstream response; keep rawBody
              }
            }

            if (ctx) {
              await recordLog({
                vpsName: process.env.VPS_NAME || 'KM2',
                vpsIp: process.env.VPS_IP || '72.61.172.110',
                domain: ctx.domain,
                origin: ctx.origin,
                rawOrigin: ctx.rawOrigin,
                referer: ctx.referer,
                clientIp: ctx.clientIp,
                userAgent: ctx.userAgent,
                method: req.method,
                path: ctx.path,
                statusCode,
                responseType,
                responseSummary,
                isBypassAttempt: ctx.isBypassAttempt,
                bypassReason: ctx.bypassReason,
                latencyMs: Date.now() - ctx.start,
              });
            }

            Object.entries(proxyRes.headers).forEach(([k, v]) => {
              if (k.toLowerCase() !== 'content-length' && v !== undefined) {
                res.setHeader(k, v);
              }
            });
            res.status(statusCode).send(bodyToSend);
          });
        },
        error: async (err, req, res) => {
          const ctx = req.km2Context;
          if (ctx) {
            await recordLog({
              vpsName: process.env.VPS_NAME || 'KM2',
              vpsIp: process.env.VPS_IP || '72.61.172.110',
              domain: ctx.domain,
              origin: ctx.origin,
              rawOrigin: ctx.rawOrigin,
              referer: ctx.referer,
              clientIp: ctx.clientIp,
              userAgent: ctx.userAgent,
              method: req.method,
              path: ctx.path,
              statusCode: 502,
              responseType: 'error',
              responseSummary: `Upstream Error: ${err.message}`,
              isBypassAttempt: ctx.isBypassAttempt,
              bypassReason: ctx.bypassReason,
              latencyMs: Date.now() - ctx.start,
            });
          }
          res.status(502).json({ error: 'Upstream unavailable', detail: err.message });
        },
      },
    })
  );
}

// Serve built React client in production
const clientDistPath = path.resolve(__dirname, '../../client/dist');
app.use(express.static(clientDistPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/gateway')) return next();
  res.sendFile(path.join(clientDistPath, 'index.html'), (err) => {
    if (err) next();
  });
});

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log(`MongoDB connected: ${MONGO_URI}`);
    startNginxTailer();
    startDbRetention();
    app.listen(PORT, () => {
      console.log(`KM2 VPS Tracker running on http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });

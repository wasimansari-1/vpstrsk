import fs from 'fs';
import { recordLog, getAllowedHosts } from '../middleware/gatewayGuard.js';
import { detectBypass, extractHostname, normalizeOrigin } from './normalize.js';

// Matches standard Nginx combined log format:
// 187.127.98.247 - - [28/Nov/2026:00:48:10 +0000] "GET /api/... HTTP/1.1" 200 167 "-" "axios/1.16.1"
const COMBINED_REGEX =
  /^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) ([^"]+) \S+" (\d{3}) (\d+|-) "([^"]*)" "([^"]*)"/;

function parseNginxDate(str) {
  // 28/Nov/2026:00:48:10 +0000
  const m = str.match(/^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}:\d{2}:\d{2}) ([+-]\d{4})$/);
  if (!m) return new Date();
  return new Date(`${m[1]} ${m[2]} ${m[3]} ${m[4]} GMT${m[5]}`);
}

function inferDomainFromPath(path) {
  if (path.startsWith('/api/casino') || path.includes('cstv')) return 'cstv.chimneysolutions.info';
  if (path.startsWith('/api/sports') || path.includes('stream')) return 'stream.chimneysolutions.info';
  return process.env.VPS_IP || '72.61.172.110';
}

async function processLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  let entry = null;

  if (trimmed.startsWith('{')) {
    try {
      const j = JSON.parse(trimmed);
      entry = {
        domain: extractHostname(j.domain || j.host || process.env.VPS_IP || '72.61.172.110'),
        rawOrigin: j.origin === '-' ? '' : j.origin || '',
        referer: j.referer === '-' ? '' : j.referer || '',
        clientIp: (j.ip || 'unknown').replace('::ffff:', ''),
        method: (j.method || 'GET').toUpperCase(),
        path: j.path || '/',
        statusCode: Number(j.status || 200),
        userAgent: j.ua === '-' ? '' : j.ua || '',
        latencyMs: Math.round(Number(j.rt || 0) * 1000),
        timestamp: j.time ? new Date(j.time) : new Date(),
      };
    } catch {
      return;
    }
  } else {
    const m = trimmed.match(COMBINED_REGEX);
    if (!m) return;
    const [, ip, dateStr, method, path, statusStr, bytes, referer, ua] = m;
    entry = {
      domain: inferDomainFromPath(path),
      rawOrigin: '',
      referer: referer === '-' ? '' : referer,
      clientIp: ip,
      method: method.toUpperCase(),
      path,
      statusCode: Number(statusStr),
      userAgent: ua === '-' ? '' : ua,
      latencyMs: 0,
      bytes: bytes === '-' ? 0 : Number(bytes),
      timestamp: parseNginxDate(dateStr),
    };
  }

  // Skip tracker's own dashboard polling if routed through Nginx
  if (entry.path.startsWith('/api/stats') || entry.path.startsWith('/api/logs') || entry.path.startsWith('/api/stream')) {
    return;
  }

  const origin = normalizeOrigin(entry.rawOrigin, entry.referer);
  const allowedHosts = await getAllowedHosts();
  const { isBypassAttempt, bypassReason } = detectBypass({
    origin,
    domain: entry.domain,
    userAgent: entry.userAgent,
    allowedHosts,
  });

  let responseType = 'api_success';
  if (entry.statusCode === 403) responseType = 'blocked';
  else if (entry.statusCode >= 400) responseType = 'error';
  else if (isBypassAttempt) responseType = 'bypass_detected';

  await recordLog({
    vpsName: process.env.VPS_NAME || 'KM2',
    vpsIp: process.env.VPS_IP || '72.61.172.110',
    domain: entry.domain,
    origin,
    rawOrigin: entry.rawOrigin,
    referer: entry.referer,
    clientIp: entry.clientIp,
    userAgent: entry.userAgent,
    method: entry.method,
    path: entry.path,
    statusCode: entry.statusCode,
    responseType,
    responseSummary: `Nginx HTTP ${entry.statusCode} (${entry.method} ${entry.path.slice(0, 80)})`,
    isBypassAttempt,
    bypassReason,
    latencyMs: entry.latencyMs,
    timestamp: entry.timestamp,
  });
}

export function startNginxTailer() {
  const candidates = [
    process.env.NGINX_LOG_PATH,
    '/var/log/nginx/km2-telemetry.log',
    '/var/log/nginx/access.log',
  ].filter(Boolean);

  const logPath = candidates.find((p) => {
    try {
      fs.accessSync(p, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  });

  if (!logPath) {
    console.log('Nginx tailer: no readable Nginx log file found (running in gateway/ingest mode only).');
    return;
  }

  console.log(`Nginx tailer active on: ${logPath}`);

  let fileOffset = 0;
  let currentInode = 0;

  try {
    const stat = fs.statSync(logPath);
    currentInode = stat.ino;
    // On startup, read up to last 32KB so recent live traffic appears immediately without flooding
    fileOffset = Math.max(0, stat.size - 32768);
  } catch {
    return;
  }

  let remainder = '';
  let reading = false;

  const readNewBytes = async () => {
    if (reading) return;
    reading = true;
    try {
      const stat = fs.statSync(logPath);
      if (stat.ino !== currentInode || stat.size < fileOffset) {
        currentInode = stat.ino;
        fileOffset = 0;
        remainder = '';
      }
      if (stat.size === fileOffset) return;

      const chunkSize = stat.size - fileOffset;
      const fd = fs.openSync(logPath, 'r');
      const buffer = Buffer.alloc(chunkSize);
      fs.readSync(fd, buffer, 0, chunkSize, fileOffset);
      fs.closeSync(fd);
      fileOffset = stat.size;

      const text = remainder + buffer.toString('utf8');
      const lines = text.split('\n');
      remainder = lines.pop() || '';

      for (const line of lines) {
        await processLine(line);
      }
    } catch (err) {
      console.error('Nginx tailer read error:', err.message);
    } finally {
      reading = false;
    }
  };

  readNewBytes();
  setInterval(readNewBytes, 1500);
}

#!/usr/bin/env bash
set -euo pipefail

# KM2 VPS (72.61.172.110) Deployment Script
# Run as root or sudo user on Ubuntu/Debian VPS

APP_DIR="/opt/km2-vps-tracker"

echo "==> Installing dependencies for KM2 VPS Tracker..."
cd "$APP_DIR/server"
npm install --production

if [ ! -f "$APP_DIR/server/.env" ]; then
  cp "$APP_DIR/server/.env.example" "$APP_DIR/server/.env"
  echo "==> Created server/.env from .env.example (please review secrets)"
fi

cd "$APP_DIR/client"
npm install
npm run build

echo "==> Starting KM2 VPS Tracker with PM2..."
cd "$APP_DIR/server"
pm2 delete km2-tracker || true
pm2 start src/index.js --name km2-tracker
pm2 save

echo "==> KM2 VPS Tracker is live on http://72.61.172.110:5050"

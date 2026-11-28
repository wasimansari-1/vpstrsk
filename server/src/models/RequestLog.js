import mongoose from 'mongoose';

const requestLogSchema = new mongoose.Schema(
  {
    vpsName: { type: String, default: 'KM2', index: true },
    vpsIp: { type: String, default: '72.61.172.110', index: true },
    domain: { type: String, required: true, index: true },
    origin: { type: String, required: true, index: true },
    rawOrigin: { type: String, default: '' },
    referer: { type: String, default: '' },
    clientIp: { type: String, default: 'unknown', index: true },
    userAgent: { type: String, default: '' },
    method: { type: String, default: 'GET' },
    path: { type: String, required: true, index: true },
    statusCode: { type: Number, required: true, index: true },
    responseType: {
      type: String,
      enum: ['api_success', 'error', 'blocked', 'custom_news', 'bypass_detected'],
      default: 'api_success',
      index: true,
    },
    responseSummary: { type: String, default: '' },
    isBypassAttempt: { type: Boolean, default: false, index: true },
    bypassReason: { type: String, default: '' },
    latencyMs: { type: Number, default: 0 },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  {
    versionKey: false,
  }
);

requestLogSchema.index({ origin: 1, timestamp: -1 });
requestLogSchema.index({ domain: 1, timestamp: -1 });
requestLogSchema.index({ isBypassAttempt: 1, timestamp: -1 });

export default mongoose.model('RequestLog', requestLogSchema);

import mongoose from 'mongoose';

const originRuleSchema = new mongoose.Schema(
  {
    identifier: { type: String, required: true, unique: true, trim: true, index: true },
    type: {
      type: String,
      enum: ['origin', 'domain', 'ip'],
      default: 'origin',
    },
    status: {
      type: String,
      enum: ['allowed', 'monitored', 'blocked'],
      default: 'monitored',
      index: true,
    },
    customNewsEnabled: { type: Boolean, default: false, index: true },
    customNewsTitle: { type: String, default: 'KM2 Notice' },
    customNewsMessage: { type: String, default: '' },
    customNewsMode: {
      type: String,
      enum: ['override', 'inject'],
      default: 'override',
    },
    notes: { type: String, default: '' },
    blockedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export default mongoose.model('OriginRule', originRuleSchema);

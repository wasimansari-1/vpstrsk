import mongoose from 'mongoose';

const allowedDomainSchema = new mongoose.Schema(
  {
    domain: { type: String, required: true, unique: true, lowercase: true, trim: true },
    label: { type: String, default: '' },
    active: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export default mongoose.model('AllowedDomain', allowedDomainSchema);

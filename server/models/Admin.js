import mongoose from 'mongoose';

const recoveryCodeSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true },
    used: { type: Boolean, default: false },
    usedAt: { type: Date, default: null }
  },
  { _id: false }
);

const adminSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: 'primary_admin',
      unique: true
    },
    label: {
      type: String,
      default: 'Vaibhav Verma'
    },
    totpSecretEncrypted: {
      type: String,
      required: true
    },
    lastUsedStep: {
      type: Number,
      default: -1
    },
    lastUsedCodeHash: {
      type: String,
      default: null
    },
    recoveryCodes: {
      type: [recoveryCodeSchema],
      default: []
    },
    failedAttempts: {
      type: Number,
      default: 0
    },
    lockUntil: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

export const Admin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);

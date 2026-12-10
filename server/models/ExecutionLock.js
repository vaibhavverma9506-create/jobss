import mongoose from 'mongoose';

const executionLockSchema = new mongoose.Schema(
  {
    lockName: { type: String, required: true, unique: true },
    lockedBy: { type: String, required: true },
    lockedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

export const ExecutionLock =
  mongoose.models.ExecutionLock || mongoose.model('ExecutionLock', executionLockSchema);

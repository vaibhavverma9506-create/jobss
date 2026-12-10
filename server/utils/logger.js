import { ActivityLog, APIUsage } from '../models/index.js';
import { getDateKey } from './timezone.js';

export async function logActivity({ level = 'info', category = 'system', action, message, metadata = {} }) {
  try {
    await ActivityLog.create({ level, category, action, message, metadata });
  } catch (err) {
    console.error('[ActivityLog error]', err.message);
  }
}

export async function recordApiUsage({
  provider,
  success = true,
  quotaExceeded = false,
  tokensInput = 0,
  tokensOutput = 0,
  errorMessage = ''
}) {
  try {
    const dateKey = getDateKey();
    const inc = {
      requestCount: 1,
      successCount: success ? 1 : 0,
      errorCount: success ? 0 : 1,
      quotaExceededCount: quotaExceeded ? 1 : 0,
      tokensInput: Number(tokensInput) || 0,
      tokensOutput: Number(tokensOutput) || 0
    };
    const update = {
      $inc: inc,
      $set: {
        lastCalledAt: new Date(),
        ...(errorMessage ? { lastError: String(errorMessage).slice(0, 500) } : {})
      }
    };
    await APIUsage.findOneAndUpdate({ provider, dateKey }, update, {
      upsert: true,
      new: true
    });
  } catch (err) {
    console.error('[APIUsage error]', err.message);
  }
}

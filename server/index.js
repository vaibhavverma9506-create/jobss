import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env, validateCriticalEnv } from './config/env.js';
import { ensureBootstrapData } from './services/seedService.js';

async function start() {
  const warnings = validateCriticalEnv();
  if (warnings.length > 0) {
    console.warn('[Config Warnings]', warnings.join('; '));
  }

  if (env.mongoUri) {
    await connectDB();
    await ensureBootstrapData();
    console.log('[MongoDB] Connected and bootstrapped');
  } else {
    console.warn('[MongoDB] MONGO_URI not set. API routes needing DB will fail until configured.');
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[Server] CareerPilot AI backend listening on http://localhost:${env.port}`);
    console.log(`[Safety] REQUIRE_APPROVAL=${env.requireApproval} AUTO_SEND=${env.autoSend}`);
  });
}

start().catch((err) => {
  console.error('[Startup Failed]', err);
  process.exit(1);
});

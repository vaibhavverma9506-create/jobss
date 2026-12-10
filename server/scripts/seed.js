import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { ensureBootstrapData } from '../services/seedService.js';

async function runSeed() {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI must be set to run seed script.');
  }
  await connectDB();
  const { user, profile, settings } = await ensureBootstrapData();
  console.log('Seed complete:', {
    userEmail: user ? user.email : 'Not created (set ADMIN_PASSWORD to seed initial admin)',
    profileName: profile.name,
    settingsMinMatchScore: settings.minMatchScore
  });
  process.exit(0);
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

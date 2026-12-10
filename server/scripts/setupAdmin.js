import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { Admin } from '../models/Admin.js';
import {
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSetup
} from '../services/totpService.js';

async function runSetup() {
  const args = process.argv.slice(2);
  const forceReset = args.includes('--reset');

  if (!env.mongoUri) {
    console.error('Error: MONGO_URI is not set in server/.env');
    process.exit(1);
  }
  if (!env.jwtSecret || env.jwtSecret.length < 16) {
    console.error('Error: JWT_SECRET (min 16 chars) is required in server/.env');
    process.exit(1);
  }

  await mongoose.connect(env.mongoUri);

  const existing = await Admin.findOne({ singletonKey: 'primary_admin' }).lean();
  if (existing && !forceReset) {
    console.log('\nSingle Admin account is already configured.');
    console.log('To rotate the TOTP secret and recovery codes, run:');
    console.log('  npm run setup-admin -- --reset\n');
    await mongoose.disconnect();
    process.exit(0);
  }

  const { secret, otpauthUrl } = generateTotpSetup(env.totpLabel, env.totpIssuer);
  const { plainCodes, hashedRecords } = generateRecoveryCodes(8);
  const totpSecretEncrypted = encryptSecret(secret);

  await Admin.findOneAndUpdate(
    { singletonKey: 'primary_admin' },
    {
      $set: {
        singletonKey: 'primary_admin',
        label: env.totpLabel,
        totpSecretEncrypted,
        lastUsedStep: -1,
        lastUsedCodeHash: null,
        recoveryCodes: hashedRecords,
        failedAttempts: 0,
        lockUntil: null
      }
    },
    { upsert: true, new: true }
  );

  const terminalQr = await QRCode.toString(otpauthUrl, {
    type: 'terminal',
    small: true
  });

  console.log('\n==============================================================');
  console.log(` ${env.totpIssuer} - Single Admin Google Authenticator Setup`);
  console.log('==============================================================\n');
  console.log('Scan this QR code with Google Authenticator:\n');
  console.log(terminalQr);
  console.log('Manual entry key (keep private, never share):');
  console.log(`  ${secret}\n`);
  console.log('Offline One-Time Recovery Codes (save securely offline; shown ONCE):');
  plainCodes.forEach((code, idx) => {
    console.log(`  ${idx + 1}. ${code}`);
  });
  console.log('\nSetup complete. Only this single administrator account can log in.\n');

  await mongoose.disconnect();
  process.exit(0);
}

runSetup().catch(async (err) => {
  console.error('Setup failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

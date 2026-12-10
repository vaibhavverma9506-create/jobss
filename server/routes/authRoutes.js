import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Admin, User } from '../models/index.js';
import { AUTH_COOKIE_NAME, requireAuth, signAuthToken } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import {
  decryptSecret,
  verifyRecoveryCode,
  verifyTotpToken
} from '../services/totpService.js';
import { logActivity } from '../utils/logger.js';

const router = express.Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const TotpLoginSchema = z.object({
  code: z.string().trim().min(6).max(24)
});

function isCrossOriginProd() {
  if (!env.isProd) return false;
  try {
    return new URL(env.frontendUrl).origin !== new URL(env.backendUrl).origin;
  } catch {
    return false;
  }
}

function getCookieOptions() {
  const crossOrigin = isCrossOriginProd();
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: crossOrigin ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  };
}

router.get('/status', async (_req, res, next) => {
  try {
    const admin = await Admin.findOne({ singletonKey: 'primary_admin' }).lean();
    return res.json({
      configured: Boolean(admin),
      label: admin?.label || env.totpLabel,
      issuer: env.totpIssuer,
      lockedUntil:
        admin?.lockUntil && new Date(admin.lockUntil) > new Date() ? admin.lockUntil : null
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const { code } = TotpLoginSchema.parse(req.body);

    const admin = await Admin.findOne({ singletonKey: 'primary_admin' });
    if (!admin) {
      return res.status(503).json({
        error: 'Admin authenticator is not configured yet. Run "npm run setup-admin" first.'
      });
    }

    if (admin.lockUntil && new Date(admin.lockUntil) > new Date()) {
      const waitMins = Math.ceil((new Date(admin.lockUntil).getTime() - Date.now()) / 60000);
      return res.status(429).json({
        error: `Too many failed attempts. Try again in ${waitMins} minute(s).`
      });
    }

    const secret = decryptSecret(admin.totpSecretEncrypted);
    const cleaned = code.replace(/\s+/g, '');
    let authenticated = false;
    let usedRecoveryCode = false;

    if (/^\d{6}$/.test(cleaned)) {
      const totpRes = verifyTotpToken(secret, cleaned, {
        window: 1,
        lastUsedStep: admin.lastUsedStep,
        lastUsedCodeHash: admin.lastUsedCodeHash
      });
      if (totpRes.valid) {
        authenticated = true;
        admin.lastUsedStep = totpRes.step;
        admin.lastUsedCodeHash = totpRes.codeHash;
      }
    } else {
      const recRes = await verifyRecoveryCode(cleaned, admin.recoveryCodes);
      if (recRes.valid) {
        authenticated = true;
        usedRecoveryCode = true;
        admin.recoveryCodes[recRes.index].used = true;
        admin.recoveryCodes[recRes.index].usedAt = new Date();
      }
    }

    if (!authenticated) {
      admin.failedAttempts = (admin.failedAttempts || 0) + 1;
      if (admin.failedAttempts >= MAX_FAILED_ATTEMPTS) {
        admin.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
      }
      await admin.save();

      await logActivity({
        level: 'warn',
        category: 'auth',
        action: 'totp_login_failed',
        message: `Failed authenticator login attempt (${admin.failedAttempts}/${MAX_FAILED_ATTEMPTS})`
      });

      return res.status(401).json({ error: 'Invalid or expired authenticator / recovery code' });
    }

    admin.failedAttempts = 0;
    admin.lockUntil = null;
    await admin.save();

    let user = await User.findOne({});
    if (!user) {
      user = await User.create({
        email: env.adminEmail,
        passwordHash: '',
        name: admin.label || 'Vaibhav Verma',
        role: 'admin'
      });
    }
    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

    const remainingRecoveryCodes = (admin.recoveryCodes || []).filter((r) => !r.used).length;

    await logActivity({
      level: 'info',
      category: 'auth',
      action: 'totp_login_success',
      message: usedRecoveryCode
        ? `Admin signed in with offline recovery code (${remainingRecoveryCodes} remaining)`
        : 'Admin signed in with Google Authenticator'
    });

    return res.json({
      token,
      usedRecoveryCode,
      remainingRecoveryCodes,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role,
        gmailConnected: user.gmailConnected,
        gmailEmail: user.gmailEmail
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  const { maxAge: _maxAge, ...clearOpts } = getCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOpts);
  return res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user._id,
      email: req.user.email,
      name: req.user.name,
      role: req.user.role,
      gmailConnected: req.user.gmailConnected,
      gmailEmail: req.user.gmailEmail,
      lastLoginAt: req.user.lastLoginAt
    }
  });
});

export default router;

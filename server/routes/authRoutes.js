import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { AUTH_COOKIE_NAME, requireAuth, signAuthToken } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { logActivity } from '../utils/logger.js';

const router = express.Router();

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8).max(128)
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

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = LoginSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      await logActivity({
        level: 'warn',
        category: 'auth',
        action: 'login_failed',
        message: `Failed login attempt for ${normalizedEmail}`
      });
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      await logActivity({
        level: 'warn',
        category: 'auth',
        action: 'login_failed',
        message: `Invalid password attempt for ${normalizedEmail}`
      });
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

    await logActivity({
      level: 'info',
      category: 'auth',
      action: 'login_success',
      message: `Admin logged in (${user.email})`
    });

    return res.json({
      token,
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

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = ChangePasswordSchema.parse(req.body);
    const user = await User.findById(req.user._id);
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    await logActivity({
      level: 'info',
      category: 'auth',
      action: 'password_changed',
      message: 'Admin password updated'
    });
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;

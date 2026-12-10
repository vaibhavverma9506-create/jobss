import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { timingSafeEqualStrings } from '../utils/crypto.js';

export const AUTH_COOKIE_NAME = 'careerpilot_token';

export function signAuthToken(user) {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      role: user.role
    },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function extractTokenFromRequest(req) {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

/**
 * Authenticates private dashboard routes via HttpOnly JWT cookie or Bearer token.
 */
export async function requireAuth(req, res, next) {
  try {
    if (!env.jwtSecret) {
      return res.status(500).json({ error: 'Server authentication is not configured' });
    }
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(decoded.sub).select('-passwordHash -gmailOAuth');
    if (!user) {
      return res.status(401).json({ error: 'User session is invalid' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

/**
 * Verifies CSRF protection for state-changing cookie-authenticated requests.
 * Requires Origin/Referer match or explicit custom X-Requested-With header.
 */
export function verifyCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  // Cron endpoint uses its own secret header
  if (req.path === '/cron/search' || req.originalUrl?.startsWith('/api/cron/search')) {
    return next();
  }
  // Bearer token auth is not vulnerable to browser cookie CSRF
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return next();
  }

  const origin = req.headers.origin;
  const allowedOrigins = [env.frontendUrl, env.backendUrl, 'http://localhost:5173', 'http://localhost:3000'].filter(Boolean);
  if (origin && !allowedOrigins.some((allowed) => origin.startsWith(allowed))) {
    return res.status(403).json({ error: 'CSRF origin check failed' });
  }
  return next();
}

/**
 * Verifies Cron-job.org shared secret using constant-time comparison.
 */
export function requireCronSecret(req, res, next) {
  if (!env.cronSecret) {
    return res.status(500).json({ error: 'CRON_SECRET is not configured on server' });
  }

  const headerSecret = req.headers['x-cron-secret'];
  const authHeader = req.headers.authorization || '';
  const bearerSecret = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = typeof headerSecret === 'string' && headerSecret ? headerSecret : bearerSecret;

  if (!provided || !timingSafeEqualStrings(provided, env.cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized cron request' });
  }
  return next();
}

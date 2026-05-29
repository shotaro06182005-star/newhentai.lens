const crypto = require('crypto');
const {
  createSessionRecord,
  deleteSessionByTokenHash,
  getUserBySessionTokenHash,
} = require('./db');

const COOKIE_NAME = 'lens_finder_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const configuredSessionSecret = process.env.SESSION_SECRET;

if (process.env.NODE_ENV === 'production' && !configuredSessionSecret) {
  throw new Error('SESSION_SECRET is required when NODE_ENV=production');
}

const sessionSecret = configuredSessionSecret || crypto.randomBytes(32).toString('hex');

function hashToken(token) {
  return crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
}

function parseCookies(cookieHeader = '') {
  return cookieHeader
    .split(';')
    .map((cookie) => cookie.trim())
    .filter(Boolean)
    .reduce((cookies, cookie) => {
      const separatorIndex = cookie.indexOf('=');
      if (separatorIndex === -1) {
        return cookies;
      }

      const name = decodeURIComponent(cookie.slice(0, separatorIndex));
      const value = decodeURIComponent(cookie.slice(separatorIndex + 1));
      cookies[name] = value;
      return cookies;
    }, {});
}

function getSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

function toSqlDateTime(date) {
  return date;
}

function buildSessionCookie(token) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];

  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }

  return parts.join('; ');
}

function buildClearCookie() {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];

  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }

  return parts.join('; ');
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = toSqlDateTime(new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000));

  await createSessionRecord({ userId, tokenHash, expiresAt });

  return { token, expiresAt };
}

async function getCurrentUser(req) {
  const token = getSessionToken(req);
  if (!token) {
    return null;
  }

  const tokenHash = hashToken(token);
  return getUserBySessionTokenHash(tokenHash);
}

async function deleteSession(req) {
  const token = getSessionToken(req);
  if (!token) {
    return;
  }

  await deleteSessionByTokenHash(hashToken(token));
}

function requireUser(req, res, next) {
  getCurrentUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'login_required' });
        return;
      }

      req.user = user;
      next();
    })
    .catch(next);
}

module.exports = {
  buildClearCookie,
  buildSessionCookie,
  createSession,
  deleteSession,
  getCurrentUser,
  requireUser,
};

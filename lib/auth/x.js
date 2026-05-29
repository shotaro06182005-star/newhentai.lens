const crypto = require('crypto');
const { upsertUser } = require('../db');

const AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
const TOKEN_URL = 'https://api.x.com/2/oauth2/token';
const ME_URL = 'https://api.x.com/2/users/me';
const SCOPE = 'tweet.read users.read';
const STATE_TTL_MS = 10 * 60 * 1000;

const pendingStates = new Map();

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function randomToken(byteLength = 32) {
  return base64Url(crypto.randomBytes(byteLength));
}

function basicAuthValue(clientId, clientSecret) {
  return Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
}

function codeChallengeForVerifier(codeVerifier) {
  return base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
}

function getBaseUrl() {
  return (process.env.BASE_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
}

function getCallbackUrl() {
  return `${getBaseUrl()}/auth/callback`;
}

function getClientId() {
  const clientId = process.env.X_CLIENT_ID;
  if (!clientId) {
    const error = new Error('X_CLIENT_ID is required for AUTH_PROVIDER=x');
    error.statusCode = 500;
    error.code = 'x_client_id_missing';
    throw error;
  }

  return clientId;
}

function cleanupExpiredStates() {
  const now = Date.now();
  for (const [state, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) {
      pendingStates.delete(state);
    }
  }
}

function storePkceState(state, codeVerifier) {
  cleanupExpiredStates();
  pendingStates.set(state, {
    codeVerifier,
    expiresAt: Date.now() + STATE_TTL_MS,
  });
}

function consumePkceState(state) {
  cleanupExpiredStates();
  const entry = pendingStates.get(state);
  pendingStates.delete(state);

  if (!entry) {
    const error = new Error('Invalid OAuth state');
    error.statusCode = 400;
    error.code = 'invalid_oauth_state';
    throw error;
  }

  return entry;
}

async function start() {
  const clientId = getClientId();
  const codeVerifier = randomToken(64);
  const codeChallenge = codeChallengeForVerifier(codeVerifier);
  const state = randomToken(32);

  storePkceState(state, codeVerifier);

  const authorizeUrl = new URL(AUTHORIZE_URL);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', getCallbackUrl());
  authorizeUrl.searchParams.set('scope', SCOPE);
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('code_challenge', codeChallenge);
  authorizeUrl.searchParams.set('code_challenge_method', 'S256');

  return { type: 'redirect', url: authorizeUrl.toString() };
}

async function callback({ req }) {
  const { code, state, error } = req.query;
  if (error) {
    const oauthError = new Error('X OAuth authorization was declined');
    oauthError.statusCode = 400;
    oauthError.code = 'x_oauth_declined';
    throw oauthError;
  }

  if (!code || !state) {
    const callbackError = new Error('X OAuth callback is missing required parameters');
    callbackError.statusCode = 400;
    callbackError.code = 'x_oauth_callback_invalid';
    throw callbackError;
  }

  const { codeVerifier } = consumePkceState(state);
  const token = await exchangeCodeForToken(code, codeVerifier);
  const profile = await fetchCurrentUser(token.access_token);

  const user = await upsertUser({
    provider: 'x',
    providerUserId: profile.id,
    username: profile.username,
    displayName: profile.name || profile.username || profile.id,
    avatarUrl: profile.profile_image_url || null,
    email: null,
  });

  return { type: 'user', user };
}

async function exchangeCodeForToken(code, codeVerifier) {
  const clientId = getClientId();
  const clientSecret = process.env.X_CLIENT_SECRET;
  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    redirect_uri: getCallbackUrl(),
    code_verifier: codeVerifier,
  });

  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };

  if (clientSecret) {
    headers.Authorization = `Basic ${basicAuthValue(clientId, clientSecret)}`;
  } else {
    body.set('client_id', clientId);
  }

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers,
    body,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    const error = new Error('X token exchange failed');
    error.statusCode = 502;
    error.code = 'x_token_exchange_failed';
    throw error;
  }

  return payload;
}

async function fetchCurrentUser(accessToken) {
  const url = new URL(ME_URL);
  url.searchParams.set('user.fields', 'profile_image_url');

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.data || !payload.data.id) {
    const error = new Error('X user lookup failed');
    error.statusCode = 502;
    error.code = 'x_user_lookup_failed';
    throw error;
  }

  return payload.data;
}

module.exports = {
  provider: 'x',
  callback,
  start,
};

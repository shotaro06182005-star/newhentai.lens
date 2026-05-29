require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const { createSearchRecord, initDb } = require('./lib/db');
const { callbackAuth, getAuthProviderName, startAuth } = require('./lib/auth');
const {
  buildClearCookie,
  buildSessionCookie,
  createSession,
  deleteSession,
  getCurrentUser,
  requireUser,
} = require('./lib/session');
const { getRandomRecommendation } = require('./lib/recommendations');

const app = express();
const rootDir = __dirname;
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 5173);
const appName = process.env.APP_NAME || 'Hentai Lens';
const uploadDir = path.resolve(rootDir, process.env.UPLOAD_DIR || 'uploads');
const uploadMaxBytes = Number(process.env.UPLOAD_MAX_BYTES || 8 * 1024 * 1024);
const useMemoryUpload = process.env.VERCEL === '1' || process.env.UPLOAD_STORAGE === 'memory';
const resultMessage = '画像から該当コンテンツを検出できませんでした';

if (!useMemoryUpload) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

function extensionForMime(mimeType) {
  const extensions = {
    'image/gif': '.gif',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'image/avif': '.avif',
  };

  return extensions[mimeType] || '.img';
}

const diskStorage = multer.diskStorage({
  destination(req, file, callback) {
    callback(null, uploadDir);
  },
  filename(req, file, callback) {
    const randomName = `${crypto.randomUUID()}${extensionForMime(file.mimetype)}`;
    callback(null, randomName);
  },
});

const upload = multer({
  storage: useMemoryUpload ? multer.memoryStorage() : diskStorage,
  limits: {
    fileSize: uploadMaxBytes,
    files: 1,
  },
  fileFilter(req, file, callback) {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      const error = new Error('Only image uploads are accepted');
      error.code = 'UNSUPPORTED_MEDIA_TYPE';
      callback(error);
      return;
    }

    callback(null, true);
  },
});

app.use(express.json());
app.use(express.static(path.join(rootDir, 'public')));

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.get('/api/me', async (req, res, next) => {
  try {
    const user = await getCurrentUser(req);
    res.json({ user, authProvider: getAuthProviderName() });
  } catch (error) {
    next(error);
  }
});

async function finishAuthResult(authResult, res, { json = false } = {}) {
  if (authResult && authResult.type === 'redirect') {
    if (json) {
      res.status(409).json({ error: 'redirect_required', redirectUrl: authResult.url });
      return;
    }

    res.redirect(authResult.url);
    return;
  }

  const user = authResult && authResult.user ? authResult.user : authResult;
  if (!user || !user.id) {
    const error = new Error('Authentication did not return a user');
    error.statusCode = 500;
    error.code = 'auth_failed';
    throw error;
  }

  const session = await createSession(user.id);
  res.setHeader('Set-Cookie', buildSessionCookie(session.token));

  if (json) {
    res.json({
      user: {
        id: user.id,
        provider: user.provider,
        providerUserId: user.provider_user_id,
        username: user.username,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
        email: user.email,
      },
    });
    return;
  }

  res.redirect('/');
}

app.get('/auth/start', async (req, res, next) => {
  try {
    const authResult = await startAuth({ req });
    await finishAuthResult(authResult, res);
  } catch (error) {
    next(error);
  }
});

app.get('/auth/callback', async (req, res) => {
  try {
    const authResult = await callbackAuth({ req });
    await finishAuthResult(authResult, res);
  } catch (error) {
    console.error('Authentication callback failed:', error.message);
    res.redirect('/?auth_error=oauth_failed');
  }
});

app.post('/api/login', async (req, res, next) => {
  try {
    const authResult = await startAuth({ req });
    await finishAuthResult(authResult, res, { json: true });
  } catch (error) {
    next(error);
  }
});

app.post('/api/logout', async (req, res, next) => {
  try {
    await deleteSession(req);
    res.setHeader('Set-Cookie', buildClearCookie());
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post('/api/search', requireUser, (req, res, next) => {
  upload.single('image')(req, res, async (uploadError) => {
    if (uploadError) {
      next(uploadError);
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'image_required' });
      return;
    }

    try {
      const recommendation = await getRandomRecommendation();
      let persistenceWarning = null;

      try {
        await createSearchRecord({
          userId: req.user.id,
          file: req.file,
          recommendation,
        });
      } catch (dbError) {
        persistenceWarning = 'search_persistence_failed';
        console.error('Failed to save search record:', dbError);
      }

      res.json({
        message: resultMessage,
        recommendation,
        persistenceWarning,
      });
    } catch (error) {
      next(error);
    }
  });
});

app.use((req, res) => {
  res.status(404).json({ error: 'not_found' });
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'file_too_large', maxBytes: uploadMaxBytes });
      return;
    }

    res.status(400).json({ error: 'invalid_upload' });
    return;
  }

  if (error.code === 'UNSUPPORTED_MEDIA_TYPE') {
    res.status(415).json({ error: 'unsupported_media_type' });
    return;
  }

  if (error.statusCode) {
    res.status(error.statusCode).json({ error: error.code || 'request_failed' });
    return;
  }

  console.error(error);
  res.status(500).json({ error: 'internal_server_error' });
});

async function start() {
  await initDb();
  app.listen(port, host, () => {
    console.log(`${appName} server running at http://${host}:${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Failed to start server:', error);
    process.exitCode = 1;
  });
}

module.exports = app;
module.exports.app = app;
module.exports.start = start;

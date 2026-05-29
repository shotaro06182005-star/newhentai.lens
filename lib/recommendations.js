const fs = require('fs/promises');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const defaultRecommendationsPath = path.join(rootDir, 'data', 'recommendations.json');
const defaultSourceUrl = 'https://hentai-fans.com/';
const sourceUrl = process.env.EXTERNAL_VIDEO_SOURCE_URL || process.env.REFERENCE_SITE_URL || defaultSourceUrl;
const cacheTtlMs = 5 * 60 * 1000;

let externalCache = {
  loadedAt: 0,
  recommendations: [],
};

function getRecommendationsPath() {
  return path.resolve(rootDir, process.env.RECOMMENDATIONS_PATH || defaultRecommendationsPath);
}

function safeExternalUrl(value, fallback = 'https://hentai-fans.com/') {
  if (!value) {
    return fallback;
  }

  try {
    const parsedUrl = new URL(value, sourceUrl);
    if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
      return parsedUrl.toString();
    }
  } catch (error) {
    // Invalid recommendation URLs are replaced below so they never become links.
  }

  return fallback;
}

function safePreviewUrl(value) {
  if (!value) {
    return '/assets/recommendation-preview.svg';
  }

  if (String(value).startsWith('/')) {
    return value;
  }

  return safeExternalUrl(value, '/assets/recommendation-preview.svg');
}

function normalizeRecommendation(recommendation, index = 0) {
  return {
    id: String(recommendation.id || `rec-${index + 1}`),
    title: String(recommendation.title || 'おすすめ動画'),
    category: recommendation.category || 'External Video',
    description: recommendation.description || '',
    targetUrl: safeExternalUrl(recommendation.targetUrl || recommendation.url),
    previewImageUrl: safePreviewUrl(recommendation.previewImageUrl || recommendation.imageUrl),
    sourceSite: recommendation.sourceSite || '',
    disclaimer: recommendation.disclaimer || '',
  };
}

async function loadRecommendations() {
  const file = await fs.readFile(getRecommendationsPath(), 'utf8');
  const recommendations = JSON.parse(file);

  if (!Array.isArray(recommendations) || recommendations.length === 0) {
    throw new Error('recommendations.json must contain at least one recommendation');
  }

  return recommendations.map(normalizeRecommendation);
}

async function getRandomRecommendation() {
  const externalRecommendations = await loadExternalRecommendations().catch((error) => {
    console.error('Failed to load external recommendations:', error.message);
    return [];
  });

  const recommendations = externalRecommendations.length > 0
    ? externalRecommendations
    : await loadRecommendations();
  const index = Math.floor(Math.random() * recommendations.length);
  return recommendations[index];
}

function absoluteUrl(value, baseUrl = sourceUrl) {
  return new URL(value, baseUrl).toString();
}

function titleFromWorkPath(workPath) {
  const match = workPath.match(/\/casts\/works\/([^/]+)\/([^/.]+)\.png/i);
  if (!match) {
    return 'おすすめ動画';
  }

  const cast = match[1];
  const number = match[2];
  return `${cast} ${number}`;
}

function targetFromWorkPath(workPath) {
  const match = workPath.match(/\/casts\/works\/([^/]+)\//i);
  if (!match) {
    return absoluteUrl('/works');
  }

  return absoluteUrl(`/casts/${match[1]}`);
}

function parseExternalRecommendations(html) {
  const paths = [...html.matchAll(/\/casts\/works\/[a-z0-9_-]+\/[0-9a-z_-]+\.png/gi)]
    .map((match) => match[0]);
  const uniquePaths = [...new Set(paths)];

  return uniquePaths.map((workPath, index) => ({
    id: `external-${index + 1}`,
    title: titleFromWorkPath(workPath),
    category: 'External Video',
    description: '遷移先サイト上の公開サムネイルからランダムに表示しています。',
    targetUrl: safeExternalUrl(targetFromWorkPath(workPath)),
    previewImageUrl: safePreviewUrl(absoluteUrl(workPath)),
    sourceSite: new URL(sourceUrl).hostname,
    disclaimer: '画像照合ではなく、遷移先URL上の候補からランダムに表示されています。',
  }));
}

async function loadExternalRecommendations() {
  const now = Date.now();
  if (externalCache.recommendations.length > 0 && now - externalCache.loadedAt < cacheTtlMs) {
    return externalCache.recommendations;
  }

  const response = await fetch(sourceUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 HentaiLensDemo/1.0',
      Accept: 'text/html,application/xhtml+xml',
    },
  });

  if (!response.ok) {
    throw new Error(`External source responded with ${response.status}`);
  }

  const html = await response.text();
  const recommendations = parseExternalRecommendations(html);

  if (recommendations.length === 0) {
    throw new Error('No external video thumbnails found');
  }

  externalCache = {
    loadedAt: now,
    recommendations,
  };

  return recommendations;
}

module.exports = {
  getRandomRecommendation,
  loadRecommendations,
  loadExternalRecommendations,
  normalizeRecommendation,
  parseExternalRecommendations,
  safeExternalUrl,
};

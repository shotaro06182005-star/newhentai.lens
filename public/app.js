const APP_NAME = 'Hentai Lens';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const FAILURE_MESSAGE = '画像から該当コンテンツを検出できませんでした';

const fallbackRecommendations = [
  {
    id: 'fallback-001',
    title: 'おすすめ動画 01',
    category: 'External Video',
    description: '外部サイトへ遷移するデモ用のおすすめ候補です。',
    targetUrl: 'https://hentai-fans.com/',
    previewImageUrl: '/assets/recommendation-preview.svg',
    disclaimer: 'APIに接続できない場合のローカルサンプルです。画像照合ではありません。',
  },
  {
    id: 'fallback-002',
    title: 'おすすめ動画 02',
    category: 'External Video',
    description: '外部サイトへ遷移するデモ用のおすすめ候補です。',
    targetUrl: 'https://hentai-fans.com/',
    previewImageUrl: '/assets/recommendation-preview.svg',
    disclaimer: 'APIに接続できない場合のローカルサンプルです。画像照合ではありません。',
  },
];

const state = {
  user: null,
  selectedFile: null,
  selectedPreviewUrl: null,
};

const elements = {
  loginView: document.querySelector('[data-view="login"]'),
  appView: document.querySelector('[data-view="app"]'),
  userBar: document.querySelector('.user-bar'),
  userName: document.querySelector('[data-user-name]'),
  loginButton: document.querySelector('[data-login-button]'),
  loginError: document.querySelector('[data-login-error]'),
  logoutButton: document.querySelector('[data-logout-button]'),
  fileInput: document.querySelector('[data-file-input]'),
  uploadZone: document.querySelector('[data-upload-zone]'),
  selectedFile: document.querySelector('[data-selected-file]'),
  previewImage: document.querySelector('[data-preview-image]'),
  fileName: document.querySelector('[data-file-name]'),
  fileSize: document.querySelector('[data-file-size]'),
  changeImageButton: document.querySelector('[data-change-image-button]'),
  searchButton: document.querySelector('[data-search-button]'),
  resultSection: document.querySelector('[data-result-section]'),
  idleState: document.querySelector('[data-idle-state]'),
  loadingState: document.querySelector('[data-loading-state]'),
  recommendationState: document.querySelector('[data-recommendation-state]'),
  recommendationCard: document.querySelector('[data-recommendation-card]'),
  failureMessage: document.querySelector('[data-failure-message]'),
  formError: document.querySelector('[data-form-error]'),
};

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function delay(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function setError(message) {
  elements.formError.textContent = message;
  elements.formError.hidden = !message;
}

function setLoginError(message) {
  elements.loginError.textContent = message;
  elements.loginError.hidden = !message;
}

function setAuthenticatedView(user) {
  state.user = user;
  elements.loginView.hidden = Boolean(user);
  elements.appView.hidden = !user;
  elements.userBar.hidden = !user;
  elements.userName.textContent = user ? `${user.displayName || APP_NAME}` : '';
}

function randomFallbackRecommendation() {
  return fallbackRecommendations[Math.floor(Math.random() * fallbackRecommendations.length)];
}

function normalizeRecommendation(recommendation) {
  const targetUrl = safeExternalUrl(recommendation.targetUrl || recommendation.url);

  return {
    ...recommendation,
    targetUrl,
    previewImageUrl: safePreviewUrl(recommendation.previewImageUrl || recommendation.imageUrl),
  };
}

function safeExternalUrl(value) {
  if (!value) {
    return '#';
  }

  try {
    const parsedUrl = new URL(value, window.location.href);
    if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
      return parsedUrl.toString();
    }
  } catch (error) {
    // Fall through to a non-navigating link for invalid or unsafe values.
  }

  return '#';
}

function safePreviewUrl(value) {
  if (!value) {
    return '/assets/recommendation-preview.svg';
  }

  if (String(value).startsWith('/')) {
    return value;
  }

  const safeUrl = safeExternalUrl(value);
  return safeUrl === '#'
    ? '/assets/recommendation-preview.svg'
    : safeUrl;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'request_failed');
    error.status = response.status;
    throw error;
  }

  return data;
}

async function refreshMe() {
  try {
    const data = await fetchJson('/api/me');
    if (data.authProvider) {
      elements.loginButton.textContent = `${data.authProvider.toUpperCase()} Login`;
    }
    setAuthenticatedView(data.user);
  } catch (error) {
    setAuthenticatedView(null);
  }
}

async function login() {
  elements.loginButton.disabled = true;
  setLoginError('');
  window.location.href = '/auth/start';
}

async function logout() {
  elements.logoutButton.disabled = true;

  try {
    await fetchJson('/api/logout', { method: 'POST' });
  } catch (error) {
    // The visible state should still move back to logged out after a logout click.
  } finally {
    clearSelection();
    setAuthenticatedView(null);
    elements.logoutButton.disabled = false;
  }
}

function clearSelection() {
  if (state.selectedPreviewUrl) {
    URL.revokeObjectURL(state.selectedPreviewUrl);
  }

  state.selectedFile = null;
  state.selectedPreviewUrl = null;
  elements.fileInput.value = '';
  elements.uploadZone.hidden = false;
  elements.selectedFile.hidden = true;
  elements.resultSection.hidden = false;
  elements.idleState.hidden = false;
  elements.recommendationState.hidden = true;
  elements.loadingState.hidden = true;
  elements.recommendationCard.replaceChildren();
  setError('');
}

function selectFile(file) {
  setError('');

  if (!file) {
    return;
  }

  if (!file.type || !file.type.startsWith('image/')) {
    setError('image/* の画像ファイルを選択してください。');
    return;
  }

  if (file.size > MAX_FILE_BYTES) {
    setError('8MB 以下の画像を選択してください。');
    return;
  }

  if (state.selectedPreviewUrl) {
    URL.revokeObjectURL(state.selectedPreviewUrl);
  }

  state.selectedFile = file;
  state.selectedPreviewUrl = URL.createObjectURL(file);
  elements.previewImage.src = state.selectedPreviewUrl;
  elements.fileName.textContent = file.name;
  elements.fileSize.textContent = formatBytes(file.size);
  elements.uploadZone.hidden = true;
  elements.selectedFile.hidden = false;
}

async function requestSearch() {
  if (!state.selectedFile) {
    setError('検索する動画サムネイルを選択してください。');
    return;
  }

  const formData = new FormData();
  formData.append('image', state.selectedFile);

  elements.searchButton.disabled = true;
  elements.resultSection.hidden = false;
  elements.idleState.hidden = true;
  elements.loadingState.hidden = false;
  elements.recommendationState.hidden = true;
  elements.recommendationCard.replaceChildren();
  elements.resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const searchPromise = fetchJson('/api/search', {
    method: 'POST',
    body: formData,
  });

  const minimumDelay = 2000 + Math.floor(Math.random() * 1800);
  const [searchResult] = await Promise.allSettled([searchPromise, delay(minimumDelay)]);

  let recommendation;
  elements.failureMessage.textContent = FAILURE_MESSAGE;

  if (searchResult.status === 'fulfilled' && searchResult.value.recommendation) {
    recommendation = searchResult.value.recommendation;
  } else {
    recommendation = randomFallbackRecommendation();
  }

  renderRecommendation(normalizeRecommendation(recommendation));
  elements.loadingState.hidden = true;
  elements.recommendationState.hidden = false;
  elements.searchButton.disabled = false;
}

function renderRecommendation(recommendation) {
  const previewUrl = recommendation.previewImageUrl || recommendation.imageUrl || '/assets/recommendation-preview.svg';
  const media = document.createElement('img');
  if (previewUrl) {
    media.src = previewUrl;
    media.alt = recommendation.title;
    media.onerror = () => {
      media.onerror = null;
      media.src = '/assets/recommendation-preview.svg';
    };
  }

  const link = document.createElement('a');
  link.className = 'button button-primary';
  link.href = recommendation.targetUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '動画を見る';

  elements.recommendationCard.replaceChildren(media, link);
}

elements.loginButton.addEventListener('click', login);
elements.logoutButton.addEventListener('click', logout);
elements.fileInput.addEventListener('change', (event) => selectFile(event.target.files[0]));
elements.changeImageButton.addEventListener('click', () => elements.fileInput.click());
elements.searchButton.addEventListener('click', requestSearch);

document.addEventListener('dragover', (event) => {
  event.preventDefault();
});

elements.uploadZone.addEventListener('drop', (event) => {
  event.preventDefault();
  selectFile(event.dataTransfer.files[0]);
});

refreshMe();

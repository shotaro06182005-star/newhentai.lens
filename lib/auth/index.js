const demo = require('./demo');
const google = require('./google');
const x = require('./x');
const discord = require('./discord');
const github = require('./github');

const providers = {
  demo,
  google,
  x,
  discord,
  github,
};

function getAuthProviderName() {
  return (process.env.AUTH_PROVIDER || 'demo').toLowerCase();
}

function getAuthProvider() {
  const providerName = getAuthProviderName();
  const provider = providers[providerName];

  if (!Object.prototype.hasOwnProperty.call(providers, providerName)) {
    const error = new Error(`Unsupported AUTH_PROVIDER: ${providerName}`);
    error.statusCode = 400;
    error.code = 'unsupported_auth_provider';
    throw error;
  }

  if (!provider) {
    const error = new Error(`AUTH_PROVIDER=${providerName} is not implemented yet`);
    error.statusCode = 501;
    error.code = 'auth_provider_not_implemented';
    throw error;
  }

  return provider;
}

async function startAuth(context = {}) {
  const provider = getAuthProvider();
  return provider.start(context);
}

async function callbackAuth(context = {}) {
  const provider = getAuthProvider();

  if (typeof provider.callback !== 'function') {
    const error = new Error(`AUTH_PROVIDER=${provider.provider} does not support OAuth callbacks`);
    error.statusCode = 400;
    error.code = 'auth_callback_not_supported';
    throw error;
  }

  return provider.callback(context);
}

module.exports = {
  callbackAuth,
  getAuthProvider,
  getAuthProviderName,
  startAuth,
};

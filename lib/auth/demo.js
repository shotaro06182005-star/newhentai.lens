const { upsertUser } = require('../db');

async function start() {
  const user = await upsertUser({
    provider: 'demo',
    providerUserId: 'demo-user',
    username: 'demo-user',
    displayName: 'Demo User',
    avatarUrl: null,
    email: null,
  });

  return { type: 'user', user };
}

module.exports = {
  provider: 'demo',
  start,
};

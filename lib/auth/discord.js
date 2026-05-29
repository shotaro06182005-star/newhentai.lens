async function start() {
  const error = new Error('Discord OAuth is not implemented yet');
  error.statusCode = 501;
  error.code = 'auth_provider_not_implemented';
  throw error;
}

module.exports = {
  provider: 'discord',
  start,
};

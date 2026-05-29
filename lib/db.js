const crypto = require('crypto');

let supabaseClient = null;
const memoryDb = {
  users: new Map(),
  sessions: new Map(),
  searches: [],
};

function isPlaceholder(value) {
  return !value || value.includes('your-project') || value.includes('replace-with');
}

function useMemoryDb() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  return isPlaceholder(url) || isPlaceholder(key);
}

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    const error = new Error('Supabase environment variables are not configured');
    error.statusCode = 500;
    error.code = 'supabase_not_configured';
    throw error;
  }

  return { url, key };
}

function getSupabase() {
  if (useMemoryDb()) {
    const error = new Error('Supabase environment variables are not configured');
    error.statusCode = 500;
    error.code = 'supabase_not_configured';
    throw error;
  }

  if (supabaseClient) {
    return supabaseClient;
  }

  const { createClient } = require('@supabase/supabase-js');
  const { url, key } = getSupabaseConfig();

  supabaseClient = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return supabaseClient;
}

function mapUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    provider: row.provider,
    provider_user_id: row.provider_user_id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
  };
}

function mapUserForApi(row) {
  const user = mapUser(row);
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    provider: user.provider,
    providerUserId: user.provider_user_id,
    username: user.username,
    displayName: user.display_name,
    avatarUrl: user.avatar_url,
    email: user.email,
  };
}

async function initDb() {
  // Supabase tables are created with supabase/schema.sql.
  // This function stays as a startup hook so existing server boot code remains stable.
  return { ok: true, storage: useMemoryDb() ? 'memory' : 'supabase' };
}

async function upsertUser(profile) {
  const provider = profile.provider;
  const providerUserId = profile.providerUserId;
  const username = profile.username || null;
  const displayName = profile.displayName || username || providerUserId;
  const avatarUrl = profile.avatarUrl || null;
  const email = profile.email || null;

  if (useMemoryDb()) {
    const key = `${provider}:${providerUserId}`;
    const existing = memoryDb.users.get(key);
    const user = {
      id: existing ? existing.id : crypto.randomUUID(),
      provider,
      provider_user_id: providerUserId,
      username,
      display_name: displayName,
      avatar_url: avatarUrl,
      email,
    };
    memoryDb.users.set(key, user);
    return mapUser(user);
  }

  const { data, error } = await getSupabase()
    .from('users')
    .upsert(
      {
        provider,
        provider_user_id: providerUserId,
        username,
        display_name: displayName,
        avatar_url: avatarUrl,
        email,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'provider,provider_user_id' },
    )
    .select('id, provider, provider_user_id, username, display_name, avatar_url, email')
    .single();

  if (error) {
    throw error;
  }

  return mapUser(data);
}

async function createSessionRecord({ userId, tokenHash, expiresAt }) {
  if (useMemoryDb()) {
    memoryDb.sessions.set(tokenHash, {
      user_id: userId,
      expires_at: expiresAt.toISOString(),
    });
    return;
  }

  const { error } = await getSupabase()
    .from('sessions')
    .insert({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt.toISOString(),
    });

  if (error) {
    throw error;
  }
}

async function getUserBySessionTokenHash(tokenHash) {
  if (useMemoryDb()) {
    const session = memoryDb.sessions.get(tokenHash);
    if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
      return null;
    }

    const user = Array.from(memoryDb.users.values()).find((row) => row.id === session.user_id);
    return mapUserForApi(user);
  }

  const { data: session, error: sessionError } = await getSupabase()
    .from('sessions')
    .select('user_id, expires_at')
    .eq('token_hash', tokenHash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (sessionError) {
    throw sessionError;
  }

  if (!session) {
    return null;
  }

  const { data: user, error: userError } = await getSupabase()
    .from('users')
    .select('id, provider, provider_user_id, username, display_name, avatar_url, email')
    .eq('id', session.user_id)
    .maybeSingle();

  if (userError) {
    throw userError;
  }

  return mapUserForApi(user);
}

async function deleteSessionByTokenHash(tokenHash) {
  if (useMemoryDb()) {
    memoryDb.sessions.delete(tokenHash);
    return;
  }

  const { error } = await getSupabase()
    .from('sessions')
    .delete()
    .eq('token_hash', tokenHash);

  if (error) {
    throw error;
  }
}

async function createSearchRecord({ userId, file, recommendation }) {
  const imagePath = file.filename || null;

  if (useMemoryDb()) {
    memoryDb.searches.push({
      id: crypto.randomUUID(),
      user_id: userId,
      original_filename: file.originalname || null,
      image_path: imagePath,
      mime_type: file.mimetype || null,
      file_size: file.size || null,
      recommended_title: recommendation.title || null,
      recommended_description: recommendation.description || recommendation.disclaimer || null,
      recommended_label: recommendation.category || recommendation.sourceSite || null,
      recommended_url: recommendation.targetUrl || null,
      recommended_thumbnail_url: recommendation.previewImageUrl || null,
      created_at: new Date().toISOString(),
    });
    return;
  }

  const { error } = await getSupabase()
    .from('searches')
    .insert({
      user_id: userId,
      original_filename: file.originalname || null,
      image_path: imagePath,
      mime_type: file.mimetype || null,
      file_size: file.size || null,
      recommended_title: recommendation.title || null,
      recommended_description: recommendation.description || recommendation.disclaimer || null,
      recommended_label: recommendation.category || recommendation.sourceSite || null,
      recommended_url: recommendation.targetUrl || null,
      recommended_thumbnail_url: recommendation.previewImageUrl || null,
    });

  if (error) {
    throw error;
  }
}

module.exports = {
  createSearchRecord,
  createSessionRecord,
  deleteSessionByTokenHash,
  getSupabase,
  getUserBySessionTokenHash,
  initDb,
  upsertUser,
};

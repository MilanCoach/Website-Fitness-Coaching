const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');

export async function keyedPublicHash(env, purpose, value, epoch = '') {
  const secret = env.PUBLIC_ABUSE_SECRET || env.ONBOARDING_DOWNLOAD_SECRET || env.PLUNK_API_KEY || env.ONBOARDING_SYNC_TOKEN;
  if (!secret) throw new Error('Public hashing secret unavailable');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode('mg-public-v1\n'+purpose+'\n'+epoch+'\n'+value)));
}

export const rateHash = (env, purpose, value, stamp) => keyedPublicHash(env, purpose, value, Math.floor(stamp / 3600000));

// Message content is inspected here only. It is never sent to a spam service.
export function locallyFiltered(body) {
  const text = [body.message, body.goals, body.obstacles].filter(value => typeof value === 'string').join('\n');
  return /<(?:script|iframe|object|embed)\b|javascript\s*:/i.test(text)
    || (text.match(/https?:\/\/[^\s]+/gi) || []).length > 5;
}

export function createPublicPrivacy({now = () => Date.now(), fail}) {
  async function database(env) {
    const db = env.ONBOARDING_DB || env.ANALYTICS_DB;
    if (!db?.prepare) fail('service_unavailable', 503);
    await db.prepare('CREATE TABLE IF NOT EXISTS public_message_hashes (message_hash TEXT PRIMARY KEY, request_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, lease_until INTEGER NOT NULL, result TEXT)').run();
    return db;
  }
  async function cleanup(env) {
    if (!env.ONBOARDING_DB && !env.ANALYTICS_DB) return;
    const db = await database(env);
    await db.prepare('DELETE FROM public_message_hashes WHERE expires_at<=?1').bind(now()).run();
  }
  async function claim(env, path, body, requestId) {
    if (locallyFiltered(body)) fail('message_filtered', 400);
    const db = await database(env);
    await db.prepare('DELETE FROM public_message_hashes WHERE expires_at<=?1').bind(now()).run();
    const fingerprint = JSON.stringify([path, body.email.trim().toLowerCase(), ...['message','goals','obstacles'].map(key => (body[key] || '').trim().replace(/\s+/g,' '))]);
    const digest = await keyedPublicHash(env, 'duplicate-message', fingerprint);
    const request = await keyedPublicHash(env, 'duplicate-request', requestId);
    const row = await db.prepare('INSERT INTO public_message_hashes (message_hash,request_hash,expires_at,lease_until) VALUES (?1,?2,?3,?4) ON CONFLICT(message_hash) DO UPDATE SET lease_until=excluded.lease_until WHERE public_message_hashes.request_hash=excluded.request_hash AND public_message_hashes.result IS NULL AND public_message_hashes.lease_until<=?5 RETURNING message_hash').bind(digest, request, now()+86400000, now()+90000, now()).first();
    if (!row) {
      const previous = await db.prepare('SELECT request_hash,result FROM public_message_hashes WHERE message_hash=?1').bind(digest).first();
      if (previous?.request_hash === request && previous.result) return {result:JSON.parse(previous.result)};
      fail(previous?.request_hash === request ? 'delivery_uncertain' : 'duplicate_message', 409);
    }
    return {
      async complete(result) { await db.prepare('UPDATE public_message_hashes SET result=?1,lease_until=0 WHERE message_hash=?2 AND request_hash=?3').bind(JSON.stringify(result),digest,request).run(); },
      async release() { await db.prepare('DELETE FROM public_message_hashes WHERE message_hash=?1 AND request_hash=?2 AND result IS NULL').bind(digest,request).run(); }
    };
  }
  return {claim, cleanup};
}

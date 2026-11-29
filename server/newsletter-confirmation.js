const CONTACTS_URL = "https://next-api.useplunk.com/contacts";
export const NEWSLETTER_CONFIRMATION_LIFETIME = 24 * 60 * 60 * 1000;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS newsletter_confirmations (token_hash TEXT PRIMARY KEY, request_hash TEXT NOT NULL, email TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, sent_at INTEGER, confirmed_at INTEGER, contact_id TEXT)",
  "CREATE INDEX IF NOT EXISTS newsletter_confirmations_request ON newsletter_confirmations(request_hash, expires_at)",
  "CREATE INDEX IF NOT EXISTS newsletter_confirmations_expiry ON newsletter_confirmations(expires_at)"
];

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function createNewsletterConfirmations({ provider, fail, now = () => Date.now() }) {
  async function database(env) {
    const db = env.ANALYTICS_DB;
    if (!db?.prepare || !db?.batch) fail("service_unavailable", 503);
    await db.batch(SCHEMA.map(sql => db.prepare(sql)));
    return db;
  }

  async function cleanup(env) {
    const db = await database(env);
    await db.prepare("DELETE FROM newsletter_confirmations WHERE expires_at <= ?1").bind(now()).run();
  }

  async function issue(env, email, origin, requestId) {
    const db = await database(env);
    const timestamp = now();
    await db.prepare("DELETE FROM newsletter_confirmations WHERE expires_at <= ?1").bind(timestamp).run();
    const requestHash = await digest(`${email.toLowerCase()}\n${requestId}`);
    const sent = await db.prepare("SELECT token_hash FROM newsletter_confirmations WHERE request_hash = ?1 AND sent_at IS NOT NULL AND expires_at > ?2 LIMIT 1").bind(requestHash, timestamp).first();
    if (sent) return null;

    // Only the hash is stored. The email address and provider key stay out of
    // the URL; the token fragment is never part of a normal page GET request.
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, "0")).join("");
    const tokenHash = await digest(token);
    await db.prepare("INSERT INTO newsletter_confirmations (token_hash, request_hash, email, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(tokenHash, requestHash, email, timestamp, timestamp + NEWSLETTER_CONFIRMATION_LIFETIME).run();
    const link = new URL("/newsletter/confirm", origin);
    link.hash = `token=${token}`;
    return { tokenHash, confirmationUrl: link.href };
  }

  async function markSent(env, tokenHash) {
    const db = await database(env);
    await db.prepare("UPDATE newsletter_confirmations SET sent_at = ?1 WHERE token_hash = ?2").bind(now(), tokenHash).run();
  }

  async function confirm(env, token) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) fail("invalid_confirmation", 400);
    const db = await database(env);
    const tokenHash = await digest(token);
    const record = await db.prepare("SELECT * FROM newsletter_confirmations WHERE token_hash = ?1").bind(tokenHash).first();
    if (!record || record.expires_at <= now()) fail("expired_confirmation", 410);
    const headers = { Authorization: `Bearer ${env.PLUNK_API_KEY}`, "Content-Type": "application/json" };
    const repeated = record.confirmed_at !== null;

    // A repeated link only reads the current status. It must not undo a later
    // unsubscribe by applying an old confirmation again.
    const target = repeated ? `${CONTACTS_URL}/${encodeURIComponent(record.contact_id)}` : CONTACTS_URL;
    const { response, data } = await provider(target, repeated ? { headers } : {
      method: "POST", headers,
      body: JSON.stringify({ email: record.email, subscribed: true })
    });
    if (repeated && response.status === 404) fail("used_confirmation", 410);
    if (!response.ok || typeof data?.id !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(data.id) || typeof data.email !== "string" || data.email.toLowerCase() !== record.email.toLowerCase()) fail("service_unavailable", 503);
    if (data.subscribed !== true) fail(repeated ? "used_confirmation" : "service_unavailable", repeated ? 410 : 503);
    if (!repeated) await db.prepare("UPDATE newsletter_confirmations SET confirmed_at = ?1, contact_id = ?2 WHERE token_hash = ?3").bind(now(), data.id, tokenHash).run();
  }

  return { issue, markSent, confirm, cleanup };
}

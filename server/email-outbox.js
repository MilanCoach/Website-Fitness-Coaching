export const EMAIL_RETRY_WINDOW = 23 * 60 * 60 * 1e3;

const LEASE_TIME = 12e4;

const HISTORY_TIME = 7 * 24 * 60 * 60 * 1e3;

const BACKOFF = [ 6e4, 3e5, 9e5, 36e5 ];

const SCHEMA = [ "CREATE TABLE IF NOT EXISTS email_outbox (id TEXT PRIMARY KEY, payload TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, next_attempt_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lease_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0, finished_at INTEGER, last_error TEXT)", "CREATE INDEX IF NOT EXISTS email_outbox_due ON email_outbox(status, next_attempt_at, lease_until)" ];

export function createEmailOutbox({now: now = () => Date.now(), deliver: deliver}) {
  async function database(env) {
    const db = env.ANALYTICS_DB;
    if (!db?.prepare || !db?.batch) throw new Error("Booking email storage unavailable");
    await db.batch(SCHEMA.map(sql => db.prepare(sql)));
    return db;
  }
  async function enqueue(env, jobs) {
    const db = await database(env);
    const timestamp = now();
    for (const job of jobs) {
      if (typeof job.id !== "string" || !job.id || !Number.isSafeInteger(job.expiresAt) || job.expiresAt <= timestamp || job.notBefore !== undefined && (!Number.isSafeInteger(job.notBefore) || job.notBefore >= job.expiresAt)) {
        throw new TypeError("Invalid booking email job");
      }
    }
    await db.batch(jobs.map(job => {
      const due = Math.max(timestamp, job.notBefore ?? timestamp);
      return db.prepare("INSERT INTO email_outbox (id, payload, created_at, expires_at, next_attempt_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO NOTHING").bind(job.id, JSON.stringify(job.payload), timestamp, Math.min(job.expiresAt, due + EMAIL_RETRY_WINDOW), due);
    }));
  }
  async function status(env, id) {
    return env.ANALYTICS_DB.prepare("SELECT status, payload FROM email_outbox WHERE id = ?1").bind(id).first();
  }
  async function drain(env, {only: only = [], rounds: rounds = 1} = {}) {
    const db = await database(env);
    const totals = {
      accepted: 0,
      discarded: 0,
      pending: 0,
      expired: 0
    };
    for (let round = 0; round < Math.min(2, rounds); round++) {
      const timestamp = now();
      const lease = crypto.randomUUID();
      const filter = only.length ? " AND id IN (" + only.map((_, index) => "?" + (index + 5)).join(",") + ")" : "";
      const results = await db.batch([ db.prepare("DELETE FROM email_outbox WHERE status <> 'pending' AND finished_at <= ?1").bind(timestamp - HISTORY_TIME), db.prepare("UPDATE email_outbox SET status = 'expired', payload = NULL, finished_at = ?1, lease_id = NULL, lease_until = 0 WHERE status = 'pending' AND expires_at <= ?1 AND lease_until <= ?1 RETURNING id").bind(timestamp), db.prepare("UPDATE email_outbox SET lease_id = ?1, lease_until = ?2, attempts = attempts + 1 WHERE id IN (SELECT id FROM email_outbox WHERE status = 'pending' AND next_attempt_at <= ?3 AND expires_at > ?3 AND lease_until <= ?3" + filter + " ORDER BY next_attempt_at, created_at, id LIMIT ?4) RETURNING *").bind(lease, timestamp + LEASE_TIME, timestamp, 3, ...only) ]);
      const expired = results[1]?.results?.length || 0;
      totals.expired += expired;
      if (expired) console.error("Booking email retry window expired", expired);
      const jobs = results[2]?.results || [];
      if (!jobs.length) break;
      await Promise.all(jobs.map(async job => {
        try {
          const payload = JSON.parse(job.payload);
          const outcome = await deliver(env, {
            ...job,
            payload: payload
          }, async prepared => {
            const saved = await db.prepare("UPDATE email_outbox SET payload = ?1 WHERE id = ?2 AND status = 'pending' AND lease_id = ?3").bind(JSON.stringify(prepared), job.id, lease).run();
            if (saved.meta?.changes !== 1) throw new Error("Booking email lease lost");
          });
          const terminal = outcome === "discarded" ? "discarded" : "accepted";
          await db.prepare("UPDATE email_outbox SET status = ?1, payload = NULL, finished_at = ?2, lease_id = NULL, lease_until = 0, last_error = NULL WHERE id = ?3 AND lease_id = ?4").bind(terminal, now(), job.id, lease).run();
          totals[terminal]++;
        } catch (error) {
          const code = typeof error?.code === "string" && /^[a-z_]{1,60}$/.test(error.code) ? error.code : "temporary_failure";
          try {
            const delay = BACKOFF[Math.min(job.attempts - 1, BACKOFF.length - 1)];
            await db.prepare("UPDATE email_outbox SET next_attempt_at = ?1, lease_id = NULL, lease_until = 0, last_error = ?2 WHERE id = ?3 AND lease_id = ?4").bind(now() + delay, code, job.id, lease).run();
          } catch {}
          totals.pending++;
          console.error("Booking email submission deferred for retry");
        }
      }));
    }
    return totals;
  }
  return {
    enqueue: enqueue,
    drain: drain,
    status: status
  };
}

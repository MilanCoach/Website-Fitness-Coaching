import test from "node:test";

import assert from "node:assert/strict";

import { createEmailOutbox, EMAIL_RETRY_WINDOW } from "../server/email-outbox.js";

import { memoryD1 } from "./d1-helper.mjs";

const initialTime = Date.parse("2026-11-08T12:00:00Z");

const job = (id = "confirmation:123") => ({
  id: id,
  expiresAt: initialTime + EMAIL_RETRY_WINDOW,
  payload: {
    recipient: "client@example.com"
  }
});

const row = env => env.ANALYTICS_DB.sqlite.prepare("SELECT * FROM email_outbox").get();

function gate() {
  let entered, release;
  const waiting = new Promise(resolve => {
    entered = resolve;
  });
  const resumed = new Promise(resolve => {
    release = resolve;
  });
  return {
    waiting: waiting,
    release: release,
    async wait() {
      entered();
      await resumed;
    }
  };
}

test("pending mail survives a fresh processor and accepted mail is not re-enqueued", async t => {
  t.mock.method(console, "error", () => {});
  const env = {
    ANALYTICS_DB: memoryD1()
  };
  let clock = initialTime;
  const first = createEmailOutbox({
    now: () => clock,
    deliver: async (_env, record, save) => {
      await save({
        wire: "exact prepared message",
        recipient: record.payload.recipient
      });
      throw new Error("Temporary failure");
    }
  });
  await first.enqueue(env, [ job() ]);
  assert.equal((await first.drain(env)).pending, 1);
  const second = createEmailOutbox({
    now: () => clock,
    deliver: async (_env, record) => {
      assert.equal(record.payload.wire, "exact prepared message");
      assert.equal(record.payload.recipient, "client@example.com");
    }
  });
  assert.equal((await second.drain(env)).accepted, 0);
  clock += 6e4;
  assert.equal((await second.drain(env)).accepted, 1);
  assert.equal(row(env).payload, null);
  await second.enqueue(env, [ job() ]);
  assert.equal((await second.drain(env)).accepted, 0);
  assert.equal(row(env).status, "accepted");
});

test("simultaneous processors claim a pending message only once", async () => {
  const env = {
    ANALYTICS_DB: memoryD1()
  };
  const blocked = gate();
  let submissions = 0;
  const create = () => createEmailOutbox({
    now: () => initialTime,
    deliver: async () => {
      submissions++;
      await blocked.wait();
    }
  });
  const first = create(), second = create();
  await first.enqueue(env, [ job() ]);
  const pending = first.drain(env);
  await blocked.waiting;
  try {
    assert.equal((await second.drain(env)).accepted, 0);
    assert.equal(submissions, 1);
  } finally {
    blocked.release();
    await pending;
  }
});

test("a crashed processor's expired lease can be recovered", async () => {
  const env = {
    ANALYTICS_DB: memoryD1()
  };
  let clock = initialTime;
  let submissions = 0;
  const outbox = createEmailOutbox({
    now: () => clock,
    deliver: async () => {
      submissions++;
    }
  });
  await outbox.enqueue(env, [ job() ]);
  env.ANALYTICS_DB.sqlite.prepare("UPDATE email_outbox SET lease_id = ?, lease_until = ?").run("crashed-worker", clock + 12e4);
  assert.equal((await outbox.drain(env)).accepted, 0);
  clock += 12e4;
  assert.equal((await outbox.drain(env)).accepted, 1);
  assert.equal(submissions, 1);
});

test("a replaced lease prevents a stale processor from preparing a send", async t => {
  t.mock.method(console, "error", () => {});
  const env = {
    ANALYTICS_DB: memoryD1()
  };
  const blocked = gate();
  let clock = initialTime, staleSubmissions = 0;
  const first = createEmailOutbox({
    now: () => clock,
    deliver: async (_env, _record, save) => {
      await blocked.wait();
      await save({
        wire: "stale payload"
      });
      staleSubmissions++;
    }
  });
  const second = createEmailOutbox({
    now: () => clock,
    deliver: async () => {}
  });
  await first.enqueue(env, [ job() ]);
  const pending = first.drain(env);
  await blocked.waiting;
  clock += 120001;
  assert.equal((await second.drain(env)).accepted, 1);
  blocked.release();
  await pending;
  assert.equal(staleSubmissions, 0);
  assert.equal(row(env).status, "accepted");
  assert.equal(row(env).payload, null);
});

test("expiration clears message content and finished history is removed after seven days", async t => {
  t.mock.method(console, "error", () => {});
  const env = {
    ANALYTICS_DB: memoryD1()
  };
  let clock = initialTime;
  const outbox = createEmailOutbox({
    now: () => clock,
    deliver: async () => assert.fail("Expired mail must not be sent")
  });
  await outbox.enqueue(env, [ job() ]);
  clock += EMAIL_RETRY_WINDOW;
  assert.equal((await outbox.drain(env)).expired, 1);
  assert.equal(row(env).payload, null);
  assert.equal(row(env).status, "expired");
  clock += 7 * 24 * 60 * 60 * 1e3;
  await outbox.drain(env);
  assert.equal(row(env), undefined);
});

test("a failed payload save does not trigger an external submission", async t => {
  t.mock.method(console, "error", () => {});
  const database = memoryD1();
  const env = {
    ANALYTICS_DB: {
      ...database,
      prepare(sql) {
        if (sql.startsWith("UPDATE email_outbox SET payload =")) return {
          bind() {
            return {
              async run() {
                throw new Error("Offline");
              }
            };
          }
        };
        return database.prepare(sql);
      }
    }
  };
  let submissions = 0;
  const outbox = createEmailOutbox({
    now: () => initialTime,
    deliver: async (_env, _record, save) => {
      await save({
        wire: "prepared"
      });
      submissions++;
    }
  });
  await outbox.enqueue(env, [ job() ]);
  assert.equal((await outbox.drain(env)).pending, 1);
  assert.equal(submissions, 0);
  assert.equal(row(env).status, "pending");
});

test("a lost completion write retries the saved message without rebuilding it", async t => {
  t.mock.method(console, "error", () => {});
  const database = memoryD1();
  let failCompletion = true, clock = initialTime;
  const env = {
    ANALYTICS_DB: {
      ...database,
      prepare(sql) {
        if (failCompletion && sql.startsWith("UPDATE email_outbox SET status = ?1")) return {
          bind() {
            return {
              async run() {
                throw new Error("Lost acknowledgement");
              }
            };
          }
        };
        return database.prepare(sql);
      }
    }
  };
  const submissions = [];
  const outbox = createEmailOutbox({
    now: () => clock,
    deliver: async (_env, record, save) => {
      const prepared = record.payload.wire || {
        body: "original content",
        key: "original-key"
      };
      if (!record.payload.wire) await save({
        wire: prepared
      });
      submissions.push(prepared);
    }
  });
  await outbox.enqueue(env, [ job() ]);
  assert.equal((await outbox.drain(env)).pending, 1);
  failCompletion = false;
  clock += 6e4;
  assert.equal((await outbox.drain(env)).accepted, 1);
  assert.deepEqual(submissions, [ submissions[0], submissions[0] ]);
  assert.equal(row(env).payload, null);
});

test('a future reminder survives the ordinary retry window and is claimed only when due',async()=>{
  const env={ANALYTICS_DB:memoryD1()},due=initialTime+20*86400000;
  let clock=initialTime,sends=0;
  const processor=()=>createEmailOutbox({now:()=>clock,deliver:async()=>{sends++;}});
  await processor().enqueue(env,[{...job(),notBefore:due,expiresAt:due+EMAIL_RETRY_WINDOW}]);
  assert.equal((await processor().drain(env)).accepted,0);
  clock=due-1;
  assert.equal((await processor().drain(env)).expired,0);
  assert.equal(sends,0);
  clock=due;
  assert.equal((await processor().drain(env)).accepted,1);
  assert.equal((await processor().drain(env)).accepted,0);
  assert.equal(sends,1);
});

test('invalid reminder dates cannot enqueue mail that can never be delivered',async()=>{
  const env={ANALYTICS_DB:memoryD1()},outbox=createEmailOutbox({now:()=>initialTime,deliver:async()=>{}});
  for(const notBefore of [NaN,Infinity,'later',initialTime+EMAIL_RETRY_WINDOW])await assert.rejects(outbox.enqueue(env,[{...job(),notBefore}]),TypeError);
  assert.equal((await env.ANALYTICS_DB.prepare('SELECT COUNT(*) AS n FROM email_outbox').first()).n,0);
});

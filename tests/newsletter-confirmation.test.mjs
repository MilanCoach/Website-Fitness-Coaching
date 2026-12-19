import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createHandler } from "../server/worker.js";
import { NEWSLETTER_CONFIRMATION_LIFETIME } from "../server/newsletter-confirmation.js";
import { memoryD1 } from "./d1-helper.mjs";

const initialTime = Date.parse("2026-11-29T14:00:00Z");
const email = "reader@example.com";
const origin = "https://coaching.example";
const ok = (data, status = 200) => new Response(JSON.stringify(data), { status });
const post = (path, body, headers = {}) => new Request(origin + path, {
  method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "Idempotency-Key": "newsletter-test-1234", ...headers }, body: JSON.stringify(body)
});

function fixture() {
  const clock = { value: initialTime };
  const state = { subscribed: false, failure: false, mismatch: false };
  const sends = [], contactCalls = [];
  const env = {
    PLUNK_API_KEY: "test-only", MAIL_TO: "owner@example.com", ANALYTICS_DB: memoryD1(),
    REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    RECIPIENT_LIMITER: { limit: async () => ({ success: true }) }
  };
  const handle = createHandler({ now: () => clock.value, fetch: async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer test-only");
    if (url === "https://next-api.useplunk.com/v1/send") {
      const payload = JSON.parse(options.body);
      sends.push(payload);
      return ok({ success: true, data: { emails: [{ status: "queued" }] } });
    }
    assert.match(url, /^https:\/\/next-api\.useplunk\.com\/contacts(?:\/contact-test)?$/);
    contactCalls.push({ url, ...options });
    if (state.failure) return ok({ error: "temporarily unavailable" }, 503);
    if (options.method === "POST") {
      assert.deepEqual(JSON.parse(options.body), { email, subscribed: true });
      state.subscribed = true;
    }
    return ok({ id: "contact-test", email: state.mismatch ? "someone-else@example.com" : email, subscribed: state.subscribed });
  } });
  return {
    handle, env, clock, state, sends, contactCalls,
    async signup() {
      const response = await handle(post("/api/newsletter", { email }), env);
      assert.equal(response.status, 202);
      const link = new URL(sends.at(-1).body.match(/href="([^"]+)"[^>]*>this link/)[1].replace(/&amp;/g,'&'));
      return { link, token: new URLSearchParams(link.hash.slice(1)).get("token") };
    },
    confirm(token, extra = {}) { return handle(post("/api/newsletter/confirm", { token, ...extra }), env); }
  };
}

test("the standalone page uses the coaching tick without a header or footer and GET never subscribes", async () => {
  const f = fixture();
  for (const path of ["/newsletter/confirm", "/newsletter/confirm/"]) {
    const response = await f.handle(new Request(origin + path + "?token=ignored"), f.env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Type"), /^text\/html/);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
    const html = await response.text();
    assert.doesNotMatch(html, /<(?:header|footer)\b/i);
    assert.doesNotMatch(html, /assets\/site\.js|https?:\/\//);
    assert.match(html, /d="m36 60 17 17 34-36"/);
    assert.match(html, /You may close this window\./);
    assert.match(html, /id="subscription-check"[^>]*hidden/);
  }
  const head = await f.handle(new Request(origin + "/newsletter/confirm", { method: "HEAD" }), f.env);
  assert.equal(await head.text(), "");
  assert.equal(f.contactCalls.length, 0);
});

test("signup sends a private expiring confirmation link without subscribing or retaining its token", async () => {
  const f = fixture();
  const { link, token } = await f.signup();
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, "/newsletter/confirm");
  assert.equal(link.search, "");
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(f.sends[0].data.confirmationUrl.persistent, false);
  assert.equal("subscribed" in f.sends[0], false);
  assert.equal(f.contactCalls.length, 0);
  assert.equal(f.state.subscribed, false);
  const row = f.env.ANALYTICS_DB.sqlite.prepare("SELECT * FROM newsletter_confirmations").get();
  assert.equal(row.email, email);
  assert.notEqual(row.token_hash, token);
  assert.equal(JSON.stringify(row).includes(token), false);
  assert.equal(row.expires_at - row.created_at, NEWSLETTER_CONFIRMATION_LIFETIME);
});

test("repeating an accepted signup request does not send another confirmation", async () => {
  const f = fixture();
  await f.signup();
  assert.equal((await f.handle(post("/api/newsletter", { email }), f.env)).status, 202);
  assert.equal(f.sends.length, 1);
});

test("a valid link confirms the email bound to its token and rejects attempts to replace that address", async () => {
  const f = fixture();
  const { token } = await f.signup();
  const response = await f.confirm(token, { email: "attacker@example.com" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(f.state.subscribed, true);
  assert.equal(f.contactCalls.length, 1);
  const record = f.env.ANALYTICS_DB.sqlite.prepare("SELECT confirmed_at, contact_id FROM newsletter_confirmations").get();
  assert.equal(record.confirmed_at, initialTime);
  assert.equal(record.contact_id, "contact-test");
});

test("GET, cross-origin requests, malformed tokens and unknown tokens cannot subscribe", async () => {
  const f = fixture();
  assert.equal((await f.handle(new Request(origin + "/api/newsletter/confirm"), f.env)).status, 405);
  assert.equal((await f.handle(post("/api/newsletter/confirm", { token: "a".repeat(64) }, { Origin: "https://other.example" }), f.env)).status, 403);
  assert.equal((await f.confirm("bad-token")).status, 400);
  assert.equal((await f.confirm("a".repeat(64))).status, 410);
  assert.equal(f.contactCalls.length, 0);
});

test("provider failures and mismatched provider responses never mark a link confirmed", async () => {
  const f = fixture();
  const { token } = await f.signup();
  for (const mode of ["failure", "mismatch"]) {
    f.state[mode] = true;
    assert.equal((await f.confirm(token)).status, 503);
    assert.equal(f.env.ANALYTICS_DB.sqlite.prepare("SELECT confirmed_at FROM newsletter_confirmations").get().confirmed_at, null);
    f.state[mode] = false;
  }
  assert.equal((await f.confirm(token)).status, 200);
});

test("reusing a confirmed link reads status and cannot reverse a subsequent unsubscribe", async () => {
  const f = fixture();
  const { token } = await f.signup();
  assert.equal((await f.confirm(token)).status, 200);
  assert.equal((await f.confirm(token)).status, 200);
  assert.equal(f.contactCalls.at(-1).method, undefined);
  f.state.subscribed = false;
  assert.equal((await f.confirm(token)).status, 410);
  assert.equal(f.state.subscribed, false);
  assert.equal(f.contactCalls.filter(call => call.method === "POST").length, 1);
});

test("expired links cannot subscribe and cleanup removes their records", async () => {
  const f = fixture();
  const { token } = await f.signup();
  f.clock.value += NEWSLETTER_CONFIRMATION_LIFETIME;
  assert.equal((await f.confirm(token)).status, 410);
  assert.equal(f.contactCalls.length, 0);
  await f.handle.expireNewsletterConfirmations(f.env);
  assert.equal(f.env.ANALYTICS_DB.sqlite.prepare("SELECT COUNT(*) AS total FROM newsletter_confirmations").get().total, 0);
});

test("signup remains unavailable when confirmation storage is missing", async () => {
  const f = fixture();
  delete f.env.ANALYTICS_DB;
  assert.equal((await f.handle(post("/api/newsletter", { email }), f.env)).status, 503);
  assert.equal(f.sends.length, 0);
});

const clientSource = await readFile(new URL("../assets/newsletter-confirmation.js", import.meta.url), "utf8");
async function client(result) {
  const ids = ["subscription-confirmation", "subscription-heading", "subscription-note", "subscription-check", "subscription-retry"];
  const nodes = new Map(ids.map(id => [id, {
    hidden: id !== "subscription-confirmation", textContent: "", dataset: {},
    classList: { add() {} }, setAttribute() {}, removeAttribute() {}, addEventListener() {}
  }]));
  const calls = [], historyUpdates = [];
  runInNewContext(clientSource, {
    document: { getElementById: id => nodes.get(id), title: "" },
    location: { hash: "#token=" + "b".repeat(64), pathname: "/newsletter/confirm" },
    history: { state: null, replaceState(...args) { historyUpdates.push(args); } },
    fetch: async (...args) => { calls.push(args); return result; }, URLSearchParams, AbortSignal
  });
  await new Promise(resolve => setImmediate(resolve));
  return { nodes, calls, historyUpdates };
}

test("the browser shows the exact success text only after the API confirms", async () => {
  const view = await client(ok({ ok: true }));
  assert.equal(view.calls[0][0], "/api/newsletter/confirm");
  assert.equal(view.calls[0][1].method, "POST");
  assert.equal(view.nodes.get("subscription-heading").textContent, "You're subscribed.");
  assert.equal(view.nodes.get("subscription-note").textContent, "You may close this window.");
  assert.equal(view.nodes.get("subscription-check").hidden, false);
  assert.equal(view.nodes.get("subscription-retry").hidden, true);
  assert.equal(view.historyUpdates[0][2], "/newsletter/confirm");
});

test("a failed confirmation never shows a success check", async () => {
  const view = await client(ok({ code: "service_unavailable" }, 503));
  assert.equal(view.nodes.get("subscription-check").hidden, true);
  assert.notEqual(view.nodes.get("subscription-heading").textContent, "You're subscribed.");
  assert.equal(view.nodes.get("subscription-retry").hidden, false);
});

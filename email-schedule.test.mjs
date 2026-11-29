import test from "node:test";

import assert from "node:assert/strict";

import { parse } from "jsonc-parser";

import { addEmailSchedule } from "../scripts/setup-email-retries.mjs";

test("adding the retry schedule preserves other configuration and local values", () => {
  const source = "{\n  \"name\": \"coaching\",\n  \"vars\": { \"local_setting\": \"local-test\", \"endpoint\": \"https://test.invalid/path//value\" },\n  \"d1_databases\": [{ \"binding\": \"ANALYTICS_DB\", \"database_id\": \"test-database\" }],\n}\n";
  const original = parse(source);
  const updated = parse(addEmailSchedule(source));
  assert.deepEqual(updated, {
    ...original,
    triggers: {
      crons: [ "*/5 * * * *" ]
    }
  });
});

test("existing schedules and trigger settings survive and repeated setup makes no changes", () => {
  const source = JSON.stringify({
    name: "coaching",
    triggers: {
      crons: [ "0 8 * * *" ],
      other: "unchanged"
    }
  });
  const updated = addEmailSchedule(source);
  assert.deepEqual(parse(updated).triggers, {
    crons: [ "0 8 * * *", "*/5 * * * *" ],
    other: "unchanged"
  });
  assert.equal(addEmailSchedule(updated), updated);
});

test("invalid configurations are rejected rather than replaced", () => {
  for (const source of [ "", "{", "[]", "{\"triggers\":false}", "{\"triggers\":{\"crons\":\"0 8 * * *\"}}" ]) assert.throws(() => addEmailSchedule(source), /Invalid/);
});

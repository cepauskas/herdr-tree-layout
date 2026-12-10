import { test } from "node:test";
import assert from "node:assert/strict";
import { Activity } from "../activity.js";

test("fills from the right", () => {
  const a = new Activity(20);
  for (let i = 0; i < 3; i++) a.sample({ x: "working" });
  const b = a.bars("x");
  assert.equal(b.length, 20);
  assert.deepEqual(b.slice(0, 17), Array(17).fill(null));
  assert.deepEqual(b.slice(17), ["working", "working", "working"]);
});

test("caps at size", () => {
  const a = new Activity(20);
  for (let i = 0; i < 5; i++) a.sample({ x: "idle" });
  for (let i = 0; i < 20; i++) a.sample({ x: "working" });
  assert.deepEqual(a.bars("x"), Array(20).fill("working"));
});

test("merged picks urgent", () => {
  const a = new Activity(20);
  a.sample({ a: "working", b: "blocked" });
  assert.equal(a.merged(["a", "b"]).at(-1), "blocked");
});

test("gone addresses are dropped", () => {
  const a = new Activity(20);
  a.sample({ x: "working" });
  for (let i = 0; i < 20; i++) a.sample({});
  assert.deepEqual(a.bars("x"), Array(20).fill(null));
  assert.equal(a.size(), 0);
});

test("active", () => {
  const a = new Activity(20);
  a.sample({ x: "idle", y: "blocked" });
  assert.equal(a.active("x"), false);
  assert.equal(a.active("y"), true);
  assert.equal(a.active("nobody"), false);
});

test("buckets grade by share active", async () => {
  const { buckets } = await import("../activity.js");
  const b = buckets([null, null, null, "working", "idle", "idle", "working", "working", "blocked"], 3);
  assert.deepEqual(b, [null, { level: 1 / 3, blocked: false }, { level: 1, blocked: true }]);
});

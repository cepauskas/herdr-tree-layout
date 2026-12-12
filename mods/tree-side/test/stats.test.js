import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStats } from "../stats.js";

test("parses every field into percents, watts and degrees", () => {
  assert.deepEqual(parseStats("cpu=23 gpu=27 ram=82 ssd=57 uw=16400000 mc=47200\n"),
    { cpu: 23, gpu: 27, ram: 82, ssd: 57, watts: 16, temp: 47 });
});

test("a value the machine can't report is null", () => {
  assert.deepEqual(parseStats("cpu=5 gpu= ram=40 ssd=12 uw= mc="),
    { cpu: 5, gpu: null, ram: 40, ssd: 12, watts: null, temp: null });
});

test("reads the last line, ignoring login noise before it", () => {
  assert.equal(parseStats("welcome\ncpu=1 gpu=2 ram=3 ssd=4 uw=0 mc=0").cpu, 1);
});

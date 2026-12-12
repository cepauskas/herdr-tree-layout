import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStats } from "../stats.js";

test("parses every field into percents, battery and degrees", () => {
  assert.deepEqual(parseStats("cpu=23 gpu=27 ram=82 ssd=57 bat=83 bs=Charging mc=47200\n"),
    { cpu: 23, gpu: 27, ram: 82, ssd: 57, battery: 83, charging: true, temp: 47 });
});

test("a value the machine can't report is null", () => {
  assert.deepEqual(parseStats("cpu=5 gpu= ram=40 ssd=12 bat= bs= mc="),
    { cpu: 5, gpu: null, ram: 40, ssd: 12, battery: null, charging: false, temp: null });
});

test("reads the last line, ignoring login noise before it", () => {
  assert.equal(parseStats("welcome\ncpu=1 gpu=2 ram=3 ssd=4 bat=0 bs= mc=0").cpu, 1);
});

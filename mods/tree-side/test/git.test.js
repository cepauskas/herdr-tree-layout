import { test } from "node:test";
import assert from "node:assert/strict";
import { gitInfo } from "../git.js";

const fake = (answers, calls = []) => async (cmd, args, opts) => {
  calls.push({ cmd, args, opts });
  const r = answers[args.join(" ")];
  if (r instanceof Error) throw r;
  return r ?? { code: 0, stdout: "", stderr: "" };
};
const ok = stdout => ({ code: 0, stdout, stderr: "" });
const no = { code: 128, stdout: "", stderr: "fatal" };

const IN = "rev-parse --is-inside-work-tree";
const BR = "symbolic-ref -q --short HEAD";
const AB = "rev-list --left-right --count HEAD...@{upstream}";
const DS = "diff --shortstat HEAD";

test("parses branch and counts", async () => {
  const calls = [];
  const g = await gitInfo(fake({ [IN]: ok("true\n"), [BR]: ok("main\n"), [AB]: ok("2\t1\n"),
    [DS]: ok(" 3 files changed, 12 insertions(+), 4 deletions(-)\n") }, calls), "/repo", "box");
  assert.deepEqual(g, { branch: "main", ahead: 2, behind: 1, added: 12, removed: 4 });
  assert.ok(calls.every(c => c.cmd === "git" && c.opts.cwd === "/repo" && c.opts.on === "box"));
});

test("no upstream", async () => {
  const g = await gitInfo(fake({ [IN]: ok("true\n"), [BR]: ok("dev\n"), [AB]: no }), "/r", null);
  assert.equal(g.ahead, 0);
  assert.equal(g.behind, 0);
});

test("detached head", async () => {
  const g = await gitInfo(fake({ [IN]: ok("true\n"), [BR]: { code: 1, stdout: "", stderr: "" } }), "/r", null);
  assert.equal(g.branch, "(detached)");
});

test("only insertions", async () => {
  const g = await gitInfo(fake({ [IN]: ok("true\n"), [BR]: ok("main\n"), [DS]: ok(" 1 file changed, 5 insertions(+)\n") }), "/r", null);
  assert.equal(g.added, 5);
  assert.equal(g.removed, 0);
});

test("not a repo", async () => {
  assert.equal(await gitInfo(fake({ [IN]: no }), "/home", null), null);
});

test("exec throws", async () => {
  assert.equal(await gitInfo(fake({ [IN]: new Error("away") }), "/r", "box"), null);
});

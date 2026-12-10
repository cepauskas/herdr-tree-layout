// A folder's git state: branch, ahead/behind its upstream, uncommitted +/- lines.
// `exec` is Herdr's (injected so Node can test this). Never throws: null = no repo or can't ask.

const count = (text, word) => Number(new RegExp(`(\\d+) ${word}`).exec(text)?.[1] ?? 0);

export async function gitInfo(exec, cwd, on) {
  const git = args => exec("git", args, { cwd, on });
  try {
    if ((await git(["rev-parse", "--is-inside-work-tree"])).code !== 0) return null;
    const [branch, counts, diff] = await Promise.all([
      git(["symbolic-ref", "-q", "--short", "HEAD"]),
      git(["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]),
      git(["diff", "--shortstat", "HEAD"]),
    ]);
    const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
    return {
      branch: branch.code === 0 ? branch.stdout.trim() : "(detached)",
      ahead: ahead || 0, behind: behind || 0,
      added: diff.code === 0 ? count(diff.stdout, "insertion") : 0,
      removed: diff.code === 0 ? count(diff.stdout, "deletion") : 0,
    };
  } catch {
    return null;
  }
}

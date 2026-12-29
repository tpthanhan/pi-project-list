// Worktrees against real repositories in a temporary folder: a new branch, an existing one, one a remote has, a project
// in a subfolder, and what is refused.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { addWorktree, currentBranch, type RunGit, readRepository } from "../git-worktrees.ts";

const run: RunGit = (args, cwd) =>
	new Promise((resolve, reject) => {
		execFile("git", args, { cwd, env: { ...process.env, LC_ALL: "C" } }, (error, stdout, stderr) => {
			if (error !== null && typeof error.code !== "number") reject(error);
			else resolve({ exitCode: Number(error?.code ?? 0), stdout, stderr });
		});
	});

let root: string;
let shop: string;
const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], {
		cwd,
		stdio: "pipe",
	}).toString();

beforeEach(() => {
	root = realpathSync.native(mkdtempSync(join(tmpdir(), "worktrees-")));
	shop = join(root, "shop");
	mkdirSync(join(shop, "web"), { recursive: true });
	git(shop, "init", "-q", "-b", "main");
	writeFileSync(join(shop, "web", "a.txt"), "a");
	git(shop, "add", ".");
	git(shop, "commit", "-q", "-m", "first");
	git(shop, "branch", "old");
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

it("makes a new branch's worktree beside the repository and lists it", async () => {
	const folder = await addWorktree(run, shop, { branch: "feat/login", from: "main" });
	assert.ok(folder.endsWith("/worktrees/shop/feat-login"), folder);
	assert.ok(existsSync(join(folder, "web", "a.txt")));
	const read = await readRepository(run, shop);
	assert.ok(read.kind === "repository");
	assert.equal(read.current, "main");
	assert.deepEqual([...read.local].sort(), ["feat/login", "main", "old"]);
	assert.deepEqual(
		read.worktrees.map(({ branch }) => branch),
		["feat/login"],
	);
	// Asked from inside a worktree, a new one still goes beside the main repository.
	const second = await addWorktree(run, folder, { branch: "second", from: null });
	assert.ok(second.endsWith("/worktrees/shop/second"), second);
});

it("checks out an existing branch, and tracks one only the remote has", async () => {
	const old = await addWorktree(run, shop, { branch: "old", from: null });
	assert.equal(git(old, "branch", "--show-current").trim(), "old");
	const clone = join(root, "clone");
	git(root, "clone", "-q", shop, clone);
	const tracked = await addWorktree(run, clone, { branch: "old", from: "main" });
	assert.equal(git(tracked, "rev-parse", "--abbrev-ref", "@{u}").trim(), "origin/old");
});

it("answers the project's own subfolder where the branch has it", async () => {
	const folder = await addWorktree(run, join(shop, "web"), { branch: "sub", from: null });
	assert.ok(folder.endsWith("/worktrees/shop/sub/web"), folder);
});

it("names the branch checked out, the commit where none is, and nothing outside a repository", async () => {
	assert.equal(await currentBranch(run, join(shop, "web")), "main");
	git(shop, "checkout", "-q", "--detach");
	assert.equal(await currentBranch(run, shop), git(shop, "rev-parse", "--short", "HEAD").trim());
	assert.equal(await currentBranch(run, root), null);
});

it("refuses a branch in use, a bad name and an unknown start, making nothing", async () => {
	await assert.rejects(addWorktree(run, shop, { branch: "main", from: null }), /already/);
	await assert.rejects(addWorktree(run, shop, { branch: "--force", from: null }), /not a valid branch name/);
	await assert.rejects(addWorktree(run, shop, { branch: "a..b", from: null }), /not a valid branch name/);
	await assert.rejects(addWorktree(run, shop, { branch: "x", from: "--orphan" }), /no branch/);
	assert.ok(!existsSync(join(root, "worktrees")));
});

it("tells a folder in no repository and one with no commits apart", async () => {
	const plain = join(root, "plain");
	mkdirSync(plain);
	assert.deepEqual(await readRepository(run, plain), { kind: "none" });
	git(plain, "init", "-q");
	assert.equal((await readRepository(run, plain)).kind, "no-commits");
});

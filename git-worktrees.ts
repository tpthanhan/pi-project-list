// Git's side of worktrees, over a `run` that executes git on the project's machine: what a repository has, and a new
// worktree. A worktree goes beside its repository, in `worktrees/<repository>/<branch>`. Nothing here removes one.

import { baseName, parentOf, worktreeFolderName } from "./projects.ts";

/** Runs `git <args>` in `cwd` and answers how it ended; it throws only where git can't run at all. */
export type RunGit = (args: readonly string[], cwd: string) => Promise<GitResult>;

/** How a git command ended. */
export type GitResult = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

/** A worktree on disk: its folder and its branch (`null`: none checked out). */
export type DiskWorktree = { readonly path: string; readonly branch: string | null };

/** What the sheet needs of a repository. */
export type Repository = {
	readonly kind: "repository";
	/** The repository's main folder. */
	readonly main: string;
	/** The folder new worktrees go in. */
	readonly into: string;
	/** The branch checked out in the project's folder. */
	readonly current: string | null;
	/** Branches, the latest commit first: local ones by name, remote ones as `origin/name`. */
	readonly local: string[];
	readonly remote: string[];
	/** Its worktrees but the main one. */
	readonly worktrees: DiskWorktree[];
};

/** A folder in no repository, or in one with no commit yet. */
export type NoRepository = { readonly kind: "none" } | { readonly kind: "no-commits"; readonly main: string };

/** Git refused: its own words. */
export class GitRefusal extends Error {}

/** What the repository holding `folder` has. */
export async function readRepository(run: RunGit, folder: string): Promise<Repository | NoRepository> {
	const top = await run(["rev-parse", "--show-toplevel"], folder);
	if (top.exitCode !== 0) {
		if (/not a git repository/i.test(top.stderr)) return { kind: "none" };
		throw refusal(top);
	}
	const listed = worktreesOf(await must(run, ["worktree", "list", "--porcelain"], folder));
	const main = listed[0]?.path ?? top.stdout.trim();
	if ((await run(["rev-parse", "--verify", "--quiet", "HEAD"], folder)).exitCode !== 0)
		return { kind: "no-commits", main };
	const head = await run(["symbolic-ref", "--quiet", "--short", "HEAD"], folder);
	const refs = await must(
		run,
		["for-each-ref", "--sort=-committerdate", "--format=%(refname)", "refs/heads", "refs/remotes"],
		folder,
	);
	const names = refs.split("\n").map((line) => line.trim());
	const under = (prefix: string) =>
		names.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length));
	return {
		kind: "repository",
		main,
		into: `${(parentOf(main) ?? main).replace(/[\\/]$/, "")}/worktrees/${baseName(main)}`,
		current: head.exitCode === 0 ? head.stdout.trim() : null,
		local: under("refs/heads/"),
		remote: under("refs/remotes/").filter((name) => !name.endsWith("/HEAD")),
		worktrees: listed.slice(1),
	};
}

/** The branch checked out in `folder`, the short commit where none is, or `null` in no repository. */
export async function currentBranch(run: RunGit, folder: string): Promise<string | null> {
	const branch = await run(["branch", "--show-current"], folder);
	if (branch.exitCode !== 0) return null;
	const name = branch.stdout.trim();
	if (name !== "") return name;
	const commit = await run(["rev-parse", "--short", "HEAD"], folder);
	return commit.exitCode === 0 ? commit.stdout.trim() : null;
}

/**
 * Makes a worktree of the repository holding `folder` for `branch`: an existing branch checked out, one only a remote
 * has tracked, else a new one from `from` (a branch as `Repository` names it; `null`: what the project has checked
 * out). Answers the folder to work in: the project's own folder inside the worktree where the branch has it.
 */
export async function addWorktree(
	run: RunGit,
	folder: string,
	{ branch, from }: { readonly branch: string; readonly from: string | null },
): Promise<string> {
	const repository = await readRepository(run, folder);
	if (repository.kind !== "repository") throw new GitRefusal("the folder has no repository with commits");
	const checked = await run(["check-ref-format", "--branch", branch], folder);
	// `--branch` also expands `@{-1}`: only a name that stays itself is one.
	if (checked.exitCode !== 0 || checked.stdout.trim() !== branch || branch.startsWith("-"))
		throw new GitRefusal(`'${branch}' is not a valid branch name`);
	const path = `${repository.into}/${worktreeFolderName(branch)}`;
	const upstream = `origin/${branch}`;
	if (repository.local.includes(branch)) await must(run, ["worktree", "add", "--", path, branch], folder);
	else if (repository.remote.includes(upstream))
		await must(run, ["worktree", "add", "--track", "-b", branch, "--", path, `refs/remotes/${upstream}`], folder);
	else await must(run, ["worktree", "add", "--no-track", "-b", branch, "--", path, startOf(repository, from)], folder);
	const prefix = (await must(run, ["rev-parse", "--show-prefix"], folder)).trim().replace(/\/$/, "");
	if (prefix === "") return path;
	const has = await run(["cat-file", "-e", `HEAD:${prefix}`], path);
	return has.exitCode === 0 ? `${path}/${prefix}` : path;
}

/** The full ref a new branch starts from; only a branch the repository has. */
function startOf({ local, remote }: Repository, from: string | null): string {
	if (from === null) return "HEAD";
	if (local.includes(from)) return `refs/heads/${from}`;
	if (remote.includes(from)) return `refs/remotes/${from}`;
	throw new GitRefusal(`there is no branch '${from}'`);
}

/** The worktrees `git worktree list --porcelain` names, the main one first; one whose folder is gone is left out. */
function worktreesOf(porcelain: string): readonly DiskWorktree[] {
	return porcelain
		.split(/\r?\n\r?\n/)
		.map((block) => block.split(/\r?\n/))
		.flatMap((lines, at) => {
			const value = (key: string) => lines.find((line) => line.startsWith(`${key} `))?.slice(key.length + 1);
			const path = value("worktree");
			const gone = at > 0 && lines.some((line) => line === "prunable" || line.startsWith("prunable "));
			if (path === undefined || gone) return [];
			return [{ path, branch: value("branch")?.replace(/^refs\/heads\//, "") ?? null }];
		});
}

async function must(run: RunGit, args: readonly string[], cwd: string): Promise<string> {
	const result = await run(args, cwd);
	if (result.exitCode !== 0) throw refusal(result);
	return result.stdout;
}

/** Git's words for a failure: its `fatal:` or `error:` line, else its last. */
function refusal({ stderr, exitCode }: GitResult): GitRefusal {
	const lines = stderr.split(/\r?\n/).filter((line) => line.trim() !== "");
	const line = lines.find((each) => /^(fatal|error):/.test(each)) ?? lines.at(-1) ?? `exit code ${exitCode}`;
	return new GitRefusal(line.replace(/^(fatal|error):\s*/, ""));
}

// The server facet: runs git for `Worktrees` on the project's machine, without a shell.

import { allow, constant, defineFacet, deny, invalid } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeAccess } from "@earendil-works/pi-roam/v1/server/files";
import { Worktrees } from "./contract.ts";
import { addWorktree, currentBranch, GitRefusal, type RunGit, readRepository } from "./git-worktrees.ts";
import { messages } from "./messages.ts";

/** Checking out a big repository takes minutes; anything else ends long before. */
const TIMEOUT_MS = 10 * 60 * 1000;
const STDERR_MAX = 16 * 1024;
/** Tens of thousands of branches; past it the command is refused rather than read in part. */
const STDOUT_MAX = 4 * 1024 * 1024;

export default defineFacet((host) => {
	host.serve(
		Worktrees,
		({ workspace, machine, folder }, _principal, _admitted, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const git = async <T>(work: (run: RunGit) => Promise<T>, context: Parameters<typeof reachMachine>[4]) => {
				const reached = await reachMachine(things, keep.value, workspace, machine, context);
				if (reached === undefined)
					throw invalid("args", "project-list: machine not reached", { message: messages.message("noMachine") });
				const run: RunGit = async (args, cwd) => {
					let stdout = "";
					let stderr = "";
					const result = await reached.env.exec(
						["git", ...args],
						{
							cwd,
							timeout: TIMEOUT_MS,
							// English words, for telling "not a git repository"; never a prompt nobody sees.
							env: { LC_ALL: "C", GIT_TERMINAL_PROMPT: "0" },
							onOutput: (text, _context, info) => {
								if (info.stream === "stderr") stderr = (stderr + text).slice(0, STDERR_MAX);
								else if (stdout.length <= STDOUT_MAX) stdout += text;
							},
						},
						context,
					);
					if (!result.ok)
						throw new GitRefusal(
							result.error.code === "spawn_error" ? "git could not start on this machine" : result.error.message,
						);
					if (stdout.length > STDOUT_MAX) throw new GitRefusal("the repository lists too much to read");
					return { exitCode: result.value.exitCode, stdout, stderr };
				};
				try {
					return await work(run);
				} catch (error) {
					if (!(error instanceof GitRefusal)) throw error;
					throw invalid("args", `git: ${error.message}`, { message: messages.message("gitSaid", error.message) });
				}
			};
			return {
				read: (_args, context) => git((run) => readRepository(run, folder), context),
				branch: (_args, context) => git(async (run) => ({ branch: await currentBranch(run, folder) }), context),
				add: (args, context) => git(async (run) => ({ folder: await addWorktree(run, folder, args) }), context),
			};
		},
		{
			admit: (params, principal, self) => {
				const caller = callerOfPrincipal(principal);
				// Agents run git themselves.
				if (caller.kind !== "person") return constant(deny("project-list: worktrees are for people"));
				return self.derive([placeAccess(params, caller, self)], ([access]) =>
					access.kind === "use"
						? allow({})
						: access.kind === "none"
							? deny(access.denial.text, access.denial.message)
							: deny("project-list: Use on the machine is needed", messages.message("needsUse")),
				);
			},
		},
	);
});

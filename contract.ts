// The page's way to git: the worktrees of the repository a project's folder is in, on the project's machine.

import { arr, lit, method, nullable, obj, Server, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath } from "@earendil-works/pi-roam/v1/files";
import { projectListPlugin } from "./plugin.ts";

/** What the folder's repository has (`Repository` and `NoRepository`, git-worktrees.ts). */
export const RepositoryRead = union([
	obj({ kind: lit("none") }),
	obj({ kind: lit("no-commits"), main: str() }),
	obj({
		kind: lit("repository"),
		main: str(),
		into: str(),
		current: nullable(str()),
		local: arr(str()),
		remote: arr(str()),
		worktrees: arr(obj({ path: str(), branch: nullable(str()) })),
	}),
]);

/** Folder `folder`'s repository on `machine`, for a person with Use on it at `workspace` (who may run git there anyway). */
export const Worktrees = projectListPlugin.remote("worktrees", {
	version: 1,
	params: { workspace: WorkspaceId, machine: str<MachineId>({ min: 1, max: 200 }), folder: FilePath },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		read: method(obj({}), RepositoryRead),
		/** What the folder has checked out (`currentBranch`). */
		branch: method(obj({}), obj({ branch: nullable(str()) })),
		/** Makes a worktree for `branch` (see `addWorktree`), answering the folder to work in. */
		add: method(
			obj({ branch: str({ min: 1, max: 200 }), from: nullable(str({ max: 300 })) }),
			obj({ folder: str() }),
		),
	},
});

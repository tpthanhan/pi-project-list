// The list's rules as plain functions: which projects show, in what order, and which folder each one is in.

import { compareNames, matchesWords, type WorkspaceId } from "@earendil-works/pi-roam/v1";

/** What a project's sessions must be doing for it to show. */
export type Activity = "any" | "working" | "attention" | "week" | "empty";

/** The filters kept between visits; the name typed is not one of them. */
export type Filters = {
	readonly activity: Activity;
	/** The root folder's key (`folderKey`), or `null` for every root. */
	readonly root: string | null;
	readonly sort: "name" | "recent";
};

/** Every project, by name. */
export const NO_FILTERS: Filters = { activity: "any", root: null, sort: "name" };

/** What the sessions below one project amount to. */
export type ProjectActivity = {
	readonly sessions: number;
	readonly working: boolean;
	readonly attention: boolean;
	readonly lastActive: number;
};

/** What a session's row says of it: where it is and what it is doing. */
export type SessionActivityRow = {
	readonly path: readonly { readonly workspace: WorkspaceId }[];
	readonly activity?:
		| { readonly touchedAt: number; readonly attention: "failed" | "needs-you" | "none" | "working" }
		| undefined;
};

/** A project as the rules read it. */
export type ListedProject = { readonly workspace: WorkspaceId; readonly name: string };

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const IDLE: ProjectActivity = { sessions: 0, working: false, attention: false, lastActive: 0 };

/** Sums up session rows for every place on their paths, so a project finds its own by id. */
export function activityByPlace(rows: readonly SessionActivityRow[]): ReadonlyMap<WorkspaceId, ProjectActivity> {
	const byPlace = new Map<WorkspaceId, ProjectActivity>();
	for (const { path, activity } of rows)
		for (const { workspace } of path.slice(0, -1)) {
			const before = byPlace.get(workspace) ?? IDLE;
			byPlace.set(workspace, {
				sessions: before.sessions + 1,
				working: before.working || activity?.attention === "working",
				attention: before.attention || activity?.attention === "failed" || activity?.attention === "needs-you",
				lastActive: Math.max(before.lastActive, activity?.touchedAt ?? 0),
			});
		}
	return byPlace;
}

/** What the filters read beside the projects; a map is `undefined` while no filter needs it. */
export type Known = {
	readonly activity: ReadonlyMap<WorkspaceId, ProjectActivity> | undefined;
	readonly folders: ReadonlyMap<WorkspaceId, string | null>;
	readonly now: number;
};

/** The projects that pass the name typed and the filters, in the chosen order. */
export function shownProjects<T extends ListedProject>(
	projects: readonly T[],
	query: string,
	filters: Filters,
	{ activity, folders, now }: Known,
): readonly T[] {
	const words = query.trim();
	const doing = (project: ListedProject) => activity?.get(project.workspace) ?? IDLE;
	const shown = projects.filter((project) => {
		if (!matchesName(project.name, words)) return false;
		if (filters.root !== null) {
			const folder = folders.get(project.workspace);
			const root = typeof folder === "string" ? parentOf(folder) : undefined;
			if (root === undefined || folderKey(root) !== filters.root) return false;
		}
		return passes(filters.activity, doing(project), now);
	});
	return shown.sort((a, b) =>
		filters.sort === "recent" ? doing(b).lastActive - doing(a).lastActive || compareNames(a, b) : compareNames(a, b),
	);
}

/** Whether a project whose sessions amount to `doing` passes the activity filter. */
function passes(wanted: Activity, doing: ProjectActivity, now: number): boolean {
	switch (wanted) {
		case "any":
			return true;
		case "working":
			return doing.working;
		case "attention":
			return doing.attention;
		case "week":
			return doing.lastActive >= now - WEEK_MS;
		case "empty":
			return doing.sessions === 0;
	}
}

/** Whether `name` holds `query` anywhere (folder names are often one long word), or each word of it starts one. */
export function matchesName(name: string, query: string): boolean {
	return query === "" || name.toLowerCase().includes(query.toLowerCase()) || matchesWords(name, query);
}

/** One root folder that projects are in. */
export type RootFolder = { readonly key: string; readonly path: string; readonly count: number };

/** The folders the projects are in, by path. */
export function rootsOf(folders: Iterable<string | null>): readonly RootFolder[] {
	const roots = new Map<string, RootFolder>();
	for (const folder of folders) {
		const path = folder === null ? undefined : parentOf(folder);
		if (path === undefined) continue;
		const key = folderKey(path);
		const before = roots.get(key);
		roots.set(key, { key, path: before?.path ?? path, count: (before?.count ?? 0) + 1 });
	}
	return [...roots.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** The folder `path` is in; `undefined` at the top of a disk. */
export function parentOf(path: string): string | undefined {
	const trimmed = path.replace(/[\\/]+$/, "");
	const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
	if (cut < 0) return undefined;
	const parent = trimmed.slice(0, cut);
	return parent === "" || /^[A-Za-z]:$/.test(parent) ? trimmed.slice(0, cut + 1) : parent;
}

/** One spelling per folder: Windows paths ignore case and take either slash. */
export function folderKey(path: string): string {
	const windows = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
	const plain = windows ? path.replaceAll("\\", "/").toLowerCase() : path;
	return plain.length > 1 ? plain.replace(/\/+$/, "") : plain;
}

/** The last part of a path: a folder's own name. */
export function baseName(path: string): string {
	return (
		path
			.replace(/[\\/]+$/, "")
			.split(/[\\/]/)
			.at(-1) ?? path
	);
}

/** The folder name of branch `branch`'s worktree: `feat/login` is `feat-login`. */
export function worktreeFolderName(branch: string): string {
	return branch.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "") || "worktree";
}

/** Whether folder `folder` is `parent` or inside it. */
export function isInside(folder: string, parent: string): boolean {
	const [inner, outer] = [folderKey(folder), folderKey(parent)];
	return inner === outer || inner.startsWith(`${outer}/`);
}

/** The worktrees of a project in `own` that are neither its own folder nor one of `placed`, the folders of places. */
export function unplacedWorktrees<T extends { readonly path: string }>(
	worktrees: readonly T[],
	own: string,
	placed: readonly (string | null)[],
): readonly T[] {
	return worktrees.filter(
		({ path }) => !isInside(own, path) && !placed.some((folder) => folder !== null && isInside(folder, path)),
	);
}

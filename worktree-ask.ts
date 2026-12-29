// A row menu's New worktree… reaches the sheet through here: a menu item's `run` is no component, and the sheet is
// drawn by the Projects group, mounted as long as the panel is.

import { Project } from "@earendil-works/pi-roam/v1/coding";
import { CallSplitIcon } from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "./messages.ts";
import { projectListPlugin } from "./plugin.ts";

/** A project's row. */
export type PlaceRow = Extract<RailRow, { readonly kind: "workspace" }>;

let asked: PlaceRow | undefined;
const listeners = new Set<() => void>();

/** Calls `listener` at each ask, until the returned function is called. */
export function followAsks(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** The project asked for, once. */
export function takeAsk(): PlaceRow | undefined {
	const row = asked;
	asked = undefined;
	return row;
}

/** Whether `row` is a project. */
export function isProject(row: RailRow): row is PlaceRow {
	return row.kind === "workspace" && row.workspaceKind === Project.name;
}

/** New worktree… on the projects the Projects group lists: right below the root, so not on a worktree itself. */
export const NEW_WORKTREE: RailAction = {
	id: projectListPlugin.id("new-worktree"),
	title: messages.message("newWorktree"),
	order: 25,
	icon: CallSplitIcon,
	appliesTo: (row) => isProject(row) && row.presence.kind === "present" && row.path.length === 2,
	run: async (row) => {
		if (!isProject(row)) return;
		asked = row;
		// The menu closes first: on a phone it is a sheet of its own.
		setTimeout(() => {
			for (const listener of listeners) listener();
		}, 0);
	},
};

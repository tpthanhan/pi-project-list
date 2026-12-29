// A project row's end: the branch checked out in its folder, or the short commit where none is. It is read when the row
// shows, when the window gets the focus back and every half minute while the page is visible, so a switch made in a
// terminal or by an agent shows soon. Nothing where there is no repository, no folder or no Use on the machine: a row
// is no place for those refusals (the New worktree sheet says them).

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo, useState } from "react";
import { Worktrees } from "./contract.ts";
import { useVisibleRead } from "./use-visible-read.ts";

const EVERY_MS = 30_000;
const NO_READ = [] as const;

/** The row's branch (see the file's head). */
export function BranchLine({ row }: { readonly row: RailRow }) {
	const nearest = useNearestDefaults(row.workspace);
	const own = nearest.kind === "ready" && nearest.home === row.workspace ? nearest.defaults?.location : null;
	if (own?.kind !== "folder") return null;
	const { machine, folder } = own.location;
	return <BranchOf key={`${machine}~${folder}`} location={own.location} project={row.workspace} />;
}

function BranchOf({ project, location }: { readonly project: WorkspaceId; readonly location: Location }) {
	const git = useHeld(Worktrees, { workspace: project, machine: location.machine, folder: location.folder }, NO_READ);
	const held = git.kind === "ready" ? git.held : undefined;
	const calls = held?.plain;
	const { overlap } = useAction(held);
	const [branch, setBranch] = useState<string | null>(null);
	const read = useMemo(
		() =>
			calls === undefined
				? undefined
				: async () => {
						const answer = await overlap((ctx) => calls.branch({}, ctx));
						// A failed read keeps the last branch: a machine out of reach for a moment changes no branch.
						if (answer.kind === "done") setBranch(answer.value.branch);
					},
		[calls, overlap],
	);
	useVisibleRead(read, EVERY_MS);
	if (branch === null) return null;
	return (
		<span data-project-branch="" title={branch}>
			{branch}
		</span>
	);
}

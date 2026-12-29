// The worktrees of an open project that are on disk but have no place here yet (made in a terminal or by another tool),
// as rows after its own. A press makes the worktree's place inside the project and opens it; until then nothing is made.

import type { Static, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { mayMake } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	CallSplitIcon,
	ErrorLine,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { type CSSProperties, useMemo, useState } from "react";
import { type RepositoryRead, Worktrees } from "./contract.ts";
import { messages } from "./messages.ts";
import { FolderReader, useProjectFolders } from "./project-folders.tsx";
import styles from "./project-list.module.css";
import { baseName, unplacedWorktrees } from "./projects.ts";
import { useVisibleRead } from "./use-visible-read.ts";

/** A worktree comes less often than a branch changes, and listing them takes git a few commands. */
const EVERY_MS = 60_000;
const NO_READ = [] as const;
const MAKES = ["makes"] as const;

type DiskWorktreesProps = {
	readonly project: WorkspaceId;
	/** The projects inside it: worktrees that have their place. */
	readonly placed: readonly WorkspaceId[];
	readonly style: CSSProperties;
};

/** The rows (see the file's head); nothing for a project with no folder of its own. */
export function DiskWorktrees(props: DiskWorktreesProps) {
	const nearest = useNearestDefaults(props.project);
	const own = nearest.kind === "ready" && nearest.home === props.project ? nearest.defaults?.location : null;
	if (own?.kind !== "folder") return null;
	const { machine, folder } = own.location;
	return <DiskRows key={`${machine}~${folder}`} {...props} location={own.location} />;
}

function DiskRows({ project, placed, style, location }: DiskWorktreesProps & { readonly location: Location }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const git = useHeld(Worktrees, { workspace: project, machine: location.machine, folder: location.folder }, NO_READ);
	const held = git.kind === "ready" ? git.held : undefined;
	const calls = held?.plain;
	const { overlap } = useAction(held);
	const [read, setRead] = useState<Static<typeof RepositoryRead>>();
	// A failed read keeps the last list, as a branch's does; the New worktree sheet says why.
	const ask = useMemo(
		() =>
			calls === undefined
				? undefined
				: async () => {
						const answer = await overlap((ctx) => calls.read({}, ctx));
						if (answer.kind === "done") setRead(answer.value);
					},
		[calls, overlap],
	);
	useVisibleRead(ask, EVERY_MS);
	const place = useWorkspace(project, MAKES);
	const make = place.kind === "ready" && mayMake(place.held.data.makes, Project) ? place.held.can.make : undefined;
	const making = useAction(place.kind === "ready" ? place.held : undefined);
	const [folders, tell] = useProjectFolders();

	const known = placed.every((id) => folders.has(id));
	const free =
		read?.kind === "repository" && known
			? unplacedWorktrees(
					read.worktrees,
					location.folder,
					placed.map((id) => folders.get(id) ?? null),
				)
			: [];
	const open = async (path: string) => {
		if (make === undefined) return;
		const input = { folder: path, machine: location.machine };
		const made = await making.run((ctx) =>
			make.makeWorkspace({ kind: Project.name, name: baseName(path), input }, ctx),
		);
		if (made.kind === "done") links.open({ kind: "workspace", workspace: made.value.workspace });
	};
	return (
		<>
			{placed.map((id) => (
				<FolderReader key={id} project={id} tell={tell} />
			))}
			{free.map(({ path, branch }) => (
				<div className={styles.item} data-disk-worktree={path} key={path} style={style}>
					<button
						className={styles.disk}
						disabled={make === undefined || making.pending}
						onClick={() => void open(path)}
						title={t("openWorktree", path)}
						type="button"
					>
						<span aria-hidden className={styles.diskIcon}>
							<CallSplitIcon />
						</span>
						<span className={styles.diskName}>{baseName(path)}</span>
						<span className={styles.diskBranch} title={branch ?? undefined}>
							{branch ?? t("noBranch")}
						</span>
					</button>
				</div>
			))}
			<ErrorLine text={making.error} />
		</>
	);
}

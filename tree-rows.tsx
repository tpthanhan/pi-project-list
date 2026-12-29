// The look both groups share: a heading that folds, and rows on tree lines. Rows are the panel's own (`RailRowView`); a
// row's fold is kept by the panel, so a project opened here is open wherever else the panel shows it.

import { Button } from "@earendil-works/elanor-react";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { CallSplitIcon, ErrorLine, KeyboardArrowDownIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RailModel, type RailRow, RailRowView } from "@earendil-works/pi-roam/v1/web/coding";
import { type CSSProperties, type ReactNode, useMemo } from "react";
import { BranchLine } from "./branch-line.tsx";
import { DiskWorktrees } from "./disk-worktrees.tsx";
import { messages } from "./messages.ts";
import styles from "./project-list.module.css";
import { isProject } from "./worktree-ask.ts";

/** A group's heading: its fold, its title and count, then `children` (its buttons). */
export function GroupHead({
	title,
	count,
	open,
	onToggle,
	children,
}: {
	readonly title: string;
	readonly count: ReactNode;
	readonly open: boolean;
	readonly onToggle: () => void;
	readonly children?: ReactNode;
}) {
	return (
		<div className={styles.head}>
			<Button aria-expanded={open} className={styles.title} hierarchy="tertiary" onClick={onToggle}>
				<span aria-hidden className={open ? styles.caret : `${styles.caret} ${styles.caretFolded}`}>
					<KeyboardArrowDownIcon />
				</span>
				<span className={styles.titleText}>{title}</span>
				<span className={styles.count}>{count}</span>
			</Button>
			{children}
		</div>
	);
}

/** Whether the reader pinned the session: the panel's Pinned group shows it then, as its tree leaves it out. */
export function isPinned(row: RailRow): boolean {
	return (
		row.kind === "workspace" && row.presence.kind === "present" && row.presence.marks["pi.coding.pinned"] === true
	);
}

/** `depth` for the panel's rows, which indent by this property; CSSProperties has no field for it. */
export function depthStyle(depth: number): CSSProperties {
	return { "--rail-depth": depth } as CSSProperties;
}

/** A row on its tree line, and what is in it while it is open. */
export function TreeRow({
	row,
	model,
	depth,
	worktree = false,
}: {
	readonly row: RailRow;
	readonly model: RailModel;
	readonly depth: number;
	/** A project inside a project: a worktree's place, drawn with a branch. */
	readonly worktree?: boolean;
}) {
	const project = isProject(row);
	const drawn = useMemo(() => (project ? withBranch(model, worktree) : model), [project, worktree, model]);
	const opening = model.state.useOpening(row.workspace);
	const open = row.kind === "workspace" && model.folds(row) && opening !== "folded";
	return (
		<div className={styles.item} style={depthStyle(depth)}>
			<RailRowView model={drawn} row={row} />
			{!open ? null : row.workspaceKind === SessionWorkspace.name ? (
				<Things depth={depth + 1} model={model} row={row} />
			) : (
				<Inside depth={depth + 1} model={model} row={row} />
			)}
		</div>
	);
}

/** `model` drawing a project's row with its branch at the end, a worktree's with a branch icon too. */
function withBranch(model: RailModel, worktree: boolean): RailModel {
	return {
		...model,
		look: (row) => {
			const look = model.look(row);
			return {
				...look,
				line: BranchLine,
				icon: worktree ? { kind: "kind", component: CallSplitIcon } : look.icon,
			};
		},
	};
}

type InsideProps = { readonly row: RailRow; readonly model: RailModel; readonly depth: number };

/** What an open place holds: its things, its sessions but the pinned ones, its places. */
function Inside({ row, model, depth }: InsideProps) {
	const { t } = useMessages(messages);
	const answer = model.source.useRowLevel(row.workspace, row.path);
	const held = answer.kind === "ready" ? answer.value : undefined;
	const level = useMemo(() => (held === undefined ? undefined : model.level(held)), [model, held]);
	if (answer.kind === "failed") return <ErrorLine text={answer.error} />;
	if (answer.kind === "unavailable")
		return (
			<p className={styles.note} style={depthStyle(depth)}>
				{answer.why ?? t("notAvailable")}
			</p>
		);
	if (level === undefined || held?.children === undefined) return null;
	const rows = [...level.sessions.filter((each) => !isPinned(each)), ...level.places];
	return (
		<>
			{model.thingsShown === "none" ? null : <Things depth={depth} model={model} row={row} />}
			{rows.map((each) => (
				<TreeRow
					depth={depth}
					key={each.workspace}
					model={model}
					row={each}
					worktree={isProject(row) && isProject(each)}
				/>
			))}
			{level.sessions.length + level.places.length === 0 ? (
				<p className={styles.note} style={depthStyle(depth)}>
					{t("empty")}
				</p>
			) : null}
			{isProject(row) && row.path.length === 2 ? (
				<DiskWorktrees
					placed={level.places.filter(isProject).map((each) => each.workspace)}
					project={row.workspace}
					style={depthStyle(depth)}
				/>
			) : null}
		</>
	);
}

/** The things living in an open place or session, as the panel's Things switch asks: documents and boards, or all. */
function Things({ row, model, depth }: InsideProps) {
	const listed = model.source.useThings(row.workspace);
	const grouping = model.source.useGrouping();
	const session = row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
	const things = (session ? model.sessionThings : model.things)(row.workspace, row.path, listed, grouping);
	if (things.kind === "failed") return <ErrorLine text={things.error} />;
	if (things.kind === "loading") return null;
	const others = model.thingsShown === "all" ? things.here.flatMap((group) => group.rows) : [];
	return [...things.content, ...others].map((thing) => (
		<div className={styles.item} key={thing.thing} style={depthStyle(depth)}>
			<RailRowView model={model} row={thing} />
		</div>
	));
}

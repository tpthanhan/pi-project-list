// The New worktree sheet of one project: a branch, where it starts and the folder it gets; and the repository's
// worktrees already on disk that have no place here yet. A worktree's place is a project inside its project, so its
// sessions work in its folder, and it stays usable without this plugin.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { type Context, mayMake, type Static, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	InputRow,
	PickRow,
	RowList,
	SheetFrame,
	TextRow,
	useAction,
	useHeld,
	useMessages,
	useSheet,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useCallback, useEffect, useState } from "react";
import { type RepositoryRead, Worktrees } from "./contract.ts";
import { messages } from "./messages.ts";
import { FolderReader, useProjectFolders } from "./project-folders.tsx";
import styles from "./project-list.module.css";
import { baseName, isInside, worktreeFolderName } from "./projects.ts";
import { followAsks, type PlaceRow, takeAsk } from "./worktree-ask.ts";

const SHEET = "new-worktree";
const PLACE = ["makes", "children"] as const;
const NO_READ = [] as const;
/** "Start from" offers the branches with the latest commits; a longer menu can't be read. */
const STARTS = 100;

/** Opens the sheet when a row's menu asks; `onAdded` once a project got a worktree. */
export function WorktreeAsks({ onAdded }: { readonly onAdded: (project: WorkspaceId) => void }) {
	const sheet = useSheet();
	const [row, setRow] = useState<PlaceRow>();
	const { open } = sheet;
	useEffect(
		() =>
			followAsks(() => {
				const next = takeAsk();
				if (next === undefined) return;
				setRow(next);
				open(SHEET);
			}),
		[open],
	);
	if (row === undefined || !sheet.isOpen(SHEET)) return null;
	return <WorktreeSheet key={row.workspace} onAdded={onAdded} onClose={sheet.close} project={row} />;
}

type SheetProps = {
	readonly project: PlaceRow;
	readonly onAdded: (project: WorkspaceId) => void;
	readonly onClose: () => void;
};

function WorktreeSheet({ project, onAdded, onClose }: SheetProps) {
	const { t } = useMessages(messages);
	const nearest = useNearestDefaults(project.workspace);
	const own = nearest.kind === "ready" && nearest.home === project.workspace ? nearest.defaults?.location : null;
	const location = own?.kind === "folder" ? own.location : undefined;
	return (
		<SheetFrame onClose={onClose} title={t("worktreeOf", project.name)}>
			{nearest.kind === "loading" ? (
				<Text>{t("loading")}</Text>
			) : nearest.kind === "failed" ? (
				<ErrorLine text={nearest.error} />
			) : location === undefined ? (
				<Text>{t("noFolder")}</Text>
			) : (
				<WorktreeForm
					location={location}
					onAdded={() => {
						onAdded(project.workspace);
						onClose();
					}}
					project={project.workspace}
				/>
			)}
		</SheetFrame>
	);
}

type Read = Static<typeof RepositoryRead>;

function WorktreeForm({
	project,
	location,
	onAdded,
}: {
	readonly project: WorkspaceId;
	readonly location: Location;
	readonly onAdded: () => void;
}) {
	const { t } = useMessages(messages);
	const place = useWorkspace(project, PLACE);
	const git = useHeld(Worktrees, { workspace: project, machine: location.machine, folder: location.folder }, NO_READ);
	const calls = git.kind === "ready" ? git.held.plain : undefined;
	const reading = useAction(git.kind === "ready" ? git.held : undefined);
	const making = useAction(place.kind === "ready" ? place.held : undefined);
	const [read, setRead] = useState<Read>();
	const [branch, setBranch] = useState("");
	const [from, setFrom] = useState<string>();
	const [folders, tell] = useProjectFolders();

	const { overlap } = reading;
	const load = useCallback(async () => {
		if (calls === undefined) return;
		const answer = await overlap((ctx) => calls.read({}, ctx));
		if (answer.kind === "done") setRead(answer.value);
	}, [calls, overlap]);
	useEffect(() => void load(), [load]);

	if (git.kind === "unavailable") return <Text>{git.why ?? t("notAvailable")}</Text>;
	if (git.kind === "failed") return <ErrorLine text={git.error} />;
	if (place.kind === "failed") return <ErrorLine text={place.error} />;
	if (place.kind === "unavailable") return <Text>{place.why ?? t("notAvailable")}</Text>;
	if (read === undefined || place.kind === "loading" || calls === undefined)
		return reading.error === undefined ? <Text>{t("loading")}</Text> : <ErrorLine text={reading.error} />;
	if (read.kind === "none") return <Text>{t("notRepository")}</Text>;
	if (read.kind === "no-commits") return <Text>{t("noCommits", read.main)}</Text>;

	const { makes, children } = place.held.data;
	const make = mayMake(makes, Project) ? place.held.can.make : undefined;
	const placed = children.rows.filter((row) => row.kind === Project.name);
	const placesKnown = placed.every((row) => folders.has(row.workspace));
	const free = read.worktrees.filter(
		({ path }) =>
			!isInside(location.folder, path) &&
			!placed.some((row) => {
				const folder = folders.get(row.workspace);
				return typeof folder === "string" && isInside(folder, path);
			}),
	);
	const name = branch.trim();
	const exists = read.local.includes(name);
	const tracked = !exists && read.remote.includes(`origin/${name}`);
	const start = from ?? read.current ?? "";

	const addPlace = async (title: string, folder: string, ctx: Context) => {
		if (make === undefined) throw new Error(t("cantAdd"));
		await make.makeWorkspace({ kind: Project.name, name: title, input: { folder, machine: location.machine } }, ctx);
	};
	const create = async () => {
		if (name === "" || make === undefined) return;
		const made = await making.run(async (ctx) => {
			const { folder } = await calls.add({ branch: name, from: start === "" ? null : start }, ctx);
			await addPlace(name, folder, ctx);
		});
		if (made.kind === "done") onAdded();
		// A worktree made whose place wasn't is on disk now: listed below, to add.
		else if (made.kind === "failed") void load();
	};
	const adopt = async (title: string, path: string) => {
		const made = await making.run((ctx) => addPlace(title, path, ctx));
		if (made.kind === "done") onAdded();
	};
	return (
		<Stack align="stretch" gap="medium">
			{placed.map((row) => (
				<FolderReader key={row.workspace} project={row.workspace} tell={tell} />
			))}
			<RowList>
				<ValueRow label={t("repository")} value={read.main} />
				<InputRow
					autoFocus
					description={
						name === ""
							? undefined
							: exists
								? t("branchExists")
								: tracked
									? t("branchRemote", `origin/${name}`)
									: t("branchNew")
					}
					label={t("branch")}
					onChange={setBranch}
					onSubmit={() => void create()}
					placeholder={t("branchHint")}
					value={branch}
				/>
				{exists || tracked ? null : (
					<PickRow
						label={t("startFrom")}
						onPick={setFrom}
						options={[
							...(read.current === null ? [{ value: "", label: t("detached") }] : []),
							...startsOf(read).map((value) => ({ value, label: value })),
						]}
						value={start}
					/>
				)}
				<ValueRow label={t("worktreeFolder")} />
				<TextRow empty="" text={`${read.into}/${name === "" ? "…" : worktreeFolderName(name)}`} whole />
			</RowList>
			{make === undefined ? <Text>{t("cantAdd")}</Text> : null}
			<ErrorLine text={making.error} />
			<Button disabled={name === "" || make === undefined || making.pending} onClick={() => void create()}>
				{t(making.pending ? "creatingWorktree" : "createWorktree")}
			</Button>
			{placesKnown && free.length > 0 ? (
				<div className={styles.folders}>
					<Text>{t("onDisk")}</Text>
					<RowList>
						{free.map(({ path, branch: on }) => (
							<ValueRow
								control={
									<Button
										aria-label={`${t("addWorktree")} ${on ?? baseName(path)}`}
										density="compact"
										disabled={make === undefined || making.pending}
										hierarchy="secondary"
										onClick={() => void adopt(on ?? baseName(path), path)}
									>
										{t("addWorktree")}
									</Button>
								}
								description={path}
								key={path}
								label={on ?? t("noBranch")}
							/>
						))}
					</RowList>
				</div>
			) : null}
		</Stack>
	);
}

/** The branches a new one may start from: the project's own first, then the latest. */
function startsOf({ current, local, remote }: Extract<Read, { readonly kind: "repository" }>): readonly string[] {
	return [...new Set([...(current === null ? [] : [current]), ...local, ...remote])].slice(0, STARTS);
}

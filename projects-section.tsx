// The Projects section of the coding app's left panel: every project right below the panel's root, filtered by name and
// by the filter menu. Rows are the panel's own (`RailRowView`), so opening, Rename, Archive and Delete work as in the
// tree below. A row's fold is the tree's too: a project opened here is open there.

import { Button, IconButton, Input } from "@earendil-works/elanor-react";
import { arr, mayMake, nullable, obj, oneOf, RolePlaces, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	CheckIcon,
	CloseSmallIcon,
	ErrorLine,
	Menu,
	plugin,
	useHeld,
	useMessages,
	usePageSlot,
	usePopup,
	useSheet,
	useWorkspace,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { type ReactNode, useMemo, useState } from "react";
import { AddRoot } from "./add-root.tsx";
import { ChooseProjects } from "./choose-projects.tsx";
import { messages } from "./messages.ts";
import { projectListPlugin } from "./plugin.ts";
import { FolderReader, useProjectFolders } from "./project-folders.tsx";
import styles from "./project-list.module.css";
import { activityByPlace, type Filters, folderKey, NO_FILTERS, rootsOf, shownProjects } from "./projects.ts";
import { GroupHead, TreeRow } from "./tree-rows.tsx";
import { WorktreeAsks } from "./worktree-sheet.tsx";

const web = plugin(projectListPlugin.name);

/** The filters, kept per person on this device. */
const KeptFilters = web.pageSlot<Filters>("filters", {
	initial: NO_FILTERS,
	stored: {
		version: 1,
		schema: obj({
			activity: oneOf("any", "working", "attention", "week", "empty"),
			root: nullable(str()),
			sort: oneOf("name", "recent"),
		}),
	},
});

/** Whether the section is folded to its heading, kept as the filters are. */
const Folded = web.pageSlot<"open" | "folded">("folded", {
	initial: "open",
	stored: { version: 1, schema: oneOf("open", "folded") },
});

/** The projects the person left out of the list, kept as the filters are: one made later shows. */
const Hidden = web.pageSlot<readonly string[]>("hidden", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});

/** Whether the panel's own tree shows the projects too, kept as the filters are. */
const Tree = web.pageSlot<"without" | "with">("tree", {
	initial: "without",
	stored: { version: 1, schema: oneOf("without", "with") },
});

type PlaceRow = Extract<RailRow, { readonly kind: "workspace" }>;

/** How many rows show before "Show all", so a big root folder leaves the tree in reach. */
const FIRST = 15;

const ADD = "add-root";
const CHOOSE = "choose-projects";
const MAKES = ["makes"] as const;
const LIST = ["list"] as const;

/** The section (see the file's head). */
export function ProjectsSection({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const level = model.source.useLevel(root, model.rootPath);
	const place = useWorkspace(root, MAKES);
	const mayAdd = place.kind === "ready" && mayMake(place.held.data.makes, Project);
	const [filters, setFilters] = usePageSlot(KeptFilters);
	const [folded, setFolded] = usePageSlot(Folded);
	const [hiddenIds, setHidden] = usePageSlot(Hidden);
	const hidden = useMemo(() => new Set(hiddenIds), [hiddenIds]);
	const [tree, setTree] = usePageSlot(Tree);
	const [query, setQuery] = useState("");
	const [all, setAll] = useState(false);
	const menu = usePopup();
	const sheet = useSheet();
	const adding = sheet.isOpen(ADD);

	const held = level.kind === "ready" ? level.value : undefined;
	// The tree marks no row with its kind, so its places are hidden only while every one is a project listed here.
	const onlyProjects = useMemo(
		() =>
			held !== undefined &&
			model.level(held).places.every((row) => row.kind === "workspace" && row.workspaceKind === Project.name),
		[model, held],
	);
	const projects = useMemo(
		() =>
			held === undefined
				? []
				: model
						.level(held)
						.places.filter(
							(row): row is PlaceRow => row.kind === "workspace" && row.workspaceKind === Project.name,
						),
		[model, held],
	);

	// Each source is held only while a filter, the menu or the sheet reads it.
	const wantsActivity = filters.activity !== "any" || filters.sort === "recent";
	const wantsFolders = filters.root !== null || menu.open || adding;
	const sessions = useHeld(
		RolePlaces,
		wantsActivity
			? { under: root, kind: SessionWorkspace.name, containers: false, makes: "", activity: true }
			: undefined,
		LIST,
	);
	const sessionRows = sessions.kind === "ready" ? sessions.held.data.list.rows : undefined;
	const activity = useMemo(
		() => (sessionRows === undefined ? undefined : activityByPlace(sessionRows)),
		[sessionRows],
	);
	const [told, tell] = useProjectFolders();
	const folders = useMemo(
		() =>
			new Map(projects.flatMap(({ workspace }) => (told.has(workspace) ? [[workspace, told.get(workspace)!]] : []))),
		[projects, told],
	);
	const foldersKnown = folders.size === projects.length;
	const taken = useMemo(
		() =>
			foldersKnown
				? new Set([...folders.values()].flatMap((folder) => (folder === null ? [] : [folderKey(folder)])))
				: undefined,
		[folders, foldersKnown],
	);

	if (level.kind === "loading") return null;
	if (level.kind === "unavailable") return null;
	if (level.kind === "failed") return <ErrorLine text={level.error} />;
	if (projects.length === 0 && !mayAdd) return null;

	const waiting = (wantsActivity && sessions.kind === "loading") || (filters.root !== null && !foldersKnown);
	const problem = wantsActivity && sessions.kind === "failed" ? sessions.error : undefined;
	const chosen = projects.filter(({ workspace }) => !hidden.has(workspace));
	const hiddenCount = projects.length - chosen.length;
	const shown = waiting ? [] : shownProjects(chosen, query, filters, { activity, folders, now: Date.now() });
	const rows = all ? shown : shown.slice(0, FIRST);
	const filtered = filters.activity !== "any" || filters.root !== null;
	const open = folded === "open";
	return (
		<div
			className={styles.group}
			data-project-list={root}
			data-tree={tree === "without" && onlyProjects ? "without" : "with"}
		>
			{wantsFolders
				? projects.map((row) => <FolderReader key={row.workspace} project={row.workspace} tell={tell} />)
				: null}
			<GroupHead
				count={shown.length === projects.length || waiting ? projects.length : `${shown.length}/${projects.length}`}
				onToggle={() => setFolded(open ? "folded" : "open")}
				open={open}
				title={t("projects")}
			>
				{projects.length === 0 ? null : (
					<FilterMenu filtered={filtered || hiddenCount > 0} popup={menu}>
						<Menu.Item icon={<VisibilityIcon />} onClick={() => sheet.open(CHOOSE)}>
							{t("choose")}
						</Menu.Item>
						<Menu.Separator />
						<Choices
							label={t("activity")}
							onPick={(next) => setFilters({ ...filters, activity: next })}
							options={(["any", "working", "attention", "week", "empty"] as const).map((value) => ({
								value,
								text: t(value),
							}))}
							value={filters.activity}
						/>
						<Menu.Separator />
						<Choices
							label={t("rootFolder")}
							onPick={(next) => setFilters({ ...filters, root: next })}
							options={[
								{ value: null, text: t("allRoots") },
								...rootsOf(folders.values()).map(({ key, path, count }) => ({
									value: key,
									text: t("root", path, count),
								})),
							]}
							value={filters.root}
						/>
						<Menu.Separator />
						<Choices
							label={t("sort")}
							onPick={(next) => setFilters({ ...filters, sort: next })}
							options={[
								{ value: "name", text: t("byName") },
								{ value: "recent", text: t("byRecent") },
							]}
							value={filters.sort}
						/>
						<Menu.Separator />
						<Menu.Item
							aria-checked={tree === "with"}
							closeOnClick={false}
							icon={tree === "with" ? <CheckIcon /> : <span />}
							onClick={() => setTree(tree === "with" ? "without" : "with")}
							role="menuitemcheckbox"
						>
							{t("inTree")}
						</Menu.Item>
					</FilterMenu>
				)}
				{mayAdd ? (
					<IconButton
						aria-label={t("addRoot")}
						density="compact"
						hierarchy="tertiary"
						onClick={() => sheet.open(ADD)}
						title={t("addRoot")}
					>
						<AddIcon />
					</IconButton>
				) : null}
			</GroupHead>
			{open ? (
				<>
					{projects.length === 0 ? (
						<p className={styles.note}>{t("noProjects")}</p>
					) : (
						<div className={styles.search}>
							<Input
								aria-label={t("filterByName")}
								onChange={(event) => setQuery(event.currentTarget.value)}
								onKeyDown={(event) => {
									if (event.key !== "Escape" || query === "") return;
									event.stopPropagation();
									setQuery("");
								}}
								placeholder={t("filterByName")}
								value={query}
							/>
							{query === "" ? null : (
								<IconButton
									aria-label={t("clearName")}
									className={styles.clear}
									density="compact"
									hierarchy="tertiary"
									onClick={() => setQuery("")}
								>
									<CloseSmallIcon />
								</IconButton>
							)}
						</div>
					)}
					<ErrorLine text={problem} />
					{waiting ? <p className={styles.note}>{t("loading")}</p> : null}
					<div>
						{rows.map((row) => (
							<TreeRow depth={1} key={row.workspace} model={model} row={row} />
						))}
					</div>
					{projects.length > 0 && !waiting && shown.length === 0 ? (
						<p className={styles.note}>{t(chosen.length === 0 ? "allHidden" : "noMatch")}</p>
					) : null}
					{shown.length > FIRST ? (
						<Button className={styles.line} density="compact" hierarchy="tertiary" onClick={() => setAll(!all)}>
							{all ? t("showFewer") : t("showAll", shown.length)}
						</Button>
					) : null}
					{hiddenCount > 0 ? (
						<Button
							className={styles.line}
							density="compact"
							hierarchy="tertiary"
							onClick={() => sheet.open(CHOOSE)}
						>
							{t("chooseHidden", hiddenCount)}
						</Button>
					) : null}
					{filtered ? (
						<Button
							className={styles.line}
							density="compact"
							hierarchy="tertiary"
							onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}
						>
							{t("clearFilters")}
						</Button>
					) : null}
				</>
			) : null}
			{sheet.isOpen(CHOOSE) ? (
				<ChooseProjects
					hidden={hidden}
					onChange={(changed, on) =>
						setHidden((before) => {
							const next = new Set(before);
							for (const id of changed) {
								if (on) next.delete(id);
								else next.add(id);
							}
							return [...next];
						})
					}
					onClose={sheet.close}
					projects={projects}
				/>
			) : null}
			<WorktreeAsks onAdded={(project) => model.toggle(project, true)} />
			{adding ? <AddRoot onClose={sheet.close} root={root} taken={taken} /> : null}
		</div>
	);
}

/** The filter button and its menu holding `children`; the button stands out while a filter hides projects. */
function FilterMenu({
	popup,
	filtered,
	children,
}: {
	readonly popup: ReturnType<typeof usePopup>;
	readonly filtered: boolean;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const label = t(filtered ? "filtersOn" : "filters");
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconButton
						aria-label={label}
						className={filtered ? styles.filtered : undefined}
						density="compact"
						hierarchy="tertiary"
						title={label}
					/>
				}
			>
				{/* Pi Roam's icon set has no filter icon. */}
				<svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
					<path d="M10 18h4v-2h-4v2ZM3 6v2h18V6H3Zm3 7h12v-2H6v2Z" />
				</svg>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>{children}</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** One group of the menu: its options, the chosen one checked; the menu stays open for the next choice. */
function Choices<T extends string | null>({
	label,
	options,
	value,
	onPick,
}: {
	readonly label: string;
	readonly options: readonly { readonly value: T; readonly text: string }[];
	readonly value: T;
	readonly onPick: (value: T) => void;
}) {
	return (
		<Menu.Group>
			<Menu.GroupLabel>{label}</Menu.GroupLabel>
			{options.map((option) => (
				<Menu.Item
					aria-checked={option.value === value}
					closeOnClick={false}
					icon={option.value === value ? <CheckIcon /> : <span />}
					key={option.value ?? ""}
					onClick={() => onPick(option.value)}
					role="menuitemradio"
				>
					{option.text}
				</Menu.Item>
			))}
		</Menu.Group>
	);
}

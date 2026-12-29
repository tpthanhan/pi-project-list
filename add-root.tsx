// The add sheet: pick a root folder, see the folders inside it all ticked, add them as projects. Projects are made one
// after another as the person; closing the sheet stops before the next one.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { FolderListing } from "@earendil-works/pi-roam/v1/files";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	CheckRow,
	ErrorLine,
	RowList,
	SheetFrame,
	useAction,
	useErrorText,
	useHeld,
	useMessages,
	useMessageText,
	useScreenId,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import styles from "./project-list.module.css";
import { folderKey } from "./projects.ts";

/** What the sheet takes: where projects are made, the folders that have one (`undefined`: still loading). */
type AddRootProps = {
	readonly root: WorkspaceId;
	readonly taken: ReadonlySet<string> | undefined;
	readonly onClose: () => void;
};

/** The sheet (see the file's head). */
export function AddRoot({ root, taken, onClose }: AddRootProps) {
	const { t } = useMessages(messages);
	const [location, setLocation] = useState<Location | null>(null);
	return (
		<SheetFrame onClose={onClose} title={t("addRoot")}>
			<Stack align="stretch" gap="medium">
				<Text>{t("explain")}</Text>
				<RowList>
					<ValueRow
						control={
							<LocationPicker
								empty={messages.message("chooseFolder")}
								look="row"
								onChange={setLocation}
								value={location}
								workspace={root}
							/>
						}
						label={t("folder")}
					/>
				</RowList>
				{location === null ? null : (
					<FolderChoice
						key={`${location.machine}~${location.folder}`}
						location={location}
						onDone={onClose}
						root={root}
						taken={taken}
					/>
				)}
			</Stack>
		</SheetFrame>
	);
}

const LISTED = ["entries", "status"] as const;
const MAKES = ["makes"] as const;

/** The folders inside `location`, all ticked but those that are projects, and the button that adds them. */
function FolderChoice({
	root,
	location,
	taken,
	onDone,
}: {
	readonly root: WorkspaceId;
	readonly location: Location;
	readonly taken: ReadonlySet<string> | undefined;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const messageText = useMessageText();
	const errorText = useErrorText();
	const place = useWorkspace(root, MAKES);
	const make = place.kind === "ready" && mayMake(place.held.data.makes, Project) ? place.held.can.make : undefined;
	const listing = useHeld(
		FolderListing,
		{
			workspace: root,
			machine: location.machine,
			path: location.folder,
			folders: true,
			hidden: false,
			screen: useScreenId(),
		},
		LISTED,
	);
	const making = useAction(place.kind === "ready" ? place.held : undefined);
	const reading = useAction(listing.kind === "ready" ? listing.held : undefined);
	const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
	const [progress, setProgress] = useState<{ readonly done: number; readonly count: number }>();
	const [refused, setRefused] = useState<readonly string[]>([]);
	const open = useRef(true);
	useEffect(() => {
		open.current = true;
		return () => {
			open.current = false;
		};
	}, []);

	if (listing.kind === "unavailable") return <Text>{listing.why ?? t("notAvailable")}</Text>;
	if (listing.kind === "failed") return <ErrorLine text={listing.error} />;
	if (listing.kind === "loading" || taken === undefined) return <Text>{t("loading")}</Text>;
	const { entries, status } = listing.held.data;
	const calls = listing.held.plain;
	if (status.kind === "failed")
		return (
			<Stack align="start" gap="small">
				<ErrorLine text={status.message === undefined ? status.details : messageText(status.message)} />
				<Button hierarchy="secondary" onClick={() => reading.run((ctx) => calls.refresh({}, ctx))}>
					{t("retry")}
				</Button>
			</Stack>
		);
	const folders = entries.rows.filter((entry) => entry.kind === "directory");
	if (folders.length === 0) return <Text>{t(status.kind === "reading" ? "loading" : "noFolders")}</Text>;

	const free = folders.filter((folder) => !taken.has(folderKey(folder.path)));
	const chosen = free.filter((folder) => !unticked.has(folder.path));
	const add = async () => {
		if (make === undefined) return;
		const failures: string[] = [];
		setRefused([]);
		await making.run(async (ctx) => {
			for (const [at, folder] of chosen.entries()) {
				if (!open.current) return;
				setProgress({ done: at + 1, count: chosen.length });
				try {
					const input = { folder: folder.path, machine: location.machine };
					await make.makeWorkspace({ kind: Project.name, name: folder.name, input }, ctx);
				} catch (error) {
					failures.push(t("notAdded", folder.name, errorText(error)));
				}
			}
		});
		if (!open.current) return;
		setProgress(undefined);
		setRefused(failures);
		if (failures.length === 0) onDone();
	};
	return (
		<Stack align="stretch" gap="small">
			{free.length === 0 ? null : (
				<div>
					<Button
						density="compact"
						disabled={making.pending}
						hierarchy="tertiary"
						onClick={() =>
							setUnticked(chosen.length === 0 ? new Set() : new Set(free.map((folder) => folder.path)))
						}
					>
						{t(chosen.length === 0 ? "selectAll" : "selectNone")}
					</Button>
				</div>
			)}
			<div className={styles.folders}>
				<RowList>
					{folders.map((folder) => {
						const already = taken.has(folderKey(folder.path));
						return (
							<CheckRow
								checked={already || !unticked.has(folder.path)}
								description={already ? t("already") : undefined}
								disabled={already || making.pending}
								key={folder.path}
								label={folder.name}
								onChange={(on) =>
									setUnticked((before) => {
										const next = new Set(before);
										if (on) next.delete(folder.path);
										else next.add(folder.path);
										return next;
									})
								}
							/>
						);
					})}
				</RowList>
			</div>
			{entries.moreAfter ? (
				<Stack align="start" gap="xSmall">
					<Text>{t("moreNote", folders.length)}</Text>
					<Button
						density="compact"
						disabled={reading.pending || making.pending}
						hierarchy="secondary"
						onClick={() => reading.run((ctx) => calls.more({}, ctx))}
					>
						{t("moreFolders")}
					</Button>
				</Stack>
			) : null}
			<ErrorLine text={reading.error ?? making.error} />
			{refused.map((line) => (
				<ErrorLine key={line} text={line} />
			))}
			{place.kind === "ready" && make === undefined ? <Text>{t("cantAdd")}</Text> : null}
			<Button disabled={make === undefined || making.pending || chosen.length === 0} onClick={() => void add()}>
				{progress === undefined ? t("add", chosen.length) : t("adding", progress.done, progress.count)}
			</Button>
		</Stack>
	);
}

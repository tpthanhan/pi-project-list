// Which folder each project starts in, read from its session defaults. A reader per project holds two objects, so the
// section mounts them only while something asks: the filter menu, a root filter, the add sheet.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useCallback, useEffect, useState } from "react";

/** Each project's folder; `null` where it has none or can't be read. A project missing here is still loading. */
export type Folders = ReadonlyMap<WorkspaceId, string | null>;

type Tell = (project: WorkspaceId, folder: string | null) => void;

/** The folders told so far, and what the readers tell them through. */
export function useProjectFolders(): readonly [Folders, Tell] {
	const [folders, setFolders] = useState<Folders>(() => new Map());
	const tell = useCallback<Tell>(
		(project, folder) =>
			setFolders((before) =>
				before.has(project) && before.get(project) === folder ? before : new Map(before).set(project, folder),
			),
		[],
	);
	return [folders, tell];
}

/** Reads the folder of `project` while mounted; draws nothing. */
export function FolderReader({ project, tell }: { readonly project: WorkspaceId; readonly tell: Tell }) {
	const nearest = useNearestDefaults(project);
	// Defaults that live above the project aren't its own folder.
	const location = nearest.kind === "ready" && nearest.home === project ? (nearest.defaults?.location ?? null) : null;
	const folder = location?.kind === "folder" ? location.location.folder : null;
	const loading = nearest.kind === "loading";
	useEffect(() => {
		if (!loading) tell(project, folder);
	}, [loading, project, folder, tell]);
	return null;
}

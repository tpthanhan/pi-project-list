// The Home chat group: the sessions right below the panel's root, in no project. The panel's tree leaves them out while
// this group shows them (project-list.module.css).

import { Button } from "@earendil-works/elanor-react";
import { oneOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo, useState } from "react";
import { messages } from "./messages.ts";
import { projectListPlugin } from "./plugin.ts";
import styles from "./project-list.module.css";
import { GroupHead, isPinned, TreeRow } from "./tree-rows.tsx";

/** Whether the group is folded to its heading, kept per person on this device. */
const Folded = plugin(projectListPlugin.name).pageSlot<"open" | "folded">("home-folded", {
	initial: "open",
	stored: { version: 1, schema: oneOf("open", "folded") },
});

/** How many sessions show before "Show all", so the projects stay in reach. */
const FIRST = 10;

/** The group (see the file's head); nothing while there are no such sessions. */
export function HomeChat({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const level = model.source.useLevel(root, model.rootPath);
	const [folded, setFolded] = usePageSlot(Folded);
	const [all, setAll] = useState(false);
	const held = level.kind === "ready" ? level.value : undefined;
	const sessions = useMemo(
		() => (held === undefined ? [] : model.level(held).sessions.filter((row) => !isPinned(row))),
		[model, held],
	);
	if (sessions.length === 0) return null;
	const open = folded === "open";
	return (
		<div className={styles.group} data-home-chat={root}>
			<GroupHead
				count={sessions.length}
				onToggle={() => setFolded(open ? "folded" : "open")}
				open={open}
				title={t("homeChat")}
			/>
			{open ? (
				<>
					<div>
						{(all ? sessions : sessions.slice(0, FIRST)).map((row) => (
							<TreeRow depth={1} key={row.workspace} model={model} row={row} />
						))}
					</div>
					{sessions.length > FIRST ? (
						<Button className={styles.line} density="compact" hierarchy="tertiary" onClick={() => setAll(!all)}>
							{all ? t("showFewer") : t("showAll", sessions.length)}
						</Button>
					) : null}
				</>
			) : null}
		</div>
	);
}

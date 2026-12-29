// The sheet that picks which projects the list shows. A tick counts at once; the projects themselves aren't touched.

import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CheckRow, RowList, SheetFrame, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import styles from "./project-list.module.css";
import { type ListedProject, matchesName } from "./projects.ts";

/** What the sheet takes: every project, the ones left out of the list, and the change of those. */
type ChooseProjectsProps = {
	readonly projects: readonly ListedProject[];
	readonly hidden: ReadonlySet<string>;
	readonly onChange: (projects: readonly WorkspaceId[], shown: boolean) => void;
	readonly onClose: () => void;
};

/** The sheet (see the file's head). Select all and none act on the projects matching the name typed. */
export function ChooseProjects({ projects, hidden, onChange, onClose }: ChooseProjectsProps) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const listed = projects.filter((project) => matchesName(project.name, query.trim()));
	const setListed = (shown: boolean) =>
		onChange(
			listed.map(({ workspace }) => workspace),
			shown,
		);
	return (
		<SheetFrame onClose={onClose} title={t("choose")}>
			<Stack align="stretch" gap="small">
				<Text>{t("chooseExplain")}</Text>
				<Input
					aria-label={t("filterByName")}
					onChange={(event) => setQuery(event.currentTarget.value)}
					placeholder={t("filterByName")}
					value={query}
				/>
				<Stack direction="row" gap="xSmall">
					<Button density="compact" hierarchy="tertiary" onClick={() => setListed(true)}>
						{t("selectAll")}
					</Button>
					<Button density="compact" hierarchy="tertiary" onClick={() => setListed(false)}>
						{t("selectNone")}
					</Button>
				</Stack>
				{listed.length === 0 ? <Text>{t("noMatch")}</Text> : null}
				<div className={styles.folders}>
					<RowList>
						{listed.map(({ workspace, name }) => (
							<CheckRow
								checked={!hidden.has(workspace)}
								key={workspace}
								label={name}
								onChange={(on) => onChange([workspace], on)}
							/>
						))}
					</RowList>
				</div>
				<Button onClick={onClose}>{t("done")}</Button>
			</Stack>
		</SheetFrame>
	);
}

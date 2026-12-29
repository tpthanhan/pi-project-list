// The section inside the real coding app on page stand-ins: filtering by name and root folder, and adding a root
// folder's children, with the folders that are projects already left out and a refused one named.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import { allow, BACKGROUND_CONTEXT as context, type FolderPath } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FolderEntryOrder, FolderListing } from "@earendil-works/pi-roam/v1/files";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandInPlace,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf, PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { LocationPicker, type LocationPickerProps } from "@earendil-works/pi-roam/v1/web/sessions";
import { waitFor, within } from "@testing-library/dom";
import { Worktrees } from "../contract.ts";
import projectListWeb from "../web.tsx";

const pi = ids.workspace("pi");
const machine = "this-device" as MachineId;
const folders: Record<string, string> = { d1: "C:\\Code\\web", d2: "C:\\Code\\api", d3: "D:\\Old\\docs" };

/** A project named `name`, its defaults `defaults` (its folder is `folders`'), with one session. */
function project(key: string, name: string, defaults: string): StandInPlace {
	return {
		workspace: ids.workspace(key),
		kind: ids.kind(Project.name),
		name,
		things: [
			{
				thing: ids.thing(defaults, SessionDefaultsKind),
				kind: SessionDefaultsKind.name,
				name: "Session defaults",
				fixed: true,
				ticks: ["read"],
			},
		],
		makes: [ids.kind(Project.name)],
		children: [
			{ workspace: ids.workspace(`${key}-s`), kind: ids.kind(SessionWorkspace.name), name: `Session of ${name}` },
		],
	};
}

const listed = ["web", "api", "new-one", "refused"].map((name, at) => ({
	name,
	path: `C:\\Code\\${name}`,
	kind: "directory" as const,
	size: 0,
	modified: ids.epochMs(at),
	bucket: 0,
}));

function Page() {
	return <PageView current page={usePageView()} />;
}

/** The folder picker's stand-in: one press picks C:\Code. */
function PickCode(props: LocationPickerProps) {
	if (props.takes === "choice") return null;
	return (
		<button onClick={() => props.onChange?.({ machine, folder: "C:\\Code" as FolderPath })} type="button">
			Pick C:\Code
		</button>
	);
}

let page: PageStandIns;
let added: unknown[];
let branches: Record<string, string>;
beforeEach(async () => {
	added = [];
	branches = { "C:\\Code\\web": "main", "C:\\Code\\api": "feat/pay" };
	const entries = standInRows("folder-entries", FolderEntryOrder, listed);
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				makes: [ids.kind(Project.name)],
				children: [
					{ workspace: ids.workspace("s0"), kind: ids.kind(SessionWorkspace.name), name: "Loose session" },
					project("p1", "web", "d1"),
					project("p2", "Payments", "d2"),
					project("p3", "docs", "d3"),
				],
			},
			workspaceKinds: [Project, SessionWorkspace],
			serve: [
				standIn(SessionDefaultsKind, ({ thing, self, answer }) => ({
					defaults: () =>
						standInValue({
							model: null,
							location: {
								kind: "folder" as const,
								location: { machine, folder: (folders[thing] ?? "") as FolderPath },
							},
							shared: true,
							opensWith: null,
						}).watch(self),
					setFields: (args, ctx) => answer("setFields", args, ctx),
				})),
				entries,
				{
					serve: (host) =>
						host.serve(
							Worktrees,
							({ folder }) => ({
								read: async () => ({
									kind: "repository" as const,
									main: folder,
									into: "C:/Code/worktrees/web",
									current: "main",
									local: ["main"],
									remote: ["origin/theirs"],
									worktrees: [{ path: "C:/Elsewhere/hotfix", branch: "hotfix" }],
								}),
								branch: async () => ({ branch: branches[folder] ?? null }),
								add: async (args) => {
									added.push(args);
									return { folder: "C:/Code/worktrees/web/feat-x" };
								},
							}),
							{ admit: (_params, _principal, self) => self.derive([], () => allow({})) },
						),
				},
				{
					serve: (host) =>
						host.serve(
							FolderListing,
							(_params, _principal, _admitted, self) => ({
								entries: entries.list(self, "entries", { first: 200 }).value,
								status: standInValue({ kind: "read" as const, count: listed.length }).watch(self),
								more: async () => null,
								refresh: async () => null,
							}),
							{
								admit: (_params, _principal, self) => self.derive([], () => allow({ access: "use" as const })),
							},
						),
				},
			],
			answers: ({ method, args }) => {
				if (method !== "makeWorkspace") return undefined;
				const { name } = args as { name: string };
				if (name === "refused") throw new Error("no such folder");
				return { workspace: ids.workspace(`made-${name}`) };
			},
			builtIns: [
				"things",
				"chrome",
				"layout",
				"sessions",
				"transcript",
				"commands",
				"mentions",
				"preferences",
				"coding",
			],
			components: [componentOf(LocationPicker, PickCode, { replaces: true })],
			facets: [{ name: "local.project-list", facet: projectListWeb }],
			defaultApp: ids.view("pi.coding.app"),
			allowWarnings: "the coding app reads more than these stand-ins serve",
		},
		context,
	);
	page.render(<Page />);
});
afterEach(async () => {
	const own = page.warnings.filter((warning) => String(warning).includes("pi-project-list"));
	await page.close(context);
	assert.deepEqual(own, []);
});

/** The section, once its projects are in. */
async function section() {
	await waitFor(() => assert.ok(document.querySelector("[data-project-list] [data-coding-row]") !== null));
	const element = document.querySelector<HTMLElement>("[data-project-list]")!;
	return { element, queries: within(element) };
}

/** The projects it shows, in order. */
function shown(element: HTMLElement): (string | null)[] {
	return [...element.querySelectorAll("[data-coding-row-name]")].map((name) => name.textContent);
}

it("filters by name, and by root folder", async () => {
	const { element, queries } = await section();
	assert.deepEqual(shown(element), ["docs", "Payments", "web"]);
	const field = queries.getByRole("textbox", { name: "Filter by name" });
	await page.user.type(field, "MENT");
	await waitFor(() => assert.deepEqual(shown(element), ["Payments"]));
	await page.user.clear(field);

	await page.user.click(queries.getByRole("button", { name: "Filter and sort projects" }));
	await page.user.click(await page.screen.findByRole("menuitemradio", { name: "C:\\Code (2)" }));
	await waitFor(() => assert.deepEqual(shown(element), ["Payments", "web"]));
	await page.user.keyboard("{Escape}");
	await page.user.click(await queries.findByRole("button", { name: "Clear filters" }));
	await waitFor(() => assert.deepEqual(shown(element), ["docs", "Payments", "web"]));
});

it("shows only the projects chosen, until they are ticked again", async () => {
	const { element, queries } = await section();
	await page.user.click(queries.getByRole("button", { name: "Filter and sort projects" }));
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Choose projects" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Select none" }));
	await waitFor(() => assert.deepEqual(shown(element), []));
	await page.user.click(page.screen.getByRole("checkbox", { name: "web" }));
	await page.user.click(page.screen.getByRole("button", { name: "Done" }));
	await waitFor(() => assert.deepEqual(shown(element), ["web"]));
	await page.user.click(await queries.findByRole("button", { name: "Choose projects (2 hidden)" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Select all" }));
	await waitFor(() => assert.deepEqual(shown(element), ["docs", "Payments", "web"]));
	assert.equal(page.log.calls.length, 0);
});

it("takes the projects out of the tree below, and nothing else, until asked to show them", async () => {
	const { element, queries } = await section();
	const css = await readFile(new URL("../project-list.module.css", import.meta.url), "utf8");
	const selector = [...css.matchAll(/^(\[data-coding-section\]:has[^{]+)\{/gm)]
		.map(([, rule]) => rule?.trim())
		.join(", ");
	const tree = document.querySelector("[data-coding-places]");
	await waitFor(() => assert.equal(tree?.querySelectorAll("[data-coding-item]").length, 4));
	const hidden = () => [...document.querySelectorAll(selector)].map((item) => item.getAttribute("data-coding-item"));
	assert.deepEqual(hidden(), ["s0", "p3", "p2", "p1"].map(ids.workspace));
	assert.ok(![...document.querySelectorAll(selector)].some((item) => element.contains(item)));
	await page.user.click(queries.getByRole("button", { name: "Filter and sort projects" }));
	await page.user.click(await page.screen.findByRole("menuitemcheckbox", { name: /tree below/ }));
	await waitFor(() => assert.deepEqual(hidden(), [ids.workspace("s0")]));
});

it("groups the sessions in no project under Home chat, which folds", async () => {
	await section();
	const home = document.querySelector<HTMLElement>("[data-home-chat]")!;
	assert.deepEqual(shown(home), ["Loose session"]);
	await page.user.click(within(home).getByRole("button", { name: /Home chat/ }));
	await waitFor(() => assert.deepEqual(shown(home), []));
});

it("opens a project in place", async () => {
	const { element, queries } = await section();
	await page.user.click(queries.getByRole("button", { name: /what is in web/ }));
	await waitFor(() => assert.deepEqual(shown(element), ["docs", "Payments", "web", "Session of web"]));
});

/** Opens New worktree… from the row menu of "web". */
async function openWorktrees() {
	const { element } = await section();
	const row = [...element.querySelectorAll("[data-coding-row]")].find((each) => each.textContent === "web")!;
	await page.user.pointer({ keys: "[MouseRight]", target: row });
	await page.user.click(await page.screen.findByRole("menuitem", { name: "New worktree…" }));
	return page.screen.findByRole("textbox", { name: "Branch" });
}

it("makes a worktree from a project's menu, and its place inside the project", async () => {
	const field = await openWorktrees();
	await page.user.type(field, "feat/x");
	await page.screen.findByText("C:/Code/worktrees/web/feat-x");
	await page.user.click(page.screen.getByRole("button", { name: "Create worktree" }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "Branch" }) === null));
	assert.deepEqual(added, [{ branch: "feat/x", from: "main" }]);
	const made = page.log.calls.find(({ method }) => method === "makeWorkspace");
	assert.deepEqual(made?.args, {
		kind: Project.name,
		name: "feat-x",
		input: { folder: "C:/Code/worktrees/web/feat-x", machine },
	});
	assert.deepEqual(made?.params, { workspace: ids.workspace("p1") });
});

it("shows each project's branch, again after a switch, and none outside a repository", async () => {
	const { element } = await section();
	const shownBranches = () =>
		[...element.querySelectorAll("[data-project-branch]")].map((branch) => branch.textContent);
	await waitFor(() => assert.deepEqual(shownBranches(), ["feat/pay", "main"]));
	branches["C:\\Code\\web"] = "hotfix";
	window.dispatchEvent(new Event("focus"));
	await waitFor(() => assert.deepEqual(shownBranches(), ["feat/pay", "hotfix"]));
});

it("shows a worktree already on disk in its open project, and makes its place when pressed", async () => {
	const { element, queries } = await section();
	await page.user.click(queries.getByRole("button", { name: /what is in web/ }));
	const row = await queries.findByRole("button", { name: /hotfix/ });
	assert.equal(element.querySelectorAll("[data-disk-worktree]").length, 1);
	assert.ok(!page.log.calls.some(({ method }) => method === "makeWorkspace"), "showing makes nothing");
	await page.user.click(row);
	await waitFor(() => assert.ok(page.log.calls.some(({ method }) => method === "makeWorkspace")));
	const made = page.log.calls.find(({ method }) => method === "makeWorkspace");
	assert.deepEqual(made?.args, {
		kind: Project.name,
		name: "hotfix",
		input: { folder: "C:/Elsewhere/hotfix", machine },
	});
	assert.deepEqual(added, []);
});

it("adds a worktree already on disk without git making one", async () => {
	await openWorktrees();
	await page.user.click(await page.screen.findByRole("button", { name: "Add hotfix" }));
	await waitFor(() => assert.ok(page.log.calls.some(({ method }) => method === "makeWorkspace")));
	assert.deepEqual(added, []);
});

it("adds a root folder's children but those that are projects, and names one refused", async () => {
	const { queries } = await section();
	await page.user.click(queries.getByRole("button", { name: "Add root folder" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Pick C:\\Code" }));
	await waitFor(() => assert.match(document.body.textContent ?? "", /Add \d+ project/), { timeout: 5000 }).catch(
		() => {
			throw new Error(document.body.textContent ?? "");
		},
	);
	await page.user.click(await page.screen.findByRole("button", { name: "Add 2 projects" }));
	await page.screen.findByText(/refused was not added/);
	const made = page.log.calls.filter(({ method }) => method === "makeWorkspace").map(({ args }) => args);
	assert.deepEqual(made, [
		{ kind: Project.name, name: "new-one", input: { folder: "C:\\Code\\new-one", machine } },
		{ kind: Project.name, name: "refused", input: { folder: "C:\\Code\\refused", machine } },
	]);
});

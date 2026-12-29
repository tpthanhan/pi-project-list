// The list's rules: names, activity, root folders, order, and one spelling per folder.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	activityByPlace,
	type Filters,
	folderKey,
	NO_FILTERS,
	parentOf,
	rootsOf,
	shownProjects,
	unplacedWorktrees,
} from "../projects.ts";

const NOW = 1_000_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
const [web, api, docs] = [ids.workspace("web"), ids.workspace("api"), ids.workspace("docs")];
const projects = [
	{ workspace: web, name: "pacificwide-web" },
	{ workspace: api, name: "API" },
	{ workspace: docs, name: "docs" },
];
const session = (project: typeof web, touchedAt: number, attention: "none" | "working" | "failed" = "none") => ({
	path: [{ workspace: ids.workspace("pi") }, { workspace: project }, { workspace: ids.workspace("s") }],
	activity: { touchedAt, attention },
});
const known = {
	activity: activityByPlace([
		session(web, NOW - 30 * DAY),
		session(web, NOW - DAY, "working"),
		session(api, NOW - 9 * DAY, "failed"),
	]),
	folders: new Map([
		[web, "C:\\Code\\web"],
		[api, "c:/code/api/"],
		[docs, null],
	]),
	now: NOW,
};
const names = (query: string, filters: Partial<Filters>) =>
	shownProjects(projects, query, { ...NO_FILTERS, ...filters }, known).map(({ name }) => name);

it("filters by any part of the name, whatever its case, and sorts by name", () => {
	assert.deepEqual(names("", {}), ["API", "docs", "pacificwide-web"]);
	assert.deepEqual(names(" WIDE ", {}), ["pacificwide-web"]);
	assert.deepEqual(names("nothing", {}), []);
});

it("filters by what the sessions are doing", () => {
	assert.deepEqual(names("", { activity: "working" }), ["pacificwide-web"]);
	assert.deepEqual(names("", { activity: "attention" }), ["API"]);
	assert.deepEqual(names("", { activity: "week" }), ["pacificwide-web"]);
	assert.deepEqual(names("", { activity: "empty" }), ["docs"]);
	assert.deepEqual(names("", { sort: "recent" }), ["pacificwide-web", "API", "docs"]);
});

it("filters by root folder, together with the name", () => {
	const root = folderKey("C:\\Code");
	assert.deepEqual(names("", { root }), ["API", "pacificwide-web"]);
	assert.deepEqual(names("api", { root }), ["API"]);
	assert.deepEqual(rootsOf(known.folders.values()), [{ key: root, path: "C:\\Code", count: 2 }]);
});

it("spells one folder one way, and keeps case where the machine does", () => {
	assert.equal(folderKey("C:\\Code\\Web\\"), folderKey("c:/code/web"));
	assert.notEqual(folderKey("/code/Web"), folderKey("/code/web"));
	assert.equal(parentOf("C:\\Code"), "C:\\");
	assert.equal(parentOf("/code"), "/");
	assert.equal(parentOf("/home/me/code/"), "/home/me");
});

it("leaves out the worktrees that are the project itself or have a place, whatever the path's spelling", () => {
	const worktrees = ["C:/Repos/72355", "C:/Repos/71877-Core", "C:/x/Core/70651"].map((path) => ({ path }));
	const free = unplacedWorktrees(worktrees, "C:\\Repos\\Core", ["c:\\repos\\72355\\src", null]);
	assert.deepEqual(
		free.map(({ path }) => path),
		["C:/Repos/71877-Core", "C:/x/Core/70651"],
	);
	assert.equal(unplacedWorktrees(worktrees, "C:/x/Core/70651", []).length, 2);
});

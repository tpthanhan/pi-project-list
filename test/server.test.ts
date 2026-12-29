// The whole way on a real server: a person makes a worktree of a project on This device and its place inside the
// project; someone without Use on the machine is refused.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner as machineOwner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Worktrees } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let root: string;
let folder: FolderPath;
let owner: PagePerson;
let project: WorkspaceId;
let machine: MachineId;
beforeEach(async () => {
	root = realpathSync.native(mkdtempSync(join(tmpdir(), "worktree-server-")));
	folder = join(root, "shop") as FolderPath;
	mkdirSync(folder);
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], { cwd: folder });
	git("init", "-q", "-b", "main");
	git("commit", "-q", "--allow-empty", "-m", "first");
	// A copy: `plugins` would make a symlink, which Windows keeps from most people, and this folder holds Pi Roam itself.
	const plugins = join(root, "plugins");
	const copy = join(plugins, "project-list");
	mkdirSync(copy, { recursive: true });
	for (const name of readdirSync(ROOT))
		if (/\.(ts|tsx|css|json|md)$/.test(name)) cpSync(join(ROOT, name), join(copy, name));
	t = await testServer({ sharedRoot: plugins }, context);
	owner = await machineOwner(t, context);
	({ project, machine } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const { workspace } = await makeWorkspace(
			things,
			Project,
			{ workspace: await things.pi({}, ctx), name: "shop", input: { folder }, by },
			ctx,
		);
		const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
		return { project: workspace, machine: device as MachineId };
	}, context));
});
afterEach(async () => {
	await t?.close(context);
	rmSync(root, { recursive: true, force: true, maxRetries: 5 });
});

it("makes a worktree and its place inside the project", async () => {
	const client = await t.client(owner, context);
	await client.root(async (ctx) => {
		const worktrees = await ctx.get(Worktrees, { workspace: project, machine, folder });
		const { folder: made } = await worktrees.add({ branch: "feat/x", from: "main" }, ctx);
		assert.ok(existsSync(join(made, ".git")));
		const read = await worktrees.read({}, ctx);
		assert.ok(read.kind === "repository" && read.worktrees.length === 1);
		assert.deepEqual(await worktrees.branch({}, ctx), { branch: "main" });
		const place = await ctx.get(Workspace, { workspace: project });
		assert.ok(place.makeWorkspace !== undefined);
		const input = { folder: made as FolderPath, machine };
		const { workspace } = await place.makeWorkspace({ kind: Project.name, name: "feat/x", input }, ctx);
		assert.ok(workspace);
		await assert.rejects(worktrees.add({ branch: "feat/x", from: null }, ctx), /already/);
	}, context);
});

it("refuses a person without Use on the machine", async () => {
	const ann = await person(t, { name: "Ann", in: [project], role: "viewer" }, context);
	const client = await t.client(ann, context);
	await assert.rejects(
		client.root(async (ctx) => {
			const worktrees = await ctx.get(Worktrees, { workspace: project, machine, folder });
			await worktrees.read({}, ctx);
		}, context),
		// Not "unavailable": the server part must be there to refuse.
		(error: { readonly code?: string }) => error.code === "denied" || error.code === "forbidden",
	);
	assert.ok(!existsSync(join(root, "worktrees")));
});

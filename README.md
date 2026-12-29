# Project list

Groups the coding app's left panel into Home chat and Projects, on tree lines. The projects are Pi Roam's own, so opening one,
starting sessions in it, Rename, Archive and Delete work as they do in the tree.

## What it does

- **Home chat**: the sessions in no project, newest first. Pinned sessions stay in Pinned.
- **Filter by name**: any part of the name, in any case.
- **Choose projects** (in the filter menu): tick the projects the list shows. Unticking one only leaves it out of the
  panel. The choice is kept on the device, and projects made later show until you untick them.
- **Filter menu**: by activity (working now, needs attention, active in the last 7 days, no sessions yet), by root
  folder, and the order (name or latest activity). Your choices are kept on the device; the name you typed is not.
- **+ (Add root folder)**: pick a folder, and every folder directly inside it is listed ticked. Untick what you don't
  want, then add the rest. Each becomes a project named after its folder. Folders that are projects already are left
  out, and hidden folders (`.git`) aren't listed. Closing the sheet stops before the next project.
- **Rename**: a project's ⋯ menu, or right click. The folder on disk keeps its name.

## Branches

A project's row and a worktree's show the branch checked out in their folder at their end (the short commit where there is
none). It is read again every half minute and when the window gets the focus. A worktree is named after its folder.

## Worktrees

Right click a project (or its ⋯) and choose **New worktree…**. Type a branch:

- a name the repository has is checked out, one only `origin` has is tracked, and any other is made new from the branch
  under **Start from**;
- the worktree goes beside the repository, in `worktrees/<repository>/<branch>`, and shows under its project with a
  branch icon. Sessions started there work in its folder.

Worktrees made elsewhere (in a terminal, by another tool) show under their project by themselves, wherever their folder is.
Pressing one makes its place in Pi and opens it; the New worktree sheet lists them too, with Add.

A worktree is a project inside its project. Archive or Delete on it changes Pi only: the folder and the branch stay on
disk until you run `git worktree remove`. You need Use on the project's machine, and git installed there.

## Limits

- It lists projects right below the panel's root, not projects inside other places. Those stay in the tree.
- The tree below leaves out projects, unless you turn on **Also show projects in the tree below** in the filter menu.
  Where the tree also holds places that aren't projects, it keeps showing them all.
- A folder made inside a root folder later isn't added by itself: press + and pick the root folder again.

## Develop

Needs Node 26.15.1 or newer.

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

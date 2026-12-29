# Project list

Adds a Projects list to the coding app's left panel, above the tree. The projects are Pi Roam's own, so opening one,
starting sessions in it, Rename, Archive and Delete work as they do in the tree.

## What it does

- **Filter by name**: any part of the name, in any case.
- **Choose projects** (in the filter menu): tick the projects the list shows. Unticking one only leaves it out of this
  list. The choice is kept on the device, and projects made later show until you untick them.
- **Filter menu**: by activity (working now, needs attention, active in the last 7 days, no sessions yet), by root
  folder, and the order (name or latest activity). Your choices are kept on the device; the name you typed is not.
- **+ (Add root folder)**: pick a folder, and every folder directly inside it is listed ticked. Untick what you don't
  want, then add the rest. Each becomes a project named after its folder. Folders that are projects already are left
  out, and hidden folders (`.git`) aren't listed. Closing the sheet stops before the next project.
- **Rename**: a project's ⋯ menu, or right click. The folder on disk keeps its name.

## Limits

- It lists projects right below the panel's root, not projects inside other places. Those stay in the tree.
- The tree below still shows the same projects; a plugin can't take rows out of it. Opening a project in one opens it
  in the other.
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

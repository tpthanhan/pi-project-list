// The page facet: the Home chat and Projects groups of the coding app's left panel, above its tree, and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { HomeChat } from "./home-chat.tsx";
import { messages } from "./messages.ts";
import { projectListPlugin } from "./plugin.ts";
import { ProjectsSection } from "./projects-section.tsx";

export default defineFacet((_host, self) => {
	// Pinned is 10 and the tree 50.
	self.contribute(CodingRailSections, [
		{ slot: "body", part: projectListPlugin.id("home-chat"), order: 15, component: HomeChat },
		{ slot: "body", part: projectListPlugin.id("projects"), order: 20, component: ProjectsSection },
	]);
	self.contribute(Translations, messages.translations);
});

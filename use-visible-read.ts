// Reads again while someone may be looking: when the caller shows, when the window gets the focus back and every
// `every` ms while the page is visible. Git tells nobody of a change made in a terminal, so the page asks.

import { useEffect } from "react";

/** Calls `read` so while the caller is mounted (`undefined`: not yet); `read` is one function while it reads the same. */
export function useVisibleRead(read: (() => Promise<void>) | undefined, every: number): void {
	useEffect(() => {
		if (read === undefined) return;
		const ask = () => {
			if (document.visibilityState === "visible") void read();
		};
		ask();
		const timer = setInterval(ask, every);
		window.addEventListener("focus", ask);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", ask);
		};
	}, [read, every]);
}

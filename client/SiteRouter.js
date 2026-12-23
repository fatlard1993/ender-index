import { Router } from '@vanilla-bean/components';

import { navigate, routeOf, underMod } from './route';

/**
 * The router of a site served under a base: its path is the page's below the base. A mod's documents have addresses
 * under the mod's own, which its one page shows: going between them asks the page standing there to `follow`, rather
 * than drawing it again.
 */
export default class SiteRouter extends Router {
	get path() {
		return routeOf(location);
	}

	set path(route) {
		navigate(route);
	}

	pathToRoute(path) {
		return super.pathToRoute(underMod(path)?.mod ?? path);
	}

	parseRouteParameters(path = this.path) {
		const { mod, doc } = underMod(path) ?? {};

		return { ...super.parseRouteParameters(mod ?? path), ...(doc ? { doc } : {}) };
	}

	renderView(route) {
		const at = underMod(this.path);

		if (this.view?.follow && at && at.mod === underMod(this.currentPath)?.mod) {
			this.currentPath = this.path;
			this.view.follow({ doc: at.doc, hash: location.hash });
		} else super.renderView(route);
	}
}

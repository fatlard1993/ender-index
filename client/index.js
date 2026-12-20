import { Notify, Page, Router, View } from '@vanilla-bean/components';

import AuthorsPage from './AuthorsPage';
import FindingsPage from './FindingsPage';
import CollectionBar from './CollectionBar';
import GetPage from './GetPage';
import InstancesPage from './InstancesPage';
import JoinPage from './JoinPage';
import MinePage from './MinePage';
import ModPage from './ModPage';
import PackPage from './PackPage';
import PacksPage from './PacksPage';
import SearchPage from './SearchPage';
import SettingsPage from './SettingsPage';
import { PLAIN_PAGE } from './pageData';
import { local, takeKey, upgradedTo } from './local';
import { ROUTES, addressOf, followLinks, hashRoute, navigate, routeOf } from './route';

import '@vanilla-bean/components/app/reloadOnBuild';
import { HOME_TITLE, pageTitle } from './pageTitle';

/** The router of a site served under a base: its path is the page's below the base. */
class SiteRouter extends Router {
	get path() {
		return routeOf(location);
	}

	set path(route) {
		navigate(route);
	}
}

takeKey();

local.ready().then(served => {
	const upgraded = served && upgradedTo(local.ender?.version);

	if (upgraded) new Notify({ intent: 'success', content: `ender is now ${upgraded}` });
});

const shared = hashRoute(location.hash);

if (shared) history.replaceState(null, '', addressOf(shared));

followLinks();
document.getElementById(PLAIN_PAGE)?.remove();

new Page({
	appendTo: document.body,
	append: new View({
		append: [
			new SiteRouter({
				mode: 'history',
				// The site follows its own links (followLinks), under a base the Router doesn't know
				routeLinks: false,
				views: {
					[ROUTES.mods]: SearchPage,
					[ROUTES.packs]: PacksPage,
					[ROUTES.pack]: PackPage,
					[ROUTES.get]: GetPage,
					[ROUTES.join]: JoinPage,
					[ROUTES.authors]: AuthorsPage,
					[ROUTES.authorsPart]: AuthorsPage,
					[ROUTES.findings]: FindingsPage,
					[ROUTES.findingsPart]: FindingsPage,
					[ROUTES.instances]: InstancesPage,
					[ROUTES.settings]: SettingsPage,
					[ROUTES.mine]: MinePage,
					[ROUTES.mod]: ModPage,
				},
				onRenderView: () => (document.title = pageTitle(HOME_TITLE)),
			}),
			new CollectionBar(),
		],
	}),
});

import { Link } from '@vanilla-bean/components';

import { licenseIn } from './licenseWords';
import { readmeSources } from './search';
import { Meta } from './ui';

/** What GitHub and GitLab answer for a license file they cannot match to a license they know: that there is one. */
const UNNAMED = /^(noassertion|other)$/i;

/** Where a license is kept, the likeliest first. */
const FILES = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'COPYING'];

const named = new Map();

/** The license file of a repository whose host does not name its license: where to read it, and what it is if it says. */
const fileOf = entry => {
	const key = `${entry.host ?? 'github'}:${entry.repo}`;

	if (!named.has(key)) {
		const sources = readmeSources(entry, null);
		const read = async () => {
			for (const file of FILES) {
				const response = await fetch(sources.raw(file, { root: true }));

				if (response.ok) return { page: sources.page(file, { root: true }), name: licenseIn(await response.text()) };
			}

			return undefined;
		};
		const reading = read();

		named.set(key, reading);
		reading.catch(() => named.delete(key));
	}

	return named.get(key);
};

/**
 * A repository's license, as its host names it; where its host only knows there is one, what its license file says it
 * is, linked to the file, and nothing until that is read or where there is none to read.
 */
export const licenseOf = (entry, license) => {
	if (!license) return [];
	if (!UNNAMED.test(license)) return [new Meta({ tag: 'span', textContent: license })];

	const said = new Meta({ tag: 'span', style: { display: 'none' } });

	fileOf(entry)
		.then(found => {
			if (!found) return;

			said.content(new Link({ href: found.page, target: '_blank', textContent: found.name ?? 'Its own license' }));
			said.elem.style.display = '';
		})
		.catch(() => {});

	return [said];
};

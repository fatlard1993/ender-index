import { createHash } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The site's IndexNow key. It is public by design: search engines that take IndexNow (Bing, Yandex, Naver, Seznam)
 * read it from KEY_FILE on the site to believe a submission comes from the site's owner, and a key file under a path
 * vouches only for the addresses under that path.
 */
export const INDEXNOW_KEY = '622df69c5dbd265ff495feb1b2774a40';

export const KEY_FILE = `${INDEXNOW_KEY}.txt`;

/** Each page's fingerprint, by its address under the site, published beside the pages for the next build to compare. */
export const MANIFEST_FILE = 'indexnow.json';

/** The most addresses IndexNow takes in one request. */
export const MOST_PER_REQUEST = 10_000;

/** What a page says, as a short fingerprint: its words and links, not the site's scripts around them, which every build renames. */
export const fingerprint = said => createHash('sha256').update(JSON.stringify(said)).digest('hex').slice(0, 12);

/**
 * The addresses whose page is new or says something else than in the previous build's manifest. None when there is no
 * previous manifest: the first build only sets the baseline, since a search engine has the sitemap for the rest.
 */
export const changedAddresses = (previous, current, site) => {
	if (!previous || typeof previous !== 'object' || Object.keys(previous).length === 0) return [];

	return Object.entries(current)
		.filter(([path, print]) => previous[path] !== print)
		.map(([path]) => new URL(path, site).href);
};

/** The requests to send IndexNow for those addresses, each one's body at most MOST_PER_REQUEST of them. */
export const submissions = (addresses, site) => {
	const { host } = new URL(site);
	const bodies = [];

	for (let start = 0; start < addresses.length; start += MOST_PER_REQUEST)
		bodies.push({
			host,
			key: INDEXNOW_KEY,
			keyLocation: new URL(KEY_FILE, site).href,
			urlList: addresses.slice(start, start + MOST_PER_REQUEST),
		});

	return bodies;
};

const readManifest = async file => {
	try {
		return await Bun.file(file).json();
	} catch {
		return undefined;
	}
};

if (import.meta.main) {
	const [previousFile, currentFile, out, site] = process.argv.slice(2);

	if (!out || !URL.canParse(site)) {
		console.error(
			"bun scripts/indexNow.js <previous manifest> <this build's manifest> <folder for the requests> <site address>",
		);
		process.exit(2);
	}

	const previous = await readManifest(previousFile);
	const current = await readManifest(currentFile);

	if (!current) {
		console.error(`This build wrote no IndexNow manifest at ${currentFile}, so nothing is sent to search engines`);
		process.exit(1);
	}

	const changed = changedAddresses(previous, current, site);
	const bodies = submissions(changed, site);

	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	for (const [at, body] of bodies.entries()) await Bun.write(join(out, `request-${at + 1}.json`), JSON.stringify(body));

	console.log(
		previous
			? `${changed.length} of ${Object.keys(current).length} pages are new or changed since the last deploy: ${bodies.length} IndexNow requests`
			: 'No earlier IndexNow manifest on the site: this deploy sets the baseline and sends nothing',
	);
}

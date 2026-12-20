import { attribute, text } from './markup';
import { hrefOf, ROUTES } from './route';
import { LOADERS, byLevel, findingLabel, guideOf, rangeLabel, secretsSentence } from './search';

/**
 * What a mod's page answers before its tabs, as HTML: whether it is safe, as findings, and its versions for each
 * loader. The build writes it into the page's plain HTML, and the page's script shows the same, so a search engine
 * reads the answers whether or not it runs the script.
 */

/** Words joined as a sentence lists them: `a`, `a and b`, `a, b and c`. */
export const listed = words =>
	words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export const RELEASE = /\d+(?:\.\d+)+/;

export const byRelease = (a, b) => {
	const [left, right] = [a, b].map(version => version.split('.').map(Number));

	for (let at = 0; at < Math.max(left.length, right.length); ++at)
		if ((left[at] ?? 0) !== (right[at] ?? 0)) return (left[at] ?? 0) - (right[at] ?? 0);

	return 0;
};

/** Where a range of game versions starts, for ordering ranges; a range naming no version starts nowhere. */
export const startOf = range => range.match(RELEASE)?.[0] ?? '0';

/**
 * The newest game version a mod's jars name, where the newest of their ranges starts, as its versions list orders them:
 * a range's upper bound, as 26.4 in `[26.3, 26.4)`, may be one no jar runs on. Undefined where they name none.
 */
export const newestVersion = targets =>
	targets
		.flatMap(target => rangeLabel(target.minecraft).split(', '))
		.filter(range => RELEASE.test(range))
		.map(startOf)
		.toSorted((a, b) => byRelease(b, a))[0];

/**
 * Where its author publishes it on Modrinth for a newer game version than any jar the index read names: the newest
 * there, and its loaders; undefined where Modrinth names none newer.
 */
export const publishedNewer = entry => {
	const elsewhere = entry.modrinth?.minecraft;
	const newest = newestVersion(entry.targets ?? []);

	return elsewhere && (!newest || byRelease(elsewhere, newest) > 0) ? entry.modrinth : undefined;
};

const HOST_NAMES = { github: 'GitHub', codeberg: 'Codeberg', gitlab: 'GitLab' };

/** The host whose releases the index read a mod's game versions from, which may not be all its author publishes. */
export const hostName = ({ host = 'github' }) => HOST_NAMES[host] ?? host;

export const loaderNames = targets => [
	...new Set(
		targets
			.map(target => target.loader)
			.filter(Boolean)
			.map(loader => LOADERS[loader] ?? loader),
	),
];

export const NOTHING_FOUND =
	'A scan of its latest jar found none of what the index looks for, as talking to the internet or starting other programs.';

export const NOT_A_VERDICT =
	'A finding is not a verdict: an update checker reaches the network, and the index approves and rejects nothing.';

const findingsLink = () => `<a href="${attribute(hrefOf(ROUTES.findings))}">What findings mean</a>`;

/**
 * Is it safe: what its latest jar's scan found, each finding with what it usually means, said as findings. With
 * `alarmsShown`, it leaves out what the page's alarms above it say already: a known-bad jar, the logins its code
 * names, what its latest release gained, and a jar changed after publishing.
 */
export const safetySection = (entry, name, { alarmsShown = false } = {}) => {
	const { latest } = entry;
	const reached = byLevel([...(latest.capabilities ?? []), ...(latest.warnings ?? [])]);
	const nothing = reached.length === 0 && (latest.secrets ?? []).length === 0;
	const told = said => (alarmsShown ? [] : said);

	return [
		`<h2>${text(`Is ${name} safe?`)}</h2>`,
		...told(
			(latest.knownBad ?? []).length > 0
				? [
						`<p>${text(`Its latest jar is on the index's known-bad list: ${latest.knownBad.join(', ')}. ender will not install it.`)}</p>`,
					]
				: [],
		),
		nothing
			? `<p>${text(`${NOTHING_FOUND} A finding is not a verdict, and neither is finding none: the index approves and rejects nothing.`)} ${findingsLink()}</p>`
			: `<p>${text(`What a scan of its latest jar finds its code can reach. ${NOT_A_VERDICT}`)} ${findingsLink()}</p>`,
		...told((latest.secrets ?? []).length > 0 ? [`<p>${text(secretsSentence(latest.secrets))}</p>`] : []),
		...(reached.length > 0
			? [
					`<ul>${reached
						.map(finding => {
							const { label, meaning } = guideOf(finding);

							return `<li>${text(`It ${label}${meaning ? `: ${meaning}` : ''}.`)}</li>`;
						})
						.join('')}</ul>`,
				]
			: []),
		...told(
			(latest.gained ?? []).length > 0
				? [`<p>${text(`New in its latest release: ${listed(latest.gained.map(findingLabel))}.`)}</p>`]
				: [],
		),
		...told(entry.replaced ? ['<p>A jar in one of its releases was changed after publishing.</p>'] : []),
	].join('');
};

/**
 * The game versions a loader's jars name, newest first, each once. A jar naming no version is said as any version
 * only where no jar for that loader names one, since beside named versions it reads as covering every one.
 */
const loaderRanges = ranges => {
	const named = [...new Set(ranges)].filter(range => RELEASE.test(range));

	return named.length > 0 ? named.toSorted((a, b) => byRelease(startOf(b), startOf(a))) : [...new Set(ranges)];
};

/** Where its author publishes newer builds on Modrinth than its jars here: what for, and that the index read none of them. */
const publishedElsewhere = entry => {
	const newer = publishedNewer(entry);

	if (!newer) return '';

	const loaders = listed(newer.loaders.map(loader => LOADERS[loader] ?? loader));

	return `<p>${text(`On Modrinth, its author publishes it for Minecraft ${newer.minecraft}${loaders ? ` on ${loaders}` : ''}: builds the index has not read or scanned.`)} <a href="${attribute(`https://modrinth.com/mod/${encodeURIComponent(newer.slug)}`)}">Its Modrinth page</a></p>`;
};

/** Each loader it runs on, with the game versions its jars name for it, newest first, a line a search for both finds. */
export const versionsSection = (entry, name) => {
	const targets = entry.targets ?? [];
	const lines = loaderNames(targets).map(loader => {
		const ranges = targets
			.filter(target => (LOADERS[target.loader] ?? target.loader) === loader)
			.flatMap(target => rangeLabel(target.minecraft).split(', '));

		return `<li>${text(`${name} for ${loader}: Minecraft ${loaderRanges(ranges).join(', ')}`)}</li>`;
	});

	return lines.length === 0
		? ''
		: [
				`<h2>${text(`${name} versions and loaders`)}</h2>`,
				entry.fromSource
					? '<p>As its source declares them: its author has published no jar.</p>'
					: `<p>${text(`What its releases on ${hostName(entry)} name.${publishedNewer(entry) ? '' : ' A build its author publishes only elsewhere, as on Modrinth, is not counted here.'}`)}</p>`,
				`<ul>${lines.join('')}</ul>`,
				publishedElsewhere(entry),
			].join('');
};

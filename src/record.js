import { SCANNER_VERSION } from 'ender-launcher/scannerVersion';

/** Gradle publishes these beside the real artifact; none of them is a mod. */
const NOT_A_MOD = /-(sources|javadoc|dev|api|slim|shadow)\.jar$/i;

/** Raised when what an inspection records changes, so assets already recorded are read again. */
export const INSPECTION = 2;

/** The version of the scanner that read an asset: one read before scans said so was read by the first. */
export const scannedBy = asset => asset.scan?.version ?? 1;

/** Whether a newer scanner than the one that read this asset exists. */
export const outdated = asset => asset.scan !== undefined && scannedBy(asset) < SCANNER_VERSION;

/** Releases looked at per crawl, newest first. Older ones stay recorded but are no longer watched. */
export const WINDOW = 5;

/** Releases a host answers per page, and the pages of history read once per repository. */
export const PAGE = 30;
export const PAGES = 10;

/** Raised when more history should be read, so repositories already recorded have theirs read again. */
export const HISTORY = 1;

/** Game versions besides the window whose newest release is also looked at, newest first. */
export const VERSION_LIMIT = 24;

/** The game versions a release's tag or jar names mention, among those given. */
const versionsNamed = (release, gameVersions) =>
	new Set(
		[release.tag_name, ...modAssets(release).map(asset => asset.name)]
			.flatMap(name => name.split(/[^\d.]+/))
			.map(token => token.replace(/^\.+|\.+$/g, ''))
			.filter(token => gameVersions.has(token)),
	);

/**
 * The releases worth downloading: the newest few, and the newest naming each game version, leaving out any whose notes
 * opt it out. A project releasing per game version pushes its builds for older versions off the first page within
 * weeks, and those are what most instances run. The name only chooses what is downloaded; what a jar supports is still
 * read from the jar.
 */
export const watchedReleases = (releases, gameVersions = new Set()) => {
	const candidates = releases.filter(release => !release.draft && !release.opted_out && modAssets(release).length > 0);
	const watched = new Set(candidates.slice(0, WINDOW));
	const covered = new Set();

	for (const release of candidates) {
		const named = [...versionsNamed(release, gameVersions)].filter(version => !covered.has(version));

		if (named.length === 0 || covered.size >= VERSION_LIMIT) continue;

		for (const version of named) covered.add(version);
		watched.add(release);
	}

	return candidates.filter(release => watched.has(release));
};

/**
 * The tag of a release a host answered that the record has not caught up with: one it holds whose notes now opt it
 * out, or the newest with a mod jar when the record lacks it or a jar uploaded to it. Undefined when there is nothing new
 * to read.
 */
export const unreadRelease = (releases, record) => {
	const recorded = new Map((record?.releases ?? []).map(release => [release.tag, release]));
	const optedOut = releases.find(release => release.opted_out && recorded.has(release.tag_name));

	if (optedOut) return optedOut.tag_name;

	const [newest] = watchedReleases(releases);

	if (!newest) return undefined;

	const read = new Set(recorded.get(newest.tag_name)?.assets.map(asset => asset.id));

	return modAssets(newest).every(asset => read.has(asset.id)) ? undefined : newest.tag_name;
};

/** When a record's newest release was published, in milliseconds; 0 for one with none. */
export const newestPublished = record =>
	Math.max(0, ...(record?.releases ?? []).map(release => Date.parse(release.published) || 0));

/** The bytes came down and the reader could not open them; a later reader may. A download that failed has no hash. */
const readerFailed = asset => asset.error !== undefined && asset.sha256 !== undefined;

export const modAssets = release =>
	(release.assets ?? []).filter(asset => asset.name.endsWith('.jar') && !NOT_A_MOD.test(asset.name));

/** The kinds of open issue a mod's page counts, by the words its tracker's labels use for them. */
export const ISSUE_KINDS = {
	bug: /^(bugs?|defect|broken|regression)$/,
	crash: /^(crash|crashes|crashing)$/,
	request: /^(enhancements?|features?|requests?|suggestions?|ideas?|proposals?)$/,
};

/** The kind in ISSUE_KINDS a tracker's label names by one of its words, such as "Type: Bug"; undefined for none. */
export const issueKindOf = name => {
	const words = name.toLowerCase().split(/[^a-z]+/);

	return Object.keys(ISSUE_KINDS).find(kind => words.some(each => ISSUE_KINDS[kind].test(each)));
};

/**
 * A repository's open issues as its page counts them: all, its open pull requests, and each kind in ISSUE_KINDS by
 * the label of that kind with the most open issues, as an issue often carries two labels of one kind. Undefined when
 * the repository keeps no issues, or the answer did not say.
 */
export const issuesOf = issues => {
	if (!issues?.enabled) return undefined;

	const kinds = Object.fromEntries(
		Object.keys(ISSUE_KINDS)
			.map(kind => [
				kind,
				Math.max(
					0,
					...(issues.labels ?? []).filter(label => issueKindOf(label.name) === kind).map(label => label.open),
				),
			])
			.filter(([, open]) => open > 0),
	);

	return { open: issues.open, pulls: issues.pulls, ...kinds };
};

const about = (repo, host) => ({
	repo: repo.full_name,
	host,
	description: repo.description ?? undefined,
	stars: repo.stargazers_count,
	archived: repo.archived,
	license: repo.license?.spdx_id ?? undefined,
	created: repo.created_at,
	pushed: repo.pushed_at,
	forkOf: repo.parent?.full_name,
	topics: repo.topics?.length > 0 ? repo.topics : undefined,
	issues: issuesOf(repo.issues),
});

/**
 * Keep a record's stars, last push, open issues and download counts as recorded until they are COUNTS_EVERY old: they move with
 * every crawl, and taken hourly they made most of the index's history. Releases and jars are untouched, so a new one
 * lands as soon as it is seen. Answers whether the counts were taken now, so the caller notes when.
 */
export const holdCounts = (record, recorded, countedAt, now, every) => {
	if (!recorded || !countedAt || Date.parse(now) - Date.parse(countedAt) >= every) return true;

	record.stars = recorded.stars;
	record.pushed = recorded.pushed;
	record.issues = recorded.issues;

	const downloads = new Map(
		(recorded.releases ?? []).flatMap(release => release.assets ?? []).map(asset => [asset.id, asset.downloads]),
	);

	for (const asset of record.releases.flatMap(release => release.assets ?? [])) {
		if (downloads.get(asset.id) !== undefined) asset.downloads = downloads.get(asset.id);
	}

	return false;
};

/** The most of a release's notes kept: a changelog generated from every commit can run to tens of thousands. */
export const NOTES_KEPT = 4000;

/** A release's notes as its author wrote them, cut at a line past the length kept; none when it has none. */
export const notesOf = body => {
	const text = (body ?? '').replaceAll('\r\n', '\n').trim();

	if (text === '') return undefined;
	if (text.length <= NOTES_KEPT) return text;

	const cut = text.slice(0, NOTES_KEPT);

	return `${cut.slice(0, Math.max(cut.lastIndexOf('\n'), NOTES_KEPT / 2))}\n\n...`;
};

/**
 * Bring a repository's record up to date with what its releases now carry.
 *
 * `inspect` downloads one asset and returns its sha256, the mods it declares and its scan. An asset
 * is inspected once, when first seen, and again only when the host reports a different asset under the
 * same name, or the same asset leading somewhere else: a GitLab link keeps its id when its URL is edited.
 * Different bytes from either keep the old hash in `replaced`, because a release changed after people
 * installed it is the thing most worth knowing about. A release whose notes opt it out is dropped from the record.
 * An asset read by an older scanner is read again only when `rescan` asks for it.
 */
export const updateRecord = async ({
	record,
	repo,
	releases,
	now,
	inspect,
	host = 'github',
	gameVersions,
	rescan = () => false,
}) => {
	const events = [];
	const known = new Map(structuredClone(record?.releases ?? []).map(release => [release.tag, release]));
	const watched = watchedReleases(releases, gameVersions);

	for (const release of releases) {
		if (release.opted_out && known.delete(release.tag_name))
			events.push({ type: 'left', repo: repo.full_name, tag: release.tag_name });
	}

	for (const release of watched) {
		const recorded = known.get(release.tag_name) ?? {
			tag: release.tag_name,
			published: release.published_at,
			prerelease: release.prerelease,
			assets: [],
		};
		const notes = notesOf(release.body);

		if (notes) recorded.notes = notes;
		else delete recorded.notes;

		const current = modAssets(release);
		const currentIds = new Set(current.map(asset => asset.id));

		for (const asset of current) {
			// A GitHub re-upload keeps the name under a new id. GitLab allows several links to files of one
			// name, so a name alone is matched only to an asset that has left the release.
			const existing =
				recorded.assets.find(candidate => candidate.id === asset.id) ??
				recorded.assets.find(candidate => candidate.name === asset.name && !currentIds.has(candidate.id));

			if (
				existing?.id === asset.id &&
				existing.url === asset.browser_download_url &&
				existing.inspection === INSPECTION &&
				existing.metadataError === undefined &&
				!readerFailed(existing) &&
				!(outdated(existing) && rescan(existing))
			) {
				if (asset.download_count !== undefined) existing.downloads = asset.download_count;

				continue;
			}

			let inspected;

			try {
				inspected = await inspect(asset);
			} catch (error) {
				inspected = { error: error.message };
			}

			const entry = {
				id: asset.id,
				name: asset.name,
				url: asset.browser_download_url,
				size: asset.size,
				downloads: asset.download_count,
				inspection: INSPECTION,
				...inspected,
			};

			if (existing === undefined) {
				recorded.assets.push(entry);
				events.push({
					type: inspected.error ? 'failed' : 'new',
					repo: repo.full_name,
					tag: release.tag_name,
					asset: asset.name,
					error: inspected.error,
				});

				continue;
			}

			const changed = existing.sha256 !== undefined && existing.sha256 !== entry.sha256;

			entry.replaced = [
				...(existing.replaced ?? []),
				...(changed ? [{ id: existing.id, sha256: existing.sha256, until: now }] : []),
			];

			if (entry.replaced.length === 0) delete entry.replaced;

			recorded.assets[recorded.assets.indexOf(existing)] = entry;

			if (changed) events.push({ type: 'swapped', repo: repo.full_name, tag: release.tag_name, asset: asset.name });
			else if (entry.scan?.version !== existing.scan?.version)
				events.push({ type: 'rescan', repo: repo.full_name, tag: release.tag_name, asset: asset.name });
		}

		for (const asset of recorded.assets) {
			if (asset.gone === undefined && !currentIds.has(asset.id)) {
				asset.gone = now;
				events.push({ type: 'gone', repo: repo.full_name, tag: release.tag_name, asset: asset.name });
			}
		}

		known.set(release.tag_name, recorded);
	}

	if (known.size === 0) return { record: undefined, events };

	return {
		record: {
			...about(repo, host),
			releases: [...known.values()].sort((a, b) => Date.parse(b.published) - Date.parse(a.published)),
		},
		events,
	};
};

/**
 * A repository its host answers 404 for was deleted or made private. Its record is kept, marked, since a
 * private repository can come back, and that is news only the first time it is seen.
 */
export const vanish = ({ record, name, now }) =>
	record === undefined || record.gone !== undefined
		? { record, events: [] }
		: { record: { ...record, gone: now }, events: [{ type: 'vanished', repo: name }] };

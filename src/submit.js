import { join } from 'node:path';

import { SCANNER_VERSION } from 'ender-launcher/scannerVersion';
import {
	DATA,
	HOSTS,
	SUBMITTED_PACKS,
	crawl,
	packRecordPath,
	parseLine,
	readJson,
	readLines,
	readOptedOut,
	readRenames,
	recordPath,
	renamedLine,
	writeJson,
	writeLists,
} from './crawl';
import { lineOf } from './modrinth';
import { unreadRelease } from './record';
import { OPT_OUT } from './optOut';
import { readWithheld, withheldReason } from './withheld';
import { crawlPack } from './packs';

const SITE = 'https://fatlard1993.github.io/ender-index';

const GIST_ID = /^[\da-f]{20,40}$/i;

const REPO = /^[\w.-]+\/[\w.-]+$/;

/**
 * The packs.txt line a player's answer names: a gist by its link or `gist:<id>`, or a GitHub repository by its link,
 * `gh:owner/repo` or `owner/repo`. Undefined for anything else.
 */
export const packLineOf = answer => {
	const text = answer
		.trim()
		.replace(/[#?].*$/, '')
		.replace(/(\.git|\/)$/, '');
	const gist = text.match(/^(?:gist:|https?:\/\/gist\.github\.com\/(?:[\w-]+\/)?)([\da-f]+)$/i)?.[1];

	if (gist) return GIST_ID.test(gist) ? `gist:${gist.toLowerCase()}` : undefined;

	const repo = text.replace(/^(?:gh:|https?:\/\/(?:www\.)?github\.com\/)/i, '');

	return REPO.test(repo) && !repo.split('/').some(part => /^\.+$/.test(part)) ? repo : undefined;
};

/** What an issue form answered under a heading, `_No response_` being no answer. */
export const answerOf = (body, heading) => {
	const found = (body ?? '')
		.match(new RegExp(`^### ${heading}\\s*\\n([\\s\\S]*?)(?=^### |(?![\\s\\S]))`, 'm'))?.[1]
		?.trim();

	return found && found !== '_No response_' ? found : undefined;
};

/** A pack's page on the site, by the path the site routes, as it spells it: pack/host/owner/name. */
export const pageUrl = pack => {
	const split = pack.repo.indexOf('/');

	return `${SITE}/pack/${pack.host ?? 'github'}/${encodeURIComponent(pack.repo.slice(0, split))}/${encodeURIComponent(pack.repo.slice(split + 1))}`;
};

/**
 * Read the pack an issue submits and, when there is one, list it: its line kept in submitted-packs.txt for every
 * crawl after, its record written, and the site's lists rebuilt. Answers what to tell the issue, and whether it is done.
 */
export const submitPack = async (body, { scratch, crawl = crawlPack, withheld = () => readWithheld(DATA) } = {}) => {
	const answer = answerOf(body, 'Pack');
	const line = answer && packLineOf(answer);

	if (!line) {
		return {
			listed: false,
			say: `${answer ? `\`${answer}\` is not` : 'The form names no'} pack the index can read: give a gist's link, or a GitHub repository's. Edit the issue and it is read again.`,
		};
	}

	const withheldFor = withheldReason(await withheld(), line);

	if (withheldFor !== undefined) return { listed: false, say: `${line} is withheld from the index: ${withheldFor}` };

	const pack = await crawl(line, { scratch, asked: true });

	if (!pack) {
		return {
			listed: false,
			say: `${line} holds no pack: the index reads an ender.pack.json, a packwiz pack.toml, a CurseForge minecraftinstance.json or a CurseForge manifest.json at the root of its default branch, a gist's ender.pack.json, or a .mrpack in its newest release. Edit the issue once it has one and it is read again.`,
		};
	}

	const submitted = await readLines(SUBMITTED_PACKS);

	if (!submitted.includes(line)) {
		await Bun.write(
			join(DATA, SUBMITTED_PACKS),
			`# Packs players asked the index to list\n${[...submitted, line].sort().join('\n')}\n`,
		);
	}

	await writeJson(packRecordPath(line), pack);

	await writeLists();

	return {
		listed: true,
		say: `Listed: ${pageUrl(pack)}\n\nThe index reads it again with every crawl, each hour, so changes to it show within the hour.`,
	};
};

/**
 * The repos.txt line a player's answer names: a GitHub, Codeberg or GitLab repository by its link, or a GitHub one as
 * `gh:owner/repo` or `owner/repo`. Undefined for anything else.
 */
export const modLineOf = answer => {
	const text = answer.trim().replace(/[#?].*$/, '');

	if (/^https?:\/\//i.test(text)) return lineOf(text);

	const repo = text.replace(/^gh:/i, '').replace(/(\.git|\/)$/, '');

	return REPO.test(repo) && !repo.split('/').some(part => /^\.+$/.test(part)) ? repo : undefined;
};

export const modUrl = ({ host = 'github', repo }) => {
	const split = repo.lastIndexOf('/');

	return `${SITE}/mod/${host}/${encodeURIComponent(repo.slice(0, split))}/${encodeURIComponent(repo.slice(split + 1))}`;
};

const listingOf = async line => {
	const { host, name } = parseLine(renamedLine(await readRenames(), line));
	const entries = await readJson(join(DATA, 'search.json'), []);

	return entries.find(entry => (entry.host ?? 'github') === host && entry.repo.toLowerCase() === name.toLowerCase());
};

/** Whether the crawl just found this repository opting out. */
const optingOut = async line => renamedLine(await readRenames(), line) in (await readOptedOut());

/** A line kept in repos.txt, which a line added by hand opts into, so every crawl after reads it too. */
const optIn = async line => {
	const path = join(DATA, 'repos.txt');
	const lines = (await Bun.file(path).text()).split('\n').filter(Boolean);
	const comments = lines.filter(text => text.startsWith('#'));
	const repos = lines.filter(text => !text.startsWith('#'));

	if (repos.some(text => text.toLowerCase() === line.toLowerCase())) return;

	await Bun.write(path, `${[...comments, ...[...repos, line].sort((a, b) => a.localeCompare(b))].join('\n')}\n`);
};

/** The newest release with a mod jar on a listed mod's host that its record has not read; one request to its host. */
const unreadOnHost = async ({ host = 'github', repo }) =>
	unreadRelease(await HOSTS[host].releases(repo), await readJson(recordPath({ host, name: repo })));

/**
 * Crawl the mod an issue names and, when it has a release with a mod jar, list it, its line kept for every crawl
 * after. Answers what to tell the issue, and whether it is listed; `failed` when the crawl itself could not finish.
 *
 * A mod the index lists already is the fast track: it is crawled now rather than at the next hourly crawl, but only
 * when its host has a release with a jar the record has not read, so asking again costs one request and no crawl.
 * Anyone may ask: the issue names the repository and nothing else, and what is recorded is read from its host.
 */
export const submitMod = async (
	body,
	{
		crawlOne = line => crawl({ only: [line] }),
		listed = listingOf,
		keep = optIn,
		optedOut = optingOut,
		withheld = () => readWithheld(DATA),
		unread = unreadOnHost,
	} = {},
) => {
	const answer = answerOf(body, 'Mod');
	const line = answer && modLineOf(answer);

	if (!line) {
		return {
			listed: false,
			say: `${answer ? `\`${answer}\` is not` : 'The form names no'} repository the index can read: give its link on GitHub, Codeberg or GitLab. Edit the issue and it is read again.`,
		};
	}

	const withheldFor = withheldReason(await withheld(), renamedLine(await readRenames(), line));

	if (withheldFor !== undefined) return { listed: false, say: `${line} is withheld from the index: ${withheldFor}` };

	const before = await listed(line);
	const fresh = before && (await unread(before));

	if (before && !fresh) {
		return {
			listed: true,
			say: `Nothing new to read: ${modUrl(before)} already has every jar on ${line}'s newest release. A newer one is read by the hourly crawl, or now by asking again once it is out.`,
		};
	}

	if ((await crawlOne(line)) !== 0)
		return { listed: false, failed: true, say: `${line} could not be crawled just now.` };

	if (await optedOut(line)) {
		return {
			listed: false,
			say: `${line} opts out of the index with the \`${OPT_OUT}\` topic, so it is not listed. Once its author removes the topic, edit the issue and it is read again.`,
		};
	}

	const entry = await listed(line);

	if (!entry) {
		return {
			listed: false,
			say: `${line} has no release with a mod jar the index can read, and no source it can build. It lists a repository whose newest release attaches a Fabric, Quilt, Forge or NeoForge jar. Edit the issue once it has one and it is read again.`,
		};
	}

	await keep(line);

	if (before) {
		return {
			listed: true,
			say: `Read ${fresh}: ${modUrl(entry)}\n\nIt is in the index now; a launcher's copy of the index catches up within minutes.`,
		};
	}

	return {
		listed: true,
		say: `Listed: ${modUrl(entry)}\n\nThe index checks for new releases with every crawl, each hour, so a new version shows within the hour.`,
	};
};

/**
 * Read the mod an issue names again, every jar an older scanner read read by the newest. Anyone may ask: it costs one
 * repository's downloads, and changes no finding but by reading the jar again.
 */
export const submitRescan = async (
	body,
	{ crawlOne = line => crawl({ only: [line], rescan: 'full' }), listed = listingOf } = {},
) => {
	const answer = answerOf(body, 'Mod');
	const line = answer && modLineOf(answer);

	if (!line) {
		return {
			listed: false,
			say: `${answer ? `\`${answer}\` is not` : 'The form names no'} repository the index can read: give its link on GitHub, Codeberg or GitLab. Edit the issue and it is read again.`,
		};
	}

	if (!(await listed(line))) return { listed: false, say: `${line} is not in the index, so it has nothing to rescan.` };
	if ((await crawlOne(line)) !== 0)
		return { listed: false, failed: true, say: `${line} could not be crawled just now.` };

	const entry = await listed(line);

	return {
		listed: true,
		say: `Read again with scanner version ${SCANNER_VERSION}: ${modUrl(entry)}\n\nEach jar's findings on its page say which scanner read them.`,
	};
};

/**
 * Exits 3 when the issue names no mod or pack it can list: the issue is told why, and stays open to be edited. Exits 1
 * when the crawl could not finish.
 */
if (import.meta.main) {
	const answering = async () => {
		if (process.env.MOD_BODY) return submitMod(process.env.MOD_BODY);
		if (process.env.RESCAN_BODY) return submitRescan(process.env.RESCAN_BODY);

		return submitPack(process.env.PACK_BODY, { scratch: join(DATA, '..', '.cache', 'submit') });
	};
	const { listed, failed, say } = await answering();

	await Bun.write(process.env.SUBMIT_SAY ?? Bun.stdout, `${say}\n`);
	if (failed) process.exit(1);

	process.exit(listed ? 0 : 3);
}

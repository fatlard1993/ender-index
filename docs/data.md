# What is recorded

For the newest five releases that carry a jar, and past those the newest that names each game version in its tag or a jar's name, so a mod released per game version keeps its older builds installable. Every mod jar among them is downloaded once and recorded with:

- its sha256, computed from the download
- the mods it declares, read from the built jar rather than the source, because only the build has filled in the version and the game versions: loader, id, version, name, Minecraft range, client or both, and required dependencies
- what it adds: its blocks, items, entities and the like by name, the kinds of data it carries, like recipes, loot tables and worldgen, and whether it has shaders
- its icon, its download count, and the support links in its metadata
- what its code can reach, by [ender](https://github.com/fatlard1993/ender-launcher)'s scanner: `exec`, `classloading`, `native`, `network`, `unsafe`, each with the classes and calls that grant it, plus the hosts its strings name
- what it warns of, which can go either way: a chat `webhook`, the `session` token, `persistence` past the game, the `clipboard`, code `hidden` under other names, an entry point reaching anything in its static `initializer`, and a `zip` two readers would read differently
- on GitHub, the classes reaching the network or other programs that the repository at the release's tag has no source for, beside code that does have it (`unsourced`): one request for the tag's files per new release
- where other programs keep logins, if its code names any: Discord's token, a browser's saved logins, a wallet. No mod has a reason to, so ender will not install such a jar unless its player trusts it
- the version of the scanner that read it

The same scanner runs in the client when it installs and updates a mod, so a finding here and a finding there mean the same thing. A jar keeps the findings of the scanner that read it: when the scanner learns more, old findings stay true, and a jar is read again only when someone [asks for a rescan](https://github.com/fatlard1993/ender-index/issues/new?template=rescan.yml) of its mod, or the `RESCAN` repository variable is set to `full` or `throttled` (a share of old jars each crawl, so new releases never wait), until it is removed.

With the releases, each repository is recorded with where its readme and pictures are, on GitHub its other documents by path and title, its contributors and how each takes support, its author's support links, and the project it was forked from. All but the last are read again weekly.

[What each finding means](https://fatlard1993.github.io/ender-index/findings), for players and for authors, is a page of the index. Its source is [`client/findings.md`](../client/findings.md).

**These are findings, not verdicts.** An update checker reaches the network; a performance mod uses `Unsafe`. Nothing here is approved or rejected. The one exception is [`data/known-bad.json`](https://github.com/fatlard1993/ender-index/blob/data/known-bad.json), a list of hashes with the reason each is there, which is a fact rather than a judgement.

**A release changed after it was published is recorded.** Assets are tracked by their host's asset id, so a jar re-uploaded under the same name is downloaded again. If the bytes differ, the old hash is kept under `replaced` and the crawl reports it as `swapped`. A jar deleted from its release is kept with the date it went missing under `gone`.

## How findings are shown

On a mod's page and its search card, each finding says how much it should make a player look, **Common**, **Worth a look** or **Unusual**, with what it usually means in a few plain words: "talks to the internet: usually update checks, skins, voice chat or telemetry". Opened, it gives the finding's own name, the classes and calls behind it, and the method each call is in. [What each finding means](https://fatlard1993.github.io/ender-index/findings) has the scale and every finding.

- **Alarms**, in red at the top of the page: a jar whose code names where other programs keep logins, which ender installs only once its player trusts it, and a jar on the known-bad list, which ender refuses from any source.
- **Libraries**: a finding only in a jar the mod carries says so, and one only in a package that looks like a library's says that is a guess.
- **Changes**: a release that found something the one before did not says so, and each jar says which scanner read it, with a way to ask for a rescan.
- **Author explanations**: a mod's author can explain a finding in their own words, looked over and approved before it shows, labelled as theirs and with the release it was written for. When a later jar reaches past what it covered, a call or a host it never mentioned, the page says so beside it.

# The data

```
data/index.json                 the data's shape version and each file a launcher reads, with its schema
data/repos.txt                  what is crawled, one owner/repo per line
data/modrinth-repos.txt         repositories known only from a Modrinth project's source link, crawled after the rest
data/renames.json               repositories renamed on their host, old name to new
data/known-bad.json             jars confirmed to do harm: [{ "sha256", "reason" }]
data/withheld.json              repositories withheld by hand, as takedowns, by repos.txt line: { "owner/repo" or "codeberg:owner/repo": "reason" }
data/mods/<owner>/<repo>.json   a GitHub repository and its watched releases
data/mods/codeberg.org/...      the same for Codeberg
data/mods/gitlab.com/...        and for GitLab
data/releases/...               each record's releases alone, beside it: what a launcher picks a jar by, a third of its size
data/docs/<owner>/<repo>.json   the words of a mod's documents, for the pages the site writes of them: see below
data/icons/<sha256>.<ext>       mods' icons, named by the hash of the image as kept
data/search.json                one summary per repository, for listing without fetching every record; `packs` is how many listed packs install it; `modrinth` is what its Modrinth project is published for, builds the index has not read
data/providers.json             each mod id's claimants, as placing a dependency weighs them, a fifth of search.json's size
data/changes.json               records whose releases changed in the last week, and when, so a launcher asks only for those
data/releases-seen.txt          what the lists last saw of each record's releases, to tell a change from a rewrite
data/tags.json                  the themes search offers, each with the tags folded into it and how many mods carry it
data/sources.json               each Modrinth mod's source repository, by its slug, to point a mod not indexed at its source
data/source-checks.json         when each such repository's source was last checked, and whether it builds
data/modrinth-funding.json      donation links from Modrinth, by repository
data/modrinth-versions.json     what each repository's Modrinth project is published for there, by repository: its slug, newest game release and loaders
data/modrinth-ids.json          Modrinth project ids, each to the repository its source links
data/modrinth-no-jars.json      repositories known from Modrinth with no jar in their newest releases, each by the day looked at
data/discovery-slices.json      where the nightly code search stopped, and the bands it searches in
data/named-packs.json           where the search for repositories that call themselves a modpack stands
data/packs.txt                  pack repositories found on their hosts
data/modrinth-packs.txt         packs known only from a Modrinth modpack's source link
data/submitted-packs.txt        packs players asked the index to list
data/modrinth-modpacks.txt      Modrinth modpacks listed from Modrinth itself, as modrinth:<author>/<slug>
data/packs/<owner>/<repo>.json  a pack repository and each pack format it has, with what Modrinth says of its mods
data/packs.json                 one summary per pack, for listing
data/pack-pages/<owner>/<repo>.json  a pack's page: each mod it names and where it comes from
data/packs/gist/<id>.json       a pack kept in a gist, by the gist's id
data/pack-pages/gist/<owner>/<id>.json  its page
data/packs/modrinth.com/<author>/<slug>.json  a modpack listed from Modrinth, with its .mrpack
data/pack-pages/modrinth.com/<author>/<slug>.json  its page
data/shots.json                 the player shots published, by the mods they show
data/shots/<n>.webp             each published shot's picture
data/interest.json              the players who asked, by mod and by what they asked for
data/notices.json               the notices drafted for authors, by mod, so each is drafted once
data/crashes.json               crashes players reported with ender crash --share: each player once, as a hash of their account, by mod, build, rule and pair, and each tracking issue
data/opted-out.json             repositories found opting out, each by the day it was last seen doing so
data/checks.json                when the crawl last looked at each repository's contributors, funding, pictures and counts
data/explanations.json          authors' explanations of their mods' findings, by mod and then by finding; {} until one is approved
```

A mod's page shows what its author's own issue tracker holds open, for a mod kept on GitHub, Codeberg or GitLab: its open issues and pull requests (merge requests, on GitLab), and its bugs, crashes and requests by the labels that name them (`bug`, `crash`, `enhancement`, `feature` and their like), each counted by its most used label of that kind, so at least that many. The counts are taken once a day. A tracker kept somewhere other than the repository's host is not counted. GitLab lists a project's labels only to a crawl with a token, so without `GITLAB_TOKEN` its kinds go uncounted and only its open issues and merge requests show.

Crash reports are informal, and kept apart from what mods declare. A player's `ender crash --share` files an issue naming only the rule ender's diagnosis matched, the mods it blamed with their builds, and the game; the `crashes` workflow counts it, from accounts at least 30 days old and only for a crash in a mod's own code or build (ender-launcher's `MOD_FAULTS`), not one from how the game was set up, answers it and closes it. Once three players have reported a mod, or two mods crashing together, the workflow opens one tracking issue for it, labelled `crash-tracking`, and keeps its counts up to date there; the mod's page links to it under "ender players reported". Closing the tracking issue settles it: the page stops saying so, and what the mod declares about its clashes stays the index's only word on them.

Suggestions are informal too, and kept apart the same way. At 50 and 100 hours of play in an instance, and whenever its player asks, ender offers the mods in it that are not yet affiliated (not libraries, not declared to go together through `suggests`, `recommends` or an optional dependency), the ones the index knows least go with anything first, and asks which really complement each other. Two mods of one owner can be suggested together. Their `ender suggest` files an issue naming only the mods they picked and the most hours played, a mark of play or 0, and the `suggestions` workflow counts each pair once per player, from accounts at least 30 days old, answers it and closes it. Once three players have suggested two mods, each mod's page lists the other under "Ender players run it with", with how many players and hours; the pair stops showing as soon as either mod's author declares it.

**A mod's documents** are the markdown files of its repository besides the readme, without those written for working on its code. A record on GitHub lists up to 150 of them in `docs`, in the order its page shows them: those the readme names in the readme's order, then the rest by folder, each called by its first heading. `docsMore` is how many more there are. They are looked for weekly, in the one request that also finds the pictures, and read again only when something was pushed since. A record without `docs` has not been looked at yet, or is on another host; the visitor's browser then asks that host for the list.

The site writes a page ahead, which a search engine can read, for each document that meets all of these, whoever wrote it:

- it is in the repository's `docs`, `doc`, `documentation` or `wiki` folder
- its host names the repository's license; without one, the author keeps every right to the words, and a visitor's browser reads them from the repository alone
- the mod's own page is offered to search engines: someone starred it, downloaded it 100 times, packed it, needs it or reported on it
- it is among the first 40 of the mod's, and no longer than 100,000 characters

`data/docs/` keeps the words of those meeting all but the third, which the site's build decides. They go when the mod leaves the index. Every other document has the same address and opens there all the same, read from its repository.

On GitHub Pages, a mod's page carries its own data, its entry and the mods it relates to, and its author's other mods are in a file of their own beside the pages, so a visit to a mod's page reads a few kilobytes and no listing. The search reads a copy of `search.json` the build puts beside the pages, so their visitors are not served the listing from the `data` branch, which every launcher reads. `ender web` and a local build carry neither, and read the branch's listing.

A record, trimmed:

```json
{
	"repo": "SwordfishBE/TravelBag",
	"host": "github",
	"description": "...",
	"stars": 1,
	"archived": false,
	"license": "MIT",
	"created": "...",
	"pushed": "...",
	"forkOf": null,
	"readme": "README.md",
	"pictures": ["docs/screenshot.png"],
	"funding": [{ "platform": "ko_fi", "url": "https://ko-fi.com/..." }],
	"contributors": { "commits": 9, "more": 0, "people": [{ "login": "...", "commits": 9, "funding": [] }] },
	"releases": [
		{
			"tag": "1.0.4",
			"published": "...",
			"prerelease": false,
			"assets": [
				{
					"id": 123,
					"name": "TravelBag-1.0.4.jar",
					"url": "https://github.com/.../TravelBag-1.0.4.jar",
					"size": 51234,
					"downloads": 40,
					"sha256": "...",
					"icon": "<sha256>.webp",
					"funding": [],
					"mods": [
						{
							"loader": "fabric",
							"id": "travelbag",
							"version": "1.0.4",
							"minecraft": ">=26.3 <26.4-",
							"environment": "*",
							"depends": ["fabricloader", "minecraft"]
						}
					],
					"content": { "names": { "item": ["Travel Bag"] }, "data": ["recipe"], "shaders": false },
					"scan": {
						"classes": 36,
						"jars": [],
						"capabilities": {
							"network": { "net/travelbag/util/ModrinthUpdateChecker.class": ["java/net/http/HttpClient.send"] }
						},
						"hosts": { "api.modrinth.com": ["..."] },
						"unreadable": []
					}
				}
			]
		}
	]
}
```

An asset may instead carry `error` (it could not be fetched or scanned), `metadataError` (its metadata could not be read), `knownBad`, `replaced` or `gone`. A repository with no built release carries `source`: the commit read and the mods its source declares. Jars are never rehosted: `url` is the author's own release.

Each file a launcher reads has a JSON Schema in [`schemas/v1/`](../schemas/v1), and [`data/index.json`](https://github.com/fatlard1993/ender-index/blob/data/index.json) names them. Each shape version keeps its own folder, so version 1's schemas stay where they are after a version 2. The tests check every published file against its schema. A change to the code fails CI before it is published; a crawl publishes its data first and checks it right after, so data that breaks a schema turns that crawl's run red within the hour.

# For launchers

The index is meant to be built on: any launcher can read it the way ender does. Everything is static JSON under `https://raw.githubusercontent.com/fatlard1993/ender-index/data/`, the `data` branch, served with ETags, so an unchanged file costs one small request. Start from `index.json` and compare its `schema` with the version your code reads. ender, the reference consumer, says so when the index's is newer and reads on, since fields are added without raising it; refusing is as fair a choice.

**Start from `index.json`.** When it names `data`, an https address, that is where every other file is served now: read them there, and remember it for when the manifest cannot be read. It is how the data can move to another host with no launcher release; ender follows it, and reads an address its player set as it is.

**From a mod id, a loader and a game version to a jar:**

1. **Find the repository.** Each entry in `search.json` names the mod ids its newest release declares, in `latest.mods[].id` and `latest.provides`, and its record by `repo` and `host`. More than one repository can claim an id, such as a fork or a copy, so keep the repository a player chose once they have chosen. An entry with `fromSource` has no built release: its record's `source` names the commit read and the mods it declares. Skip it, or build it only when the player allows, as ender does.
2. **Read its record:** `mods/<owner>/<repo>.json` on GitHub, `mods/codeberg.org/<owner>/<repo>.json` and `mods/gitlab.com/<path>.json` elsewhere. An old name is in `renames.json`. To pick a jar, `releases/` in place of `mods/` holds the same releases without their notes, scans and counts, a third of the size; ender reads that. To keep a record up to date without asking for each one, read `changes.json`: every record whose releases changed since its `since`, with when. A record you read at or after `since` and that is not listed with a later time is as you have it; ender reads it this way, and asks for the rest.
3. **Pick a release.** Go newest first by `published`, and skip `prerelease` unless the player wants one.
4. **Pick a jar.** Skip any asset with `error`, `gone` or `knownBad`. A jar fits when one of its `mods` has your loader (a Fabric mod loads on Quilt too) and its `minecraft` range takes your game version. The range is the jar's own, verbatim: a Fabric or Quilt range with `||` between alternatives, or a Forge or NeoForge Maven range like `[1.20.1,1.21)`. ender's reading of both is [`src/mods/range.js`](https://github.com/fatlard1993/ender-launcher/blob/main/src/mods/range.js) in ender-launcher. A jar that declares no range is taken only when nothing declares a fit, and then only when its file name names the game version or its repository never declares one.
5. **Download and check it.** Download `url`, the author's own release asset, and refuse it unless it matches `sha256`. An asset with `replaced` was re-uploaded once; `sha256` is the jar it is now.
6. **Resolve what it needs.** `depends` holds the mod ids it requires. `providers.json` places each without `search.json`: an id's claimants are in the order ender weighs them, and ender takes the first whose `targets` fit the instance and that is `established`, marked `author`, or has the same owner as the mod requiring it. Any jar can declare any mod id, so a claim alone is not taken.

**What a consumer is expected to honor:**

- **Known-bad jars.** Refuse to install any jar whose sha256 is in `known-bad.json`, wherever it came from, not only the index. Records mark these with `knownBad` too, but the list is the authority.
- **Opt-outs and takedowns are already applied.** A repository that opted out or was withheld is in neither `search.json` nor `mods/`. A copy you cached is not: when a repository leaves `search.json`, stop offering it. `opted-out.json` and `withheld.json` say why it left.
- **Findings are evidence, not verdicts.** `scan` records what a jar's code reaches. Show it or not; [What each finding means](https://fatlard1993.github.io/ender-index/findings) explains each. ender refuses a known-bad jar outright, and a jar with `secrets` until its player trusts it.
- **Authors' work stays theirs.** Link to a mod's repository, and credit its author for its name, description and icon, as [License](../README.md#license) says.

Back to the [README](../README.md).

# Getting in

There is nothing to sign up for and nothing to describe twice. A repository is in the index because it looks like a mod and ships like one: loader metadata in its source tree, and jars attached to its releases on GitHub, Codeberg or GitLab. Everything else is read from what it already publishes, and an author who would rather their mod were not listed says so the same way, with a topic on the repository: see [Getting out](#getting-out).

The [guide for mod authors](https://fatlard1993.github.io/ender-index/authors) has the whole of it: releases, funding, being found and your page. Its source is [`client/authors.md`](../client/authors.md). In short:

1. Keep your loader's metadata where your build expects it: `src/main/resources/fabric.mod.json`, `quilt.mod.json`, or `META-INF/mods.toml` / `META-INF/neoforge.mods.toml`.
2. Attach the built jar to each release. On GitHub, if you publish with `mc-publish`, that is its `github-token` input. On GitLab, a release link whose URL ends in the jar's file name.

Discovery finds a mod nightly, by that metadata or by a topic; [Being found](https://fatlard1993.github.io/ender-index/authors/being-found) says which. To be listed now, [open a List a mod issue](https://github.com/fatlard1993/ender-index/issues/new?template=mod.yml): the repository is crawled and listed within minutes, or the issue says why not. A pull request adding a line to [`data/repos.txt`](https://github.com/fatlard1993/ender-index/blob/data/repos.txt) works too: `owner/repo` for GitHub, `codeberg:owner/repo`, or `gitlab:group/project`.

The same issue is the fast track for a mod already listed. The hourly crawl takes up to an hour to reach a new release; a List a mod issue naming the repository reads it within minutes, for a fix players should not wait an hour for. Anyone can open one, `ender submit` included, and it can change nothing but what the hourly crawl would: the issue names a repository, and everything recorded is read from that repository's host. Before it crawls, it asks the host about the newest release with a mod jar, and crawls only when the index lacks that release or a jar on it, or when a release it holds now opts out in its notes. Otherwise the issue is answered that there is nothing new, so asking again costs the index one request.

## Packs

A pack repository on GitHub is found by an `ender.pack.json` or a packwiz `pack.toml`, or by the topics `minecraft-modpack`, `mrpack` or `packwiz`. The CurseForge app's `minecraftinstance.json` and a CurseForge export's `manifest.json` are read as a pack too, but only from a repository that calls itself a modpack, by one of those topics or in its name or description, or one listed by an issue, as many repositories keep an instance file for a player's own game, and a `manifest.json` is as often a web app's. Code search cannot find an instance file of a few hundred mods, which is past the size it searches, so a repository with a star that calls itself a modpack in its name or description is found by that, and listed when it keeps either file at its root. A modpack on Modrinth downloaded 10,000 times or more is listed from Modrinth itself, its newest version's `.mrpack` read again only once Modrinth says it was updated, unless the repository it links is a pack the index lists, which is shown from there instead; the long tail below that, packs made for a few friends, would outnumber every other pack many times over. A pack in a gist, where `ender export --gist` puts one, or in a repository discovery has not found, is listed by [opening a List a pack issue](https://github.com/fatlard1993/ender-index/issues/new?template=pack.yml).

An ender pack names the game version, the loader and the mods chosen, and can also pin the loader's version, ask for memory, offer mods and packs as optional with a line on what each adds, carry resource and shader packs, and add servers to the multiplayer list. A pack in a repository can carry config files too, which reach players on update unless they edited them. [The ender pack format](https://github.com/fatlard1993/ender-launcher/blob/main/docs/packs.md#the-ender-pack-format) lists every field, and [What packs leave out, and why](https://github.com/fatlard1993/ender-launcher/blob/main/docs/packs.md#what-packs-leave-out-and-why) answers for what it does not take: commands and JVM arguments, which would run a stranger's code; several game versions in one pack; worlds and a world's own data packs, though data packs for every world travel as files; and a side written for each mod, which its jar already says. A collection's **Make a pack** writes all of it, and **Make an instance of it** in `ender web` makes an instance of the whole pack. A packwiz pack or an `.mrpack` is read for the same things where its format says them.

# Getting out

An author takes a mod out of the index where it was found, with no account and no one to ask:

- **The whole repository:** the topic `ender-index-opt-out`, on GitHub, Codeberg or GitLab. The next crawl to reach it drops its page, its releases and its place in search, usually within an hour or two, or within the week for a mod listed only by its source; a pack repository is dropped the same way. It is looked at again weekly, and listed again once the topic is gone, or at once by a List a mod issue.
- **One release:** `ender-index-opt-out` anywhere in its notes, as `<!-- ender-index-opt-out -->` to keep it out of sight. Its jars are never downloaded, and one read before is dropped, while the rest of the mod stays listed.

Opting out takes a mod out of the index, not off its releases: `ender add gh:owner/repo` still installs from them. What the index keeps of a repository that opts out is its name and the day it was last seen opting out, in [`data/opted-out.json`](https://github.com/fatlard1993/ender-index/blob/data/opted-out.json), so it knows to leave it alone; records kept before stay in this repository's history. The guide's [Opting out](https://fatlard1993.github.io/ender-index/authors/opting-out) has the rest.

# Reports and takedowns

- **A jar that does harm:** [open a report](https://github.com/fatlard1993/ender-index/issues/new?template=report.yml). Once confirmed, its sha256 goes in [`data/known-bad.json`](https://github.com/fatlard1993/ender-index/blob/data/known-bad.json) with the reason; on the next list every copy of it in the index is marked, its page says so in red, and ender refuses to install it.
- **Something shown that should not be,** as a takedown from someone other than the mod's author: open a report the same way. The repository goes in [`data/withheld.json`](https://github.com/fatlard1993/ender-index/blob/data/withheld.json) with the reason; the crawl leaves it alone, and its record, mod or pack, is gone on the next list. An author needs none of this: a topic takes their mod out, as [Getting out](#getting-out) says.
- **A player shot:** open a report, or comment on the shot's issue, linked beside it; taking the `shown` label off takes it down on the next run.
- **An author's explanation:** the `withdrawn` label takes it down at once.

Back to the [README](../README.md).

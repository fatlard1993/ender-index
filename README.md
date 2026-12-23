# ender-index

A search for Minecraft mods and modpacks. It finds each mod where its source code already lives, reads the rest from what the author already publishes, and shows who made the mod and how to support them.

Search it at **[fatlard1993.github.io/ender-index](https://fatlard1993.github.io/ender-index/)**, or from a terminal with [ender](https://github.com/fatlard1993/ender-launcher)'s `ender search`. Both rank the same way.

![A mod's page on the index: who made it and how to support them, then each release with what its jar's code can reach, each finding by level](assets/mod-page.png)

## Why it exists

Mod authors are underpaid, and mod sites make them keep the same information in several places: one more upload, one more description, one more list of versions.

The index asks authors for nothing. It reads each mod from its repository and its jars, and lists new releases within the hour. On every mod's page, players see the people who made it and how each of them takes support.

|  | ender index | Modrinth, CurseForge |
| --- | --- | --- |
| How a mod gets in | found where its source lives, with nothing to sign up for | its author uploads it |
| What it says of a mod | read from the jar: game versions, loaders, sides, dependencies | what its author entered |
| What a jar's code can reach | shown on its page: network, other programs, native code, other programs' logins | not shown |
| A new release | listed within the hour | listed once its author uploads it there |
| Who to support | every contributor, with how each takes support | the links its author entered |
| Leaving | a topic on the repository, no one to ask | deleting the project |

**What it covers.** More than 30,000 mods, counted afresh at the top of the site's search page after every crawl. Most are read from the jars on their releases. The rest have no built release and are listed by what their source says. Mods whose jars are only on Modrinth or CurseForge are found when their project links its source.

## For players

Search the site by name, theme or author, and filter by Minecraft version, loader and side. Each mod has its own page: its readme, documents and pictures, its releases, what each jar's code can reach, the packs it is in, and its contributors with how each takes support. Modpacks have pages too, listing every mod in the pack and where it comes from.

To install what you find, get ender:

<p align="center"><a href="https://fatlard1993.github.io/ender-index/get"><img src="https://raw.githubusercontent.com/fatlard1993/ender-launcher/main/assets/get-ender.svg" alt="Get ender for Windows, macOS and Linux" width="360"></a></p>

Then open the Ender icon, or run `ender web`. You get the same pages at `http://localhost:7460`, with buttons to make instances, add mods and launch the game.

## For authors

Your mod may be listed already. If it is not, two things get it in:

1. Keep your loader's metadata where your build expects it: `src/main/resources/fabric.mod.json`, `quilt.mod.json`, or `META-INF/mods.toml` / `META-INF/neoforge.mods.toml`.
2. Attach the built jar to each release. On GitHub, if you publish with `mc-publish`, that is its `github-token` input. On GitLab, a release link whose URL ends in the jar's file name.

Discovery runs every night. To be listed now, [open a List a mod issue](https://github.com/fatlard1993/ender-index/issues/new?template=mod.yml). The same issue has a listed mod's new release read within minutes, rather than at the next hourly crawl.

To leave, add the topic `ender-index-opt-out` to the repository. You need no account and no one's permission. The mod is dropped on the next crawl, usually within an hour or two.

The [guide for mod authors](https://fatlard1993.github.io/ender-index/authors) covers releases, funding, being found and your page.

## More

- [What it shows](docs/what-it-shows.md): mod and pack pages, player shots, collections, asks, and `ender web` on your own machine.
- [Getting in and out](docs/listing.md): how discovery works, packs, opting out, and reports and takedowns.
- [The data](docs/data.md): what is recorded for each jar, how findings are shown, every data file, and how a launcher reads the index.
- [Stability](docs/stability.md): what the data's schema promises, and announced changes.
- [Running it](docs/running.md): running the crawl yourself, and how the hosted crawl works.
- [What each finding means](https://fatlard1993.github.io/ender-index/findings): the scan's findings, in plain words.

## License

The code, and the records the crawl writes, are MIT: see [LICENSE](LICENSE). What the records carry of other people's work stays theirs: a mod's name, description, icon, readme and documents belong to its author, and a player shot to the player who shared it. Jars are never rehosted.

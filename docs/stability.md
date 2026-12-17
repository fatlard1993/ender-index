# Stability

`schema` in `data/index.json` is the version of the data's shape. It is 1.

- **Fields are only added.** A new field, a new finding name, or a new value where a list is open, such as a funding platform, can appear in any crawl. Ignore what you do not know.
- **Two lists are closed:** a mod's `host` (`github`, `codeberg`, `gitlab`) and its `environment` (`*`, `client`, `server`). A pack's `host` is open: `github`, `gist` or `modrinth` so far. A launcher needs every value of both to find a record and to decide what to install, so a new value in either raises `schema`.
- **A change that could break you raises `schema`:** a field removed or renamed, a type or meaning changed, or a file moved. It is announced below at least 30 days before it is published.
- **The schemas are the contract,** and the tests hold every published file to them.
- **Covered:** `index.json`, `search.json`, `mods/`, `known-bad.json`, `withheld.json`, `opted-out.json`, `renames.json`, `explanations.json`, `providers.json`, `changes.json`, `packs.json`, `packs/` and `pack-pages/`: every file a launcher reads.

Changes announced:

- **2026-11-22: the data moved to its own branch.** It is at `https://raw.githubusercontent.com/fatlard1993/ender-index/data/`, the `data` branch, whose history is made one commit each night so the repository stops growing with every crawl. The old address, `.../main/data/`, is copied there once a day until 2026-12-22 and then no longer updated. The files and their shape are the same, so `schema` stays 1; ender from 0.4 reads the new address.

Back to the [README](../README.md).

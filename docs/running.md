# Running it

`data/` is the `data` branch, which the crawl and every listing commit to. Until 2026-12-22, `main` also carries a copy of it a day old; after that, check it out where the code reads it with `git worktree add data data`, and `scripts/data-push` commits and pushes what changed there. A writer whose push finds the branch moved replays its commit onto it, its files winning, except a mod's record that another writer changed too: that is kept whole, as whichever copy read the newer release, so an hourly crawl that read a mod before a release cannot undo a List a mod issue that read it after.

```
bun install
bun run crawl                  every repository in data/repos.txt
bun run crawl owner/repo       just these
bun run discover               search GitHub for more; minutes, at ten searches a minute
bun src/discover.js --modrinth  read every Modrinth mod's source link; half an hour
bun run triage                 look over GraphQL for a jar in each repository with no record yet
bun run sources                check whether repositories with no release build from source
bun run lists                  build search.json, packs.json and the rest again from the records on hand
bun test
```

A GitHub token is required, because code search refuses anonymous requests: `GITHUB_TOKEN`, or the `gh` CLI's. `GITLAB_TOKEN` is used for GitLab when set, and `CURSEFORGE_API_KEY`, a key from [CurseForge's console](https://console.curseforge.com), for what a pack's CurseForge mods are; without it they show their name and link alone. `CRAWL_MINUTES` gives a crawl a budget, from its start and its release check included, and `CRAWL_PART=packs` crawls the packs alone.

ender is a sibling checkout (`../ender-launcher`), so the scanner is always the one the client runs.

# The site

`bun run build:site` builds the search page into `client/build`, which `ender web` serves from this checkout. `.github/workflows/site.yml` builds it with `--pages <address>` for GitHub Pages: a page of its own for every mod and pack, and for the [documents](data.md#the-data) whose words the crawl keeps, the sitemap, `llms.txt`, and `indexnow.json`, a fingerprint of what each page says. A mod's page that says too little, only its source with no words about it and nothing else the index knows of it, asks search engines not to list it and is left out of the sitemap and `indexnow.json`, until a build finds more (`saysTooLittle` in `scripts/buildSite.js`). After each deploy it tells [IndexNow](https://www.indexnow.org) (Bing, and the search engines sharing it) which pages are new or say something else since the deploy before, by the key in `scripts/indexNow.js`, which the site serves beside the pages. The first deploy with no `indexnow.json` live sends nothing, and a refused request is a warning on the run, never a failed deploy.

# Crawling

[`.github/workflows/crawl.yml`](../.github/workflows/crawl.yml) crawls without stopping, each crawl starting the next as it ends and spending one hour of the App's limit, and commits whatever changed; an hourly schedule restarts the chain should it break, and cancelling a crawl stops it. Before crawling, the run started in the 04:00 UTC hour, and the schedule's 04:17 run when it comes, discovers, within forty minutes, and then reads every Modrinth mod's source link, within forty-five. Every run then looks over GraphQL for a jar in each repository found with no record, so no REST request is spent on those with none. Then every run checks the repositories found with no release for a source that builds, those that build weekly and the rest monthly.

The crawl itself begins by asking GitHub over GraphQL about every repository it has read, mods and packs alike, a hundred to a query: its details and its newest release. Those with a release it has not read are crawled before the rest; those whose newest release and its assets are as it read them, read in full within the week, are refreshed from that answer alone. The others are read in full over GraphQL too, ten to a query and ahead of where it is, since GraphQL's limit is counted apart from REST's. GraphQL's limit on how fast queries come is waited out, as it resets in a minute; a batch GitHub will not answer otherwise is read over REST. A [List a mod](https://github.com/fatlard1993/ender-index/issues/new?template=mod.yml) issue crawls and lists one repository straight away, or for one already listed reads its new release, and a [List a pack](https://github.com/fatlard1993/ender-index/issues/new?template=pack.yml) issue one pack. A crawl that failed for some repository still commits what it found, then fails the run so the failure is seen. A repository's stars, download counts and last push are taken again once a day, and its new releases as soon as a crawl sees them; when it last looked at each is kept in `checks.json`, apart from its record, so a look that finds nothing new leaves the record as it was.

Each crawl asks GitHub for a repository's details and releases conditionally, against responses kept in `.cache` between runs. An unchanged answer is a 304, which GitHub does not count against the rate limit, so a crawl's cost is the repositories that changed, not all of them. The Actions token allows 1000 requests an hour; when a crawl reaches the limit it stops, says when the limit resets, and the repositories it did not reach are crawled first the next run. A `CRAWL_TOKEN` secret (a fine-grained token with public read access, 5000 an hour) fills a large index sooner, and the workflow prefers it when present, leaving its owner 1000 of the hour. A GitHub App installed on this repository's owner is preferred over both: with its ID in the `CRAWL_APP_ID` variable and its private key in the `CRAWL_APP_KEY` secret, the crawl mints the installation's tokens itself, a new one before each lapses, and spends the App's own limit rather than any person's. The App needs no permission past the read-only metadata every App has.

An [Explain a finding](https://github.com/fatlard1993/ender-index/issues/new?template=explain.yml) issue is read by [`explain.yml`](../.github/workflows/explain.yml) when it is opened or edited: from someone who speaks for the repository (its owner, a contributor with at least half its commits, an account that published one of its releases, or a public member of the owning organization who made some of its commits), it waits for the `approved` label, which publishes its words as they stand. Words changed after that take the label off again, the `withdrawn` label takes it down, and one saying the finding is wrong is labelled `refine`. Each approval records what the explanation covers, the calls behind the finding and, for network or hosts, the hosts, in the newest release; a later jar reaching past that is flagged beside it on the page.

The asks are counted by [`interest.yml`](../.github/workflows/interest.yml), on each ask and every six hours. The index posts nothing on a mod's repository, as the guide promises its authors: the count shows on the mod's page, and this repository's owner reaches out to its author once enough players have asked. With the `NOTICES` variable set to `draft`, the workflow drafts each notice as an issue here, for the owner to send the author themselves.

Back to the [README](../README.md).

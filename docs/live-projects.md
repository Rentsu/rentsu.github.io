# Live public project catalog

The portfolio loads public, non-archived, non-fork repositories owned by
Rentsu. The profile README repository is excluded. Existing artwork and
custom project links are matched using the repository name; new repositories
automatically receive a basic source-code card.

- Repository descriptions, star and fork counts, pushed dates and languages
  are read from GitHub. The Tech stack is a flat, alphabetical list of all
  detected languages across these public projects, including minor languages.
  Published releases, prerelease status, release-asset
  download totals and the last push workflow run are fetched separately.
- Source versions are read from the initial README metadata lines (version
  headings or bold Build/version declarations). A release is not assumed
  just because a source version exists. Tags are a fallback.
- The client stores a snapshot and last check time in localStorage for 10
  minutes, including failed checks, and reuses unchanged detail data for up
  to six hours. Automatic checks run only when the page is visible and the
  cache expires; there is no manual refresh control.
  The client uses no credentials. Rate-limit failures preserve saved data.
- A scheduled workflow refreshes the public JSON snapshot every six hours,
  or on manual dispatch. The site can read the JSON directly from the
  public main branch so a token-authored snapshot commit need not rebuild
  GitHub Pages. The bundled JSON is the last-resort fallback.
- Counts that are unknown are omitted rather than reported as zero.
- The last CI result may describe an earlier commit, not the current HEAD.
  A source version is not necessarily a released binary.

Run the data tests with Node 22 or newer:

```sh
node --test tests/github-data.test.mjs
node scripts/sync-github.mjs
```

The sync script refuses to overwrite the snapshot on a partial API failure.
GitHub can delay scheduled runs, and public API quotas can temporarily
prevent live data from loading. The existing portfolio remains usable.

## Interactive catalog

Search matches project name, description and technology tags. Filter by technology
and sort by featured order, recent pushes, stars or name without issuing
new API requests. Unknown dates and stars sort last. Filters stay active as
the automatic 10-minute cache updates. Curated fallback cards remain visible
if GitHub is unavailable; the controls progressively enhance the existing page.
The shared nine theme palettes remain unchanged. Motion respects reduced-motion
preferences and same-origin page transitions are progressive enhancements.

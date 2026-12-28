# shedeploys.dev

Static site (https://shedeploys.dev) on Firebase Hosting (free Spark plan) plus one
Cloudflare Worker (free plan) that feeds the live cyberattacks pages. No build step:
`public/` (plain HTML, CSS and ES modules) *is* the site.
**Public repo**, and its security setup is written up in a Medium article. Keep it
something you'd be happy to show.

## Merging to main = deploying
- `.github/workflows/deploy.yml` deploys `public/` to the **live** channel on every push to
  `main`. PRs get a Firebase preview channel (`firebase-hosting-pull-request.yml`).
  Every change goes through a branch + PR. Never push to main.
- `.github/workflows/deploy-worker.yml` deploys `worker/` on pushes to `main` that touch
  `worker/**` (GitHub environment `production`, main-only, secret `CLOUDFLARE_API_TOKEN`).
- Don't run `firebase deploy` or `wrangler deploy` by hand: it skips review, gitleaks and
  the preview. A hook asks before `firebase deploy`. `firebase emulators:start --only
  hosting` (127.0.0.1:5000) and `npx wrangler dev --config worker/wrangler.toml`
  (localhost:8787) are the local previews.
- Only `public/` is served. `firebase.json` ignores dotfiles; keep it that way.

## Security guardrails (see README table; don't weaken them)
- Every action is pinned to a full commit SHA with a version comment. A hook rejects
  unpinned `uses:` in workflows.
- Least-privilege `permissions:` (read-only at the top, write per job only when needed).
- gitleaks, Scorecard and Claude PR review run in CI. Renovate comes from the shared
  `agapasieka/infra-renovate` preset. Don't add local Renovate rules here.
- `renovate-major-automerge.yml` is finished and hardened. Leave it alone unless there's
  a high-severity issue.
- Secrets live only in GitHub secrets (`FIREBASE_SERVICE_ACCOUNT_SHEDEPLOYS_DEV`,
  `CLAUDE_CODE_OAUTH_TOKEN`, env `production`: `CLOUDFLARE_API_TOKEN`). Never put
  service-account JSON in the repo (gitignored). The Web3Forms access key in
  `public/js/contact.js` is public by design (allowlisted in `.gitleaks.toml`).
- Stage explicit paths. Never `git add worker/`: `worker/.wrangler/` holds fetched
  third-party data and must never be committed (gitignored).

## Cyberattacks feed (ransomware.live terms)
- Non-commercial, "Source: Ransomware.live" attribution, poll no faster than every 30 min,
  never relay visitor queries upstream or re-serve raw data. Test with synthetic fixtures,
  not real claims.
- The Worker API is origin-gated (`isAllowedOrigin` in `worker/src/api.js`), not public.
- Render feed text with the `h()` DOM builder (textContent), never `innerHTML`.

## Page conventions
- No frameworks, no build tooling, no trackers. Shared shell in `public/css/site.css`
  and `public/js/nav.js`.
- js/css are cached for 7 days: bump the `?v=N` cache-buster on every reference to a
  changed file.
- New third-party origins (scripts, fonts, iframes) need a reason. They're the main risk
  on a static page. Libraries are vendored in `public/vendor/` (sources in its README).
- The README links to the published Medium write-up of how the site was built. Keep its setup steps in step with that article.

## Checking changes
- `npm test` (Vitest) covers the site JS and the Worker.
- A hook checks that edited JSON/YAML parses and that workflow actions are SHA-pinned.
- Preview: the emulators above, or the PR's preview channel URL.

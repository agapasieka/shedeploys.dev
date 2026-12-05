# shedeploys.dev

One static landing page (https://shedeploys.dev) on Firebase Hosting (free Spark plan).
There's no build step: `public/index.html` (inline CSS/JS, Google Fonts) *is* the site.
**Public repo**, and its security setup is written up in a Medium article. Keep it
something you'd be happy to show.

## Merging to main = deploying
- `.github/workflows/deploy.yml` deploys `public/` to the **live** channel on every push to
  `main`. PRs get a Firebase preview channel (`firebase-hosting-pull-request.yml`).
  Every change goes through a branch + PR. Never push to main.
- Don't run `firebase deploy` by hand: it skips review, gitleaks and the preview. A hook
  asks first. `firebase emulators:start --only hosting` is the local preview.
- Only `public/` is served. `firebase.json` ignores dotfiles; keep it that way.

## Security guardrails (see README table; don't weaken them)
- Every action is pinned to a full commit SHA with a version comment. A hook rejects
  unpinned `uses:` in workflows.
- Least-privilege `permissions:` (read-only at the top, write per job only when needed).
- gitleaks, Scorecard and Claude PR review run in CI. Renovate comes from the shared
  `agapasieka/infra-renovate` preset. Don't add local Renovate rules here.
- `renovate-major-automerge.yml` is finished and hardened. Leave it alone unless there's
  a high-severity issue.
- Secrets live only in GitHub repository secrets (`FIREBASE_SERVICE_ACCOUNT_SHEDEPLOYS_DEV`,
  `CLAUDE_CODE_OAUTH_TOKEN`). Never put service-account JSON in the repo (gitignored).

## Page conventions
- Keep it one self-contained `index.html`: no frameworks, no build tooling, no trackers.
- New third-party origins (scripts, fonts, iframes) need a reason. They're the main risk
  on a static page.
- The README's second half is a blog draft. Edit it as prose, not as docs.

## Checking changes
- A hook checks that edited JSON/YAML parses and that workflow actions are SHA-pinned.
- Preview: `firebase emulators:start --only hosting`, or the PR's preview channel URL.

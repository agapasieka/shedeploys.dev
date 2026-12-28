# shedeploys.dev

A single static page, hosted on
**Firebase Hosting**, deployed automatically from GitHub on every push to `main`.

- **Live:** https://shedeploys.dev

## Stack

- Static HTML/CSS — one page, no build step
- Firebase Hosting (global CDN + free SSL)
- GitHub Actions for CI/CD (deploy on push to `main`)
- Domain registered at Namecheap (apex → Firebase, `cv` subdomain → GitHub Pages)

## Project structure

```
shedeploys.dev/
├── public/
│   └── index.html            # the landing page (this is what gets deployed)
├── firebase.json             # hosting config (public dir, clean URLs, /cv redirect)
├── .firebaserc               # default project: shedeploys-dev
├── .gitignore
├── .github/
│   └── workflows/
│       └── deploy.yml         # GitHub Actions → Firebase Hosting
└── README.md
```

## Local development

Preview locally before deploying:

```bash
npm install -g firebase-tools   # once
firebase emulators:start --only hosting
# open the printed localhost URL
```

## Deploy manually

```bash
firebase login
firebase deploy --only hosting
```

## Automatic deploys (CI/CD)

Pushes to `main` trigger `.github/workflows/deploy.yml`, which deploys to the **live** channel.
It needs one repository secret: `FIREBASE_SERVICE_ACCOUNT_SHEDEPLOYS_DEV`.

Easiest way to generate the workflow **and** the secret automatically:

```bash
firebase init hosting:github
```

It asks for the repo (`agapasieka/shedeploys.dev`), creates a service account, stores the
secret in GitHub for you, and writes the workflow files. (The committed `deploy.yml` here does
the same thing — if you use `firebase init hosting:github`, let it overwrite or keep just one.)

## Security

Found a vulnerability? Please report it privately, as described in [SECURITY.md](SECURITY.md).

This repo runs the same guardrails as described in
[The security guardrails I put on every public GitHub repo](https://agnieszkapasieka.medium.com/the-security-guardrails-i-put-on-every-public-github-repo-5ae60074857e):

| Guardrail | Where |
| --- | --- |
| Secret scanning + push protection | Repo settings |
| gitleaks (second layer, pinned + checksum-verified) | `.github/workflows/gitleaks.yml` |
| Dependency updates | Renovate via the shared `infra-renovate` preset (`renovate.json`) |
| Every action pinned to a commit SHA | all workflows |
| Least-privilege tokens (read-only by default, write per job) | all workflows |
| OpenSSF Scorecard | `.github/workflows/scorecard.yml` |
| Claude PR review (needs the `CLAUDE_CODE_OAUTH_TOKEN` secret) | `.github/workflows/claude-review.yml` |
| CodeQL, branch protection, private vulnerability reporting | Repo settings |

## How this site was built (write-up)

The full step-by-step guide to building this site is on Medium: [Host a blog like this on a budget: Firebase Hosting, a custom domain and CI/CD for the price of a domain](https://agnieszkapasieka.medium.com/firebase-hosting-a-custom-domain-and-ci-cd-for-the-price-of-a-domain-144d1c02d2dc?source=friends_link&sk=6c4639516254dd3020a500a4671ed6c9).
It walks through the Firebase project, the custom domain on Namecheap, and the GitHub Actions deploys with a preview per PR, using this repo as the working example.

## Live cyberattacks feed (Cloudflare Worker)

`worker/` is a Cloudflare Worker (free plan) that feeds the live cyberattacks widget and pages.

- **Sources:** [Ransomware.live](https://ransomware.live) claims (non-commercial use, attribution
  required, polled no faster than every 30 min), [Have I Been Pwned](https://haveibeenpwned.com)
  breaches (CC BY 4.0), and RSS headlines from The Record, The Hacker News and DataBreaches.net.
- **How it runs:** a cron trigger (`*/30 * * * *`) fetches the sources and stores trimmed JSON in
  KV (`claims`, `breaches`, `headlines`, `meta`). Visitor requests only read KV — they never
  trigger upstream fetches. If a source fails, the last good data is kept.
- **Not a public API:** requests are only answered for shedeploys origins (site, Firebase preview
  channels, localhost:5000), with display fields only.

### One-time setup

```bash
npx wrangler login
npx wrangler kv namespace create FEED --config worker/wrangler.toml   # paste the id into worker/wrangler.toml
```

Then create a GitHub environment `production` (Settings → Environments) with deployment branches
restricted to `main`, and add `CLOUDFLARE_API_TOKEN` as an **environment** secret (Cloudflare
dashboard → API Tokens → "Edit Cloudflare Workers" template). `.github/workflows/deploy-worker.yml` deploys on push to `main` when
`worker/**` changes. After the first deploy, put the `*.workers.dev` URL in `public/js/config.js`.

### Local development

```bash
npm install
npx vitest run                                                  # unit tests
npx wrangler dev --config worker/wrangler.toml --test-scheduled  # http://localhost:8787
curl "http://localhost:8787/__scheduled?cron=*/30+*+*+*+*"        # run one refresh
firebase emulators:start --only hosting                          # site on :5000 talks to :8787
```

### Pages and removals

- Home page widget: latest 5 claims (`public/js/live-widget.js`); `/cyberattacks`: globe, stats,
  filters, AI breach news, HIBP breaches; `/cyberattacks/<id>`: one claim (Firebase rewrite to
  `public/cyberattack.html`, `noindex`).
- Every claim page links to `/contact?topic=removal&ref=<id>`. Removal requests arrive by email and
  are **approved by hand** — nothing is removed automatically. To remove an entry, add its claim id
  (from the page URL), the victim name or the domain to the blocklist; it disappears on the next
  30-minute run:

```bash
npx wrangler kv key get --binding FEED blocklist --config worker/wrangler.toml --remote   # current list
npx wrangler kv key put --binding FEED blocklist '["<claim id>", "<victim name>"]' --config worker/wrangler.toml --remote
```

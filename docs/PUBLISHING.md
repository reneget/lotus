# Publishing Lotus

This is the maintainer's checklist: how a version is cut, how the container
images are published, and what still has to be done by hand when the repository
goes public.

## How the automation is wired

| Tag | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/ci.yml` | push / PR to `main` | type-check and build the frontend, byte-compile the API, build and vet the Go services; on a push it also builds all six images without pushing them |
| `.github/workflows/release.yml` | tag `v*.*.*` (or manual dispatch) | builds and pushes the six images to GHCR, then creates the GitHub Release with generated notes |

No secrets are configured for this. Both workflows use the repository's own
`GITHUB_TOKEN`: `contents: read` for CI, `contents: write` + `packages: write`
for the release job.

## Cutting a release

```bash
# 1. main must be green
gh run list -R reneget/lotus -L 1

# 2. annotate and push the tag
git tag -a v1.0.0 -m "Lotus v1.0.0"
git push origin v1.0.0

# 3. watch it
gh run list -R reneget/lotus -L 2
gh release view v1.0.0 -R reneget/lotus
```

The Release notes come from the commits since the previous tag, grouped by
Conventional Commit type (`feat` → Features, `fix` → Bug Fixes). That is why
commit messages matter in this repository.

Versioning is [SemVer](https://semver.org/): a breaking change to the API, the
schema or the compose contract is a major bump; a new endpoint or a new
environment variable is minor; everything else is patch. Before `v1.0.0` the
project treats each pre-1.0 minor as potentially breaking.

### Pre-releases

A tag with a suffix — `v1.1.0-rc.1` — still builds the images but the Release is
marked as a pre-release only if you edit it afterwards; `action-gh-release` does
not infer that from the tag. If pre-release cadence becomes common, add
`prerelease: ${{ contains(github.ref_name, '-') }}` to the release step.

### Manual dispatch

`workflow_dispatch` takes an existing tag name, so a release whose images failed
can be retried without deleting and re-pushing the tag.

## Container images

Six images, one per service, under
`ghcr.io/reneget/lotus-<service>`:

| Image | Built from |
| --- | --- |
| `lotus-frontend` | `frontend/Dockerfile-frontend` |
| `lotus-api` | `services/api/Dockerfile-api` |
| `lotus-timescale` | `services/timescale/Dockerfile` |
| `lotus-assembler` | `services/go-importer/Dockerfile-assembler` |
| `lotus-enricher` | `services/go-importer/Dockerfile-enricher` |
| `lotus-flagids` | `services/flagids/Dockerfile` |

Tags per release: `1.0.0`, `1.0`, `sha-<short>`, `latest`. The `major.minor`
tag is convenient for CI pins; `latest` moves on every release, so a deployment
that must be reproducible should pin a full version.

To deploy without building:

```bash
cp .env.example .env
# LOTUS_IMAGE_TAG=1.0.0
docker compose -f docker-compose.release.yml up -d
```

`docker-compose.release.yml` hardcodes the `ghcr.io/reneget` prefix. A fork must
change that one prefix (or override each `image:` key).

### Storage

Free plan includes 500 MB of package storage and 1 GB of egress per month.
Six images on two architectures plus a `latest` tag will exceed that over a few
releases, so old `sha-*` tags should be removed:

```bash
# list versions of one package
gh api /user/packages/container/lotus-frontend/versions \
  --jq '.[] | "\(.id) \(.metadata.container.tags | join(","))"'

# delete one stale version by id
gh api -X DELETE /user/packages/container/lotus-frontend/versions/<id>
```

## Making the repository public

The code, history and configuration are already safe to publish: no secrets in
the working tree or in `git log`, no private hosts or addresses, upstream
attribution intact in `NOTICE`, GPL-3.0 `LICENSE`, `SECURITY.md` without a
vanity mailbox.

Before flipping the switch:

```bash
# 1. Workflows must be green on main
gh run list -R reneget/lotus -L 3

# 2. No tracked secret. Both commands are read-only.
git ls-files | grep -E '(^|/)\.env$'      # must print nothing
grep -rnE 'ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}' $(git rev-list --all) -- | head

# 3. Description and topics (already applied)
gh repo view reneget/lotus --json description,repositoryTopics

# 4. Flip visibility — this is the point of no return
gh repo edit reneget/lotus --visibility public --accept-visibility-change-consequences
```

Immediately after the switch, do these in order:

1. **Make the packages public**, otherwise `docker pull` fails for everyone.
   This is web-UI only: the REST API exposes list/get/delete/restore for user
   packages but no update endpoint, so `PATCH /user/packages/…` returns 404 no
   matter which token scopes are granted. For each package open
   `https://github.com/users/<owner>/packages/container/lotus-<service>/settings`
   → *Danger Zone* → **Change visibility** → **Public** and confirm the name.
   Packages published from a private repository start private and do **not**
   become public when the repository does.
2. **Enable branch protection** (unavailable on a private Free repository, free
   once public):
   ```bash
   gh api -X PUT repos/reneget/lotus/branches/main/protection \
     -F required_status_checks.strict=true \
     -F 'required_status_checks.contexts[]=Frontend build' \
     -F 'required_status_checks.contexts[]=API syntax' \
     -F 'required_status_checks.contexts[]=Go build' \
     -F enforce_admins=false \
     -F required_pull_request_reviews.required_approving_review_count=0 \
     -F restrictions=
   ```
   With a single maintainer, requiring a PR with zero approvals still gives you
   the "CI must be green" gate plus a merge commit trail.
3. **Enable private vulnerability reporting** so `SECURITY.md` points at a form
   that exists: Settings → Code security → Private vulnerability reporting.
4. Check the rendered README badges (they only resolve once the repository is
   public) and that Actions minutes stop counting against the private quota.

## Things that stay manual

- Deciding the version number and writing the tag annotation.
- Reviewing the generated release notes before they are considered final — edit
  the Release if a commit title reads poorly.
- Deleting old package versions when storage approaches the limit.
- Any deploy step. The release ends at publishable images plus a Release; it
  never touches a running server.

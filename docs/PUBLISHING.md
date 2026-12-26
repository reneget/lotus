# Publishing Lotus

This is the maintainer's checklist: how a version is cut, how the container
images are published, and what still has to be done by hand when the repository
goes public.

## How the automation is wired

| Tag | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/ci.yml` | push / PR to `main` | type-check and build the frontend, byte-compile the API, build and vet the Go services; on a push it also builds all six images without pushing them |
| `.github/workflows/release.yml` | tag `v*.*.*` (or manual dispatch) | builds and pushes the six images to GHCR, builds the `.deb`, `.rpm`, Arch `.pkg.tar.zst`, Linux `.tar.gz`, Windows `.zip`, `PKGBUILD`, `install.sh` and `SHA256SUMS`, then creates the GitHub Release with all artifacts attached |

No secrets are configured for this. Both workflows use the repository's own
`GITHUB_TOKEN`: `contents: read` for CI, `contents: write` + `packages: write`
for the release job.

## Cutting a release

```bash
# 1. main must be green
gh run list -R reneget/lotus -L 1

# 2. annotate and push the tag (v1.1.1 is the installer/packages release)
git tag -a v1.1.1 -m "Lotus v1.1.1"
git push origin v1.1.1

# 3. watch it
gh run list -R reneget/lotus -L 2
gh release view v1.1.1 -R reneget/lotus
```

To build and smoke-test the packages locally before tagging:

```bash
make release
ls -lh dist/
(cd dist && sha256sum -c SHA256SUMS)
./install.sh --no-wizard --prefix /tmp/lotus-prefix
/tmp/lotus-prefix/bin/lotus --version
```

The Release notes come from the commits since the previous tag, grouped by
Conventional Commit type (`feat` → Features, `fix` → Bug Fixes). That is why
commit messages matter in this repository.

Versioning is [SemVer](https://semver.org/): a breaking change to the API, the
schema or the compose contract is a major bump; a new endpoint or a new
environment variable is minor; everything else is patch. Before `v1.0.0` the
project treats each pre-1.0 minor as potentially breaking.

### Pre-releases

A tag with a suffix — `v1.1.1-rc.1` — still builds the images but the Release is
marked as a pre-release only if you edit it afterwards; `action-gh-release` does
not infer that from the tag. If pre-release cadence becomes common, add
`prerelease: ${{ contains(github.ref_name, '-') }}` to the release step.

### Manual dispatch

`workflow_dispatch` takes an existing tag name, so a release whose images failed
can be retried without deleting and re-pushing the tag.

## Release packages

The release workflow builds these files with `make package VERSION=<tag without
v>` and uploads them to the GitHub Release:

| File | Contents |
| --- | --- |
| `lotus_<version>_amd64.deb` | `/usr/bin/lotus`, `/usr/share/lotus` compose/schema assets, docs, `lotus.service`; depends on Docker + compose |
| `lotus-<version>-1.x86_64.rpm` | same payload under `/usr/share/lotus` and `/usr/lib/systemd/system` |
| `lotus-<version>-1-x86_64.pkg.tar.zst` | Arch package with `.PKGINFO`/`.MTREE`, same payload and `/usr/lib/systemd/system` |
| `lotus-<version>-linux-amd64.tar.gz` | `lotus`, `share/lotus`, docs and `install.sh` |
| `lotus-<version>-windows-amd64.zip` | `lotus.exe`, `share/lotus` and docs |
| `PKGBUILD` | Arch `makepkg` recipe pinned to the release tarball checksum |
| `install.sh` | one-command installer: picks deb/rpm/Arch/tar, verifies `SHA256SUMS`, runs `lotus setup` |
| `SHA256SUMS` | checksums for every file above |

The wizard writes `/etc/lotus/lotus.env` for root or
`~/.config/lotus/lotus.env` for a user, copies the compose assets into the data
directory (`/var/lib/lotus` or `~/.local/share/lotus`) and starts the stack via
`docker compose`. The systemd unit (`lotus.service`) is installed but not
enabled automatically; enable it with `sudo systemctl enable --now lotus`.

Private release assets can still be installed locally with
`./install.sh --version v1.1.1` plus `GITHUB_TOKEN`, or downloaded through `gh`
(which the installer uses as a fallback); public repositories can use the
`curl ... | bash` one-liner from the README.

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

Tags per release: `1.1.1`, `1.1`, `sha-<short>`, `latest`. The `major.minor`
tag is convenient for CI pins; `latest` moves on every release, so a deployment
that must be reproducible should pin a full version.

To deploy without building:

```bash
cp .env.example .env
# LOTUS_IMAGE_TAG=1.1.1
docker compose -f docker-compose.release.yml up -d
```

`docker-compose.release.yml` hardcodes the `ghcr.io/reneget` prefix. A fork must
change that one prefix (or override each `image:` key). The CLI packages also
ship `docker-compose-suricata.release.yml` for prebuilt images with Suricata
enrichment.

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

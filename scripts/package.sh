#!/usr/bin/env bash
# Build Lotus release artifacts into dist/: Linux tarball, Debian package, RPM,
# Arch package, Windows zip, PKGBUILD, install.sh and SHA256SUMS.
# Usage: VERSION=1.1.1 ./scripts/package.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${VERSION:-1.1.1}"
VERSION="${VERSION#v}"
if [ -z "$VERSION" ]; then
  echo "VERSION is empty" >&2
  exit 1
fi
DIST="${DIST:-$ROOT/dist}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/lotus-package.XXXXXX")"
cleanup() {
  if [ "${KEEP_TMP:-0}" = "1" ]; then
    echo "Temporary files kept in $TMP"
  else
    rm -rf "$TMP"
  fi
}
trap cleanup EXIT

STAGE="$TMP/stage"
mkdir -p "$DIST" "$STAGE/linux" "$STAGE/windows" "$TMP/tar"

echo "==> building Linux amd64 CLI $VERSION"
(
  cd "$ROOT/tools/lotusctl"
  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath \
    -ldflags "-s -w -X main.version=$VERSION" -o "$STAGE/linux/lotus" .
)

echo "==> building Windows amd64 exe $VERSION"
(
  cd "$ROOT/tools/lotusctl"
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath \
    -ldflags "-s -w -X main.version=$VERSION" -o "$STAGE/windows/lotus.exe" .
)

install_share() {
  local dest="$1"
  install -d "$dest/share/lotus/services/schema"
  install -m 0644 "$ROOT/docker-compose.release.yml" "$ROOT/docker-compose-suricata.release.yml" "$dest/share/lotus/"
  install -m 0644 \
    "$ROOT/services/schema/schema.sql" \
    "$ROOT/services/schema/functions.sql" \
    "$ROOT/services/schema/system.sql" \
    "$ROOT/services/schema/statistics.sql" \
    "$dest/share/lotus/services/schema/"
}

install_docs() {
  local dest="$1"
  install -d "$dest"
  install -m 0644 "$ROOT/README.md" "$ROOT/README.ru.md" "$ROOT/LICENSE" "$ROOT/NOTICE" "$ROOT/.env.example" "$dest/"
}

# ---------------------------------------------------------------------------
# Linux tarball
# ---------------------------------------------------------------------------
echo "==> assembling Linux tarball"
LINUX_NAME="lotus-${VERSION}-linux-amd64"
TARROOT="$TMP/tar/$LINUX_NAME"
install -d "$TARROOT"
install -m 0755 "$STAGE/linux/lotus" "$TARROOT/lotus"
install_share "$TARROOT"
install -Dm0644 "$ROOT/packaging/systemd/lotus.service" "$TARROOT/share/lotus/lotus.service"
install_docs "$TARROOT"
install -m 0755 "$ROOT/install.sh" "$TARROOT/install.sh"
tar -C "$TMP/tar" --owner=0 --group=0 --numeric-owner -czf "$DIST/$LINUX_NAME.tar.gz" "$LINUX_NAME"

# ---------------------------------------------------------------------------
# Windows zip
# ---------------------------------------------------------------------------
echo "==> assembling Windows zip"
WIN_NAME="lotus-${VERSION}-windows-amd64"
WINROOT="$TMP/win/$WIN_NAME"
install -d "$WINROOT"
install -m 0755 "$STAGE/windows/lotus.exe" "$WINROOT/lotus.exe"
install_share "$WINROOT"
install_docs "$WINROOT"
(
  cd "$TMP/win"
  zip -qr "$DIST/$WIN_NAME.zip" "$WIN_NAME"
)

# ---------------------------------------------------------------------------
# Debian package
# ---------------------------------------------------------------------------
echo "==> assembling Debian package"
DEBROOT="$TMP/debroot"
install -d "$DEBROOT/DEBIAN" "$DEBROOT/usr/bin" "$DEBROOT/usr/share/doc/lotus" \
  "$DEBROOT/lib/systemd/system"
install -m 0755 "$STAGE/linux/lotus" "$DEBROOT/usr/bin/lotus"
install_share "$DEBROOT/usr"
install -m 0644 "$ROOT/README.md" "$ROOT/README.ru.md" "$ROOT/LICENSE" "$ROOT/NOTICE" "$ROOT/.env.example" \
  "$DEBROOT/usr/share/doc/lotus/"
install -m 0644 "$ROOT/packaging/systemd/lotus.service" "$DEBROOT/lib/systemd/system/lotus.service"

cat > "$DEBROOT/DEBIAN/control" <<EOF
Package: lotus
Version: $VERSION
Section: net
Priority: optional
Architecture: amd64
Depends: ca-certificates, docker.io | docker-ce, docker-compose-v2 | docker-compose-plugin | docker-compose
Maintainer: reneget <reneget@users.noreply.github.com>
Homepage: https://github.com/reneget/lotus
Description: self-hosted traffic analyzer for Attack/Defence CTF
 Lotus turns packet captures into a searchable, decodable timeline, enriches
 flows with Suricata alerts and exports ready-to-run exploit snippets.
 This package ships the lotus CLI/setup wizard, release compose files and a
 systemd unit. Run "lotus setup" after installation.
EOF

cat > "$DEBROOT/usr/share/doc/lotus/copyright" <<EOF
Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: Lotus
Source: https://github.com/reneget/lotus
Comment: Includes upstream Tulip/flower attribution; see NOTICE.

Files: *
Copyright: Lotus contributors and upstream Tulip/flower authors
License: GPL-3.0-only
 This program is free software: you can redistribute it and/or modify it
 under the terms of the GNU General Public License as published by the Free
 Software Foundation, version 3 of the License.
 .
 On Debian systems the full text of the GNU General Public License version 3
 is in /usr/share/common-licenses/GPL-3.
EOF

cat > "$DEBROOT/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = "configure" ] && [ -d /run/systemd/system ]; then
  systemctl daemon-reload >/dev/null 2>&1 || true
fi
exit 0
EOF

cat > "$DEBROOT/DEBIAN/prerm" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = "remove" ] && [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then
  if systemctl is-enabled --quiet lotus.service 2>/dev/null; then
    systemctl disable --now lotus.service >/dev/null 2>&1 || true
  fi
fi
exit 0
EOF

cat > "$DEBROOT/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload >/dev/null 2>&1 || true
fi
exit 0
EOF
chmod 0755 "$DEBROOT/DEBIAN/postinst" "$DEBROOT/DEBIAN/prerm" "$DEBROOT/DEBIAN/postrm"
dpkg-deb --root-owner-group --build "$DEBROOT" "$DIST/lotus_${VERSION}_amd64.deb" >/dev/null

# ---------------------------------------------------------------------------
# RPM package
# ---------------------------------------------------------------------------
echo "==> assembling RPM package"
RPMROOT="$TMP/rpmroot"
install -d "$RPMROOT/usr/bin" "$RPMROOT/usr/lib/systemd/system" \
  "$RPMROOT/usr/share/doc/lotus" "$RPMROOT/usr/share/lotus/services/schema"
install -m 0755 "$STAGE/linux/lotus" "$RPMROOT/usr/bin/lotus"
install -m 0644 "$ROOT/docker-compose.release.yml" "$ROOT/docker-compose-suricata.release.yml" \
  "$RPMROOT/usr/share/lotus/"
install -m 0644 \
  "$ROOT/services/schema/schema.sql" "$ROOT/services/schema/functions.sql" \
  "$ROOT/services/schema/system.sql" "$ROOT/services/schema/statistics.sql" \
  "$RPMROOT/usr/share/lotus/services/schema/"
install -m 0644 "$ROOT/README.md" "$ROOT/README.ru.md" "$ROOT/LICENSE" "$ROOT/NOTICE" "$ROOT/.env.example" \
  "$RPMROOT/usr/share/doc/lotus/"
install -m 0644 "$ROOT/packaging/systemd/lotus.service" "$RPMROOT/usr/lib/systemd/system/lotus.service"

mkdir -p "$TMP/rpmbuild/SPECS"
cat > "$TMP/rpmbuild/SPECS/lotus.spec" <<EOF
Name:           lotus
Version:        $VERSION
Release:        1
Summary:        Self-hosted traffic analyzer for Attack/Defence CTF
License:        GPL-3.0-only
URL:            https://github.com/reneget/lotus
BuildArch:      x86_64
Requires:       /usr/bin/docker
Requires:       ca-certificates
AutoReqProv:    no

%description
Lotus turns packet captures into a searchable, decodable timeline, enriches
flows with Suricata alerts and exports ready-to-run exploit snippets. This
package ships the lotus CLI/setup wizard, release compose files and a systemd
unit. Run "lotus setup" after installation.

%install
rm -rf %{buildroot}
mkdir -p %{buildroot}
cp -a %{lotus_rpmroot}/. %{buildroot}/

%files
/usr/bin/lotus
/usr/share/lotus
/usr/share/doc/lotus
/usr/lib/systemd/system/lotus.service

%changelog
* Sun Dec 27 2026 reneget <reneget@users.noreply.github.com> - $VERSION-1
- Release $VERSION with setup wizard and Linux packages
EOF

rpmbuild -bb --quiet \
  --define "_topdir $TMP/rpmbuild" \
  --define "lotus_rpmroot $RPMROOT" \
  "$TMP/rpmbuild/SPECS/lotus.spec" >/dev/null
install -m 0644 "$TMP/rpmbuild/RPMS/x86_64/lotus-${VERSION}-1.x86_64.rpm" \
  "$DIST/lotus-${VERSION}-1.x86_64.rpm"


# ---------------------------------------------------------------------------
# Arch Linux package (.pkg.tar.zst)
# ---------------------------------------------------------------------------
echo "==> assembling Arch Linux package"
ARCHROOT="$TMP/archroot"
install -d "$ARCHROOT/usr/bin" "$ARCHROOT/usr/lib/systemd/system" \
  "$ARCHROOT/usr/share/doc/lotus" "$ARCHROOT/usr/share/lotus/services/schema"
install -m 0755 "$STAGE/linux/lotus" "$ARCHROOT/usr/bin/lotus"
install -m 0644 "$ROOT/docker-compose.release.yml" "$ROOT/docker-compose-suricata.release.yml" \
  "$ARCHROOT/usr/share/lotus/"
install -m 0644 \
  "$ROOT/services/schema/schema.sql" "$ROOT/services/schema/functions.sql" \
  "$ROOT/services/schema/system.sql" "$ROOT/services/schema/statistics.sql" \
  "$ARCHROOT/usr/share/lotus/services/schema/"
install -m 0644 "$ROOT/README.md" "$ROOT/README.ru.md" "$ROOT/LICENSE" "$ROOT/NOTICE" "$ROOT/.env.example" \
  "$ARCHROOT/usr/share/doc/lotus/"
install -m 0644 "$ROOT/packaging/systemd/lotus.service" "$ARCHROOT/usr/lib/systemd/system/lotus.service"

BUILDDATE="$(date +%s)"
INSTALLED_SIZE="$(du -sb "$ARCHROOT" | cut -f1)"
cat > "$ARCHROOT/.PKGINFO" <<EOF
# Generated by lotus package.sh
pkgname = lotus
pkgbase = lotus
pkgver = $VERSION-1
pkgdesc = Self-hosted traffic analyzer for Attack/Defence CTF
url = https://github.com/reneget/lotus
builddate = $BUILDDATE
packager = reneget <reneget@users.noreply.github.com>
size = $INSTALLED_SIZE
arch = x86_64
license = GPL-3.0-only
depend = ca-certificates
depend = docker
depend = docker-compose
provides = lotus
conflict = lotus
EOF

# Generate .MTREE as expected by pacman (gzip-compressed mtree v2 listing).
python3 - "$ARCHROOT" <<'PYEOF'
import gzip, hashlib, os, sys, time
root, = sys.argv[1:]
out = root + "/.MTREE"
def digest(path, algo):
    h = hashlib.new(algo)
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()
entries = []
for dirpath, dirnames, filenames in os.walk(root):
    dirnames.sort()
    filenames.sort()
    rel_dir = os.path.relpath(dirpath, root)
    if rel_dir != ".":
        st = os.stat(dirpath)
        entries.append((rel_dir, st, "dir"))
    for name in filenames:
        rel = os.path.relpath(os.path.join(dirpath, name), root)
        if rel == ".MTREE":
            continue
        st = os.stat(os.path.join(dirpath, name))
        entries.append((rel, st, "file"))
entries.sort(key=lambda e: e[0])
lines = ["#mtree", "/set type=file uid=0 gid=0 mode=644"]
for rel, st, kind in entries:
    path = os.path.join(root, rel)
    def esc(s):
        return s.replace("\\", "\\\\").replace(" ", "\\040").replace("#", "\\043")
    line = "./" + esc(rel)
    line += f" time={int(st.st_mtime)}"
    if kind == "dir":
        line += f" mode={st.st_mode & 0o777:o} type=dir"
    else:
        line += f" size={st.st_size} mode={st.st_mode & 0o777:o} md5digest={digest(path, 'md5')} sha256digest={digest(path, 'sha256')}"
    lines.append(line)
with open(out, "wb") as raw:
    with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
        gz.write(("\n".join(lines) + "\n").encode())
PYEOF

ARCH_NAME="lotus-${VERSION}-1-x86_64.pkg.tar.zst"
(
  cd "$ARCHROOT"
  tar --format=gnu --owner=0 --group=0 --numeric-owner \
    -cf - .PKGINFO .MTREE usr | zstd -q -T0 -19 -o "$DIST/$ARCH_NAME"
)

# PKGBUILD for rebuilding the Arch package from the release tarball with makepkg.
TAR_SHA256="$(sha256sum "$DIST/$LINUX_NAME.tar.gz" | cut -d' ' -f1)"
sed \
  -e "s|__VERSION__|$VERSION|g" \
  -e "s|__TAR_SHA256__|$TAR_SHA256|g" \
  "$ROOT/packaging/arch/PKGBUILD.in" > "$DIST/PKGBUILD"
chmod 0644 "$DIST/PKGBUILD"

# ---------------------------------------------------------------------------
# Installer copy and checksums
# ---------------------------------------------------------------------------
install -m 0755 "$ROOT/install.sh" "$DIST/install.sh"
echo "==> writing checksums"
(
  cd "$DIST"
  rm -f SHA256SUMS
  files=(
    "lotus-${VERSION}-linux-amd64.tar.gz"
    "lotus_${VERSION}_amd64.deb"
    "lotus-${VERSION}-1.x86_64.rpm"
    "lotus-${VERSION}-1-x86_64.pkg.tar.zst"
    "lotus-${VERSION}-windows-amd64.zip"
    "PKGBUILD"
    "install.sh"
  )
  for f in "${files[@]}"; do
    [ -f "$f" ] || { echo "missing artifact $f" >&2; exit 1; }
  done
  sha256sum "${files[@]}" > SHA256SUMS
)

echo
echo "Artifacts in $DIST:"
ls -lh "$DIST"

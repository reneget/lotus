#!/usr/bin/env bash
# Lotus one-command installer.
#
# Public release (from anywhere):
#   curl -fsSL https://raw.githubusercontent.com/reneget/lotus/main/install.sh | bash
# Private release / local build:
#   ./install.sh                       # uses ./dist built by `make package`
#   ./install.sh --version v1.1.1      # downloads a GitHub release
#   ./install.sh --prefix ~/.local --no-wizard
#
# Chooses .deb on Debian/Ubuntu, .rpm on Fedora/RHEL, .pkg.tar.zst on Arch,
# otherwise the Linux tarball. After installing it starts `lotus setup` in the terminal unless
# --no-wizard is given.
set -euo pipefail

REPO="${LOTUS_REPO:-reneget/lotus}"
VERSION="${LOTUS_VERSION:-}"
DIST_SRC="${LOTUS_DIST:-}"
PREFIX=""
NO_WIZARD=0
NO_START=0
FORCE_TAR=0
TMP="$(mktemp -d "${TMPDIR:-/tmp}/lotus-install.XXXXXX")"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

usage() {
  cat <<'EOF'
Установка Lotus одной командой.

Использование:
  install.sh [--version TAG] [--dist DIR] [--prefix DIR] [--tar]
             [--no-wizard] [--no-start]

Опции:
  --version TAG    версия релиза на GitHub (например v1.1.1 или 1.1.1);
                   по умолчанию последний релиз (или версия из локального dist)
  --dist DIR       использовать уже собранные пакеты из каталога dist
  --prefix DIR     установить tar-архив в DIR (bin/lotus, share/lotus) без пакетного менеджера
  --tar            принудительно установить tar.gz вместо пакета дистрибутива
  --no-wizard      не запускать мастер настройки после установки
  --no-start       передать --no-start мастеру (настроить, но не запускать стек)
  -h, --help       эта справка

Переменные: LOTUS_REPO, LOTUS_VERSION, LOTUS_DIST, GITHUB_TOKEN (для приватных релизов).
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --version)
      [ $# -ge 2 ] || { echo "--version требует значение" >&2; exit 2; }
      VERSION="$2"; shift 2 ;;
    --version=*) VERSION="${1#*=}"; shift ;;
    --dist)
      [ $# -ge 2 ] || { echo "--dist требует каталог" >&2; exit 2; }
      DIST_SRC="$2"; shift 2 ;;
    --dist=*) DIST_SRC="${1#*=}"; shift ;;
    --prefix)
      [ $# -ge 2 ] || { echo "--prefix требует каталог" >&2; exit 2; }
      PREFIX="$2"; shift 2 ;;
    --prefix=*) PREFIX="${1#*=}"; shift ;;
    --no-wizard) NO_WIZARD=1; shift ;;
    --no-start) NO_START=1; shift ;;
    --tar) FORCE_TAR=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Неизвестный аргумент: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# Locate a local dist directory when the script sits in a checkout or in dist/.
if [ -z "$DIST_SRC" ]; then
  SCRIPT_DIR=""
  if [ -n "${BASH_SOURCE[0]:-}" ] && [ -e "${BASH_SOURCE[0]}" ]; then
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  fi
  if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/SHA256SUMS" ] && ls "$SCRIPT_DIR"/lotus-* "$SCRIPT_DIR"/lotus_* >/dev/null 2>&1; then
    DIST_SRC="$SCRIPT_DIR"
  elif [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/dist/SHA256SUMS" ]; then
    DIST_SRC="$SCRIPT_DIR/dist"
  fi
fi

if [ -z "$VERSION" ] && [ -n "$DIST_SRC" ]; then
  for f in "$DIST_SRC"/lotus_*_amd64.deb "$DIST_SRC"/lotus-*-linux-amd64.tar.gz "$DIST_SRC"/lotus-*-1.x86_64.rpm "$DIST_SRC"/lotus-*-1-x86_64.pkg.tar.zst; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    case "$base" in
      lotus_*_amd64.deb) VERSION="${base#lotus_}"; VERSION="${VERSION%_amd64.deb}" ;;
      lotus-*-linux-amd64.tar.gz) VERSION="${base#lotus-}"; VERSION="${VERSION%-linux-amd64.tar.gz}" ;;
      lotus-*-1.x86_64.rpm) VERSION="${base#lotus-}"; VERSION="${VERSION%-1.x86_64.rpm}" ;;
      lotus-*-1-x86_64.pkg.tar.zst) VERSION="${base#lotus-}"; VERSION="${VERSION%-1-x86_64.pkg.tar.zst}" ;;
    esac
    break
  done
fi

auth_args=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  auth_args=(-H "Authorization: Bearer $GITHUB_TOKEN")
fi

download() {
  # download <url> <dest> [asset-name-for-gh-fallback]
  local url="$1" dest="$2" asset="${3:-}"
  if curl -fsSL --retry 3 --connect-timeout 20 "${auth_args[@]}" -o "$dest" "$url" 2>/dev/null; then
    return 0
  fi
  if [ -n "$asset" ] && command -v gh >/dev/null 2>&1; then
    local dir tag
    dir="$(dirname "$dest")"
    tag="v${VERSION#v}"
    if gh release download "$tag" -R "$REPO" -p "$asset" -O "$dest" >/dev/null 2>&1; then
      return 0
    fi
  fi
  return 1
}

if [ -z "$DIST_SRC" ]; then
  if [ -z "$VERSION" ]; then
    api="https://api.github.com/repos/$REPO/releases/latest"
    tag="$(curl -fsSL --retry 3 "${auth_args[@]}" "$api" 2>/dev/null | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
    if [ -z "$tag" ]; then
      echo "Не удалось определить последнюю версию Lotus на GitHub." >&2
      echo "Укажите версию явно: --version v1.1.1 (или соберите пакеты: make package)." >&2
      exit 1
    fi
    VERSION="${tag#v}"
  else
    VERSION="${VERSION#v}"
  fi
  TAG="v${VERSION#v}"
  if [ "$(uname -s)" != "Linux" ]; then
    echo "Готовые пакеты собраны для Linux (deb/rpm/Arch/tar.gz) и Windows (zip)." >&2
    echo "На macOS запустите стек из исходников: git clone https://github.com/$REPO && cd lotus && docker compose -f docker-compose.release.yml up -d" >&2
    exit 1
  fi
  DEB_NAME="lotus_${VERSION}_amd64.deb"
  RPM_NAME="lotus-${VERSION}-1.x86_64.rpm"
  ARCH_NAME="lotus-${VERSION}-1-x86_64.pkg.tar.zst"
  TAR_NAME="lotus-${VERSION}-linux-amd64.tar.gz"
  echo "==> загрузка Lotus $VERSION из GitHub Releases ($REPO)"
  if ! download "https://github.com/$REPO/releases/download/$TAG/SHA256SUMS" "$TMP/SHA256SUMS"; then
    echo "Не удалось скачать SHA256SUMS релиза $TAG." >&2
    echo "Для приватного репозитория задайте GITHUB_TOKEN или соберите пакеты локально (make package)." >&2
    exit 1
  fi
  DEB_SRC="$TMP/$DEB_NAME"
  RPM_SRC="$TMP/$RPM_NAME"
  ARCH_SRC="$TMP/$ARCH_NAME"
  TAR_SRC="$TMP/$TAR_NAME"
  if [ -n "$PREFIX" ] || [ "$FORCE_TAR" = "1" ]; then
    PICKED="$TAR_NAME"
  elif command -v apt-get >/dev/null 2>&1 || command -v dpkg >/dev/null 2>&1; then
    PICKED="$DEB_NAME"
  elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1 || command -v rpm >/dev/null 2>&1; then
    PICKED="$RPM_NAME"
  elif command -v pacman >/dev/null 2>&1; then
    PICKED="$ARCH_NAME"
  else
    PICKED="$TAR_NAME"
  fi
  echo "    загрузка $PICKED"
  if ! download "https://github.com/$REPO/releases/download/$TAG/$PICKED" "$TMP/$PICKED" "$PICKED"; then
    echo "Не удалось скачать $PICKED." >&2
    exit 1
  fi
  (
    cd "$TMP"
    grep "  $PICKED\$" SHA256SUMS > "SHA256SUMS.$PICKED" || true
    if [ -s "SHA256SUMS.$PICKED" ]; then
      sha256sum -c "SHA256SUMS.$PICKED"
    else
      echo "В SHA256SUMS нет записи для $PICKED — пропускаю проверку." >&2
    fi
  )
else
  if [ ! -d "$DIST_SRC" ]; then
    echo "Каталог dist не найден: $DIST_SRC" >&2
    exit 1
  fi
  DIST_SRC="$(cd "$DIST_SRC" && pwd)"
  [ -n "$VERSION" ] || { echo "В $DIST_SRC не найден пакет Lotus." >&2; exit 1; }
  VERSION="${VERSION#v}"
  DEB_SRC="$DIST_SRC/lotus_${VERSION}_amd64.deb"
  RPM_SRC="$DIST_SRC/lotus-${VERSION}-1.x86_64.rpm"
  ARCH_SRC="$DIST_SRC/lotus-${VERSION}-1-x86_64.pkg.tar.zst"
  TAR_SRC="$DIST_SRC/lotus-${VERSION}-linux-amd64.tar.gz"
  echo "==> локальные пакеты Lotus $VERSION из $DIST_SRC"
  if [ -f "$DIST_SRC/SHA256SUMS" ]; then
    if [ -n "$PREFIX" ] || [ "$FORCE_TAR" = "1" ]; then
      PICKED="lotus-${VERSION}-linux-amd64.tar.gz"
    elif command -v apt-get >/dev/null 2>&1 || command -v dpkg >/dev/null 2>&1; then
      PICKED="lotus_${VERSION}_amd64.deb"
    elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1 || command -v rpm >/dev/null 2>&1; then
      PICKED="lotus-${VERSION}-1.x86_64.rpm"
    elif command -v pacman >/dev/null 2>&1; then
      PICKED="lotus-${VERSION}-1-x86_64.pkg.tar.zst"
    else
      PICKED="lotus-${VERSION}-linux-amd64.tar.gz"
    fi
    if [ -f "$DIST_SRC/$PICKED" ]; then
      (
        cd "$DIST_SRC"
        grep "  $PICKED\$" SHA256SUMS > "$TMP/one.sha" || true
        if [ -s "$TMP/one.sha" ]; then
          sha256sum -c "$TMP/one.sha"
        fi
      )
    fi
  fi
fi

if [ -z "${PICKED:-}" ]; then
  if [ -n "$PREFIX" ] || [ "$FORCE_TAR" = "1" ]; then
    PICKED="lotus-${VERSION}-linux-amd64.tar.gz"
  elif [ -f "${DEB_SRC:-}" ] && { command -v apt-get >/dev/null 2>&1 || command -v dpkg >/dev/null 2>&1; }; then
    PICKED="lotus_${VERSION}_amd64.deb"
  elif [ -f "${RPM_SRC:-}" ] && { command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1 || command -v rpm >/dev/null 2>&1; }; then
    PICKED="lotus-${VERSION}-1.x86_64.rpm"
  elif [ -f "${ARCH_SRC:-}" ] && command -v pacman >/dev/null 2>&1; then
    PICKED="lotus-${VERSION}-1-x86_64.pkg.tar.zst"
  else
    PICKED="lotus-${VERSION}-linux-amd64.tar.gz"
  fi
fi

SUDO=""
if [ "$(id -u)" != "0" ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

LOTUS_BIN=""
install_tar() {
  local src="$1" prefix="$2"
  [ -f "$src" ] || { echo "Архив не найден: $src" >&2; exit 1; }
  local unpack="$TMP/unpack"
  rm -rf "$unpack" && mkdir -p "$unpack"
  tar -xzf "$src" -C "$unpack"
  local root="$unpack/lotus-${VERSION}-linux-amd64"
  [ -x "$root/lotus" ] || { echo "В архиве нет бинарника lotus" >&2; exit 1; }
  local bin_dir="$prefix/bin" share_dir="$prefix/share"
  if [ "$prefix" = "/usr/local" ] || [ "$prefix" = "/usr" ]; then
    $SUDO install -d "$bin_dir" "$share_dir/lotus" "$share_dir/doc/lotus"
    $SUDO install -m 0755 "$root/lotus" "$bin_dir/lotus"
    $SUDO cp -a "$root/share/lotus/." "$share_dir/lotus/"
    $SUDO install -m 0644 "$root/README.md" "$root/README.ru.md" "$root/LICENSE" "$root/NOTICE" "$root/.env.example" "$share_dir/doc/lotus/"
  else
    install -d "$bin_dir" "$share_dir/lotus" "$share_dir/doc/lotus"
    install -m 0755 "$root/lotus" "$bin_dir/lotus"
    cp -a "$root/share/lotus/." "$share_dir/lotus/"
    install -m 0644 "$root/README.md" "$root/README.ru.md" "$root/LICENSE" "$root/NOTICE" "$root/.env.example" "$share_dir/doc/lotus/"
  fi
  LOTUS_BIN="$bin_dir/lotus"
  echo "==> Lotus установлен в $prefix"
  case ":$PATH:" in
    *":$bin_dir:"*) ;;
    *) echo "    Добавьте $bin_dir в PATH: export PATH=\"$bin_dir:\$PATH\"" ;;
  esac
}

case "$PICKED" in
  *.deb)
    [ -f "$DEB_SRC" ] || { echo ".deb не найден: $DEB_SRC" >&2; exit 1; }
    echo "==> установка Debian-пакета (потребуется Docker и compose plugin)"
    if command -v apt-get >/dev/null 2>&1; then
      $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y "$DEB_SRC"
    else
      $SUDO dpkg -i "$DEB_SRC"
    fi
    LOTUS_BIN="/usr/bin/lotus"
    ;;
  *.rpm)
    [ -f "$RPM_SRC" ] || { echo ".rpm не найден: $RPM_SRC" >&2; exit 1; }
    echo "==> установка RPM-пакета (потребуется Docker и compose plugin)"
    if command -v dnf >/dev/null 2>&1; then
      $SUDO dnf install -y "$RPM_SRC"
    elif command -v yum >/dev/null 2>&1; then
      $SUDO yum localinstall -y "$RPM_SRC"
    else
      $SUDO rpm -Uvh "$RPM_SRC"
    fi
    LOTUS_BIN="/usr/bin/lotus"
    ;;
  *.pkg.tar.zst)
    [ -f "$ARCH_SRC" ] || { echo "Arch-пакет не найден: $ARCH_SRC" >&2; exit 1; }
    echo "==> установка Arch-пакета (потребуется Docker и docker-compose)"
    $SUDO pacman -U --noconfirm "$ARCH_SRC"
    LOTUS_BIN="/usr/bin/lotus"
    ;;
  *.tar.gz)
    if [ -z "$PREFIX" ]; then
      if [ "$(id -u)" = "0" ]; then PREFIX="/usr/local"; else PREFIX="$HOME/.local"; fi
    fi
    # Resolve relative prefixes such as ./local before changing directories.
    case "$PREFIX" in
      /*) ;;
      *) PREFIX="$(pwd)/$PREFIX" ;;
    esac
    install_tar "$TAR_SRC" "$PREFIX"
    ;;
  *)
    echo "Не удалось выбрать пакет для установки" >&2; exit 1 ;;
esac

VERSION_OUT="$("$LOTUS_BIN" --version 2>/dev/null || true)"
echo "==> $VERSION_OUT"

if [ "$NO_WIZARD" = "1" ]; then
  exit 0
fi
SETUP_ARGS=()
if [ "$NO_START" = "1" ]; then
  SETUP_ARGS+=(--no-start)
fi
if [ -e /dev/tty ] && [ -r /dev/tty ] && [ -w /dev/tty ] && [ -t 1 ]; then
  echo "==> запуск мастера настройки Lotus"
  "$LOTUS_BIN" setup "${SETUP_ARGS[@]}" < /dev/tty > /dev/tty 2>&1 || {
    echo "Мастер не завершился. Запустите вручную: lotus setup" >&2
    exit 1
  }
else
  echo "==> терминал не интерактивен. Запустите мастер вручную: lotus setup"
fi

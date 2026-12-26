SHELL := /bin/bash
VERSION ?= 1.1.1
GO ?= go
LOTUSCTL := tools/lotusctl
BUILD_DIR := build
DIST_DIR := dist

.PHONY: build test vet fmt package release clean

build:
	@mkdir -p $(BUILD_DIR)
	cd $(LOTUSCTL) && CGO_ENABLED=0 $(GO) build -trimpath \
		-ldflags "-s -w -X main.version=$(VERSION)" -o ../../$(BUILD_DIR)/lotus .

test:
	cd $(LOTUSCTL) && $(GO) test -race ./...

vet:
	cd $(LOTUSCTL) && $(GO) vet ./...

fmt:
	cd $(LOTUSCTL) && gofmt -w *.go

# Build all release packages into dist/: .tar.gz, .deb, .rpm, Arch
# .pkg.tar.zst, Windows .zip, PKGBUILD, install.sh and SHA256SUMS.
# Requires go, dpkg-deb, rpmbuild, zstd, python3, zip, tar and sha256sum.
package:
	VERSION="$(VERSION)" ./scripts/package.sh

# Full gate: tests, vet and packages.
release: test vet package

clean:
	rm -rf $(BUILD_DIR) $(DIST_DIR)

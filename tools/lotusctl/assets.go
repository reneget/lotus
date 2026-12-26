package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// bundleFiles is everything a standalone installation needs at runtime. The
// compose files mount services/schema relative to themselves, so the CLI copies
// this set into <data dir>/bundle before every compose operation.
var bundleFiles = []string{
	"docker-compose.release.yml",
	"docker-compose-suricata.release.yml",
	"services/schema/schema.sql",
	"services/schema/functions.sql",
	"services/schema/system.sql",
	"services/schema/statistics.sql",
}

// findAssets locates the directory holding docker-compose.release.yml and the
// SQL schema. Priority: LOTUS_ASSETS, installed share/lotus next to the
// executable, /usr/share/lotus, then the source checkout (cwd or executable).
func findAssets() (string, error) {
	if p := strings.TrimSpace(os.Getenv("LOTUS_ASSETS")); p != "" {
		root := absPath(p)
		if err := validateAssets(root); err != nil {
			return "", fmt.Errorf("LOTUS_ASSETS=%s: %w", p, err)
		}
		return root, nil
	}
	var candidates []string
	if exe, err := os.Executable(); err == nil {
		if resolved, err := filepath.EvalSymlinks(exe); err == nil {
			exe = resolved
		}
		dir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(dir, "share", "lotus"),
			filepath.Join(dir, "..", "share", "lotus"),
		)
	}
	if cwd, err := os.Getwd(); err == nil {
		dir := cwd
		for i := 0; i < 6; i++ {
			candidates = append(candidates, dir)
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	candidates = append(candidates, "/usr/share/lotus")
	seen := make(map[string]bool)
	var tried []string
	for _, candidate := range candidates {
		abs := absPath(candidate)
		if seen[abs] {
			continue
		}
		seen[abs] = true
		if err := validateAssets(abs); err == nil {
			return abs, nil
		} else {
			tried = append(tried, abs)
		}
	}
	return "", errors.New("не найдены файлы поставки Lotus (docker-compose.release.yml и services/schema); " +
		"установите пакет .deb/.rpm или задайте LOTUS_ASSETS; проверено: " + strings.Join(tried, ", "))
}

func validateAssets(root string) error {
	for _, rel := range bundleFiles {
		info, err := os.Stat(filepath.Join(root, filepath.FromSlash(rel)))
		if err != nil {
			return fmt.Errorf("нет %s", rel)
		}
		if info.IsDir() {
			return fmt.Errorf("%s — каталог, ожидался файл", rel)
		}
	}
	return nil
}

// prepareBundle copies the compose files and SQL schema into the data dir so
// Docker bind mounts always resolve, even when the executable was installed by
// a package or unpacked from a tarball.
func prepareBundle(assets, dataDir string) (string, error) {
	if err := validateAssets(assets); err != nil {
		return "", err
	}
	bundle := filepath.Join(dataDir, "bundle")
	for _, rel := range bundleFiles {
		src := filepath.Join(assets, filepath.FromSlash(rel))
		dst := filepath.Join(bundle, filepath.FromSlash(rel))
		data, err := os.ReadFile(src)
		if err != nil {
			return "", fmt.Errorf("чтение %s: %w", src, err)
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return "", fmt.Errorf("каталог %s: %w", filepath.Dir(dst), err)
		}
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			return "", fmt.Errorf("запись %s: %w", dst, err)
		}
	}
	return bundle, nil
}

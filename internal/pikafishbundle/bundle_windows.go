//go:build amd64 && pikafish_bundle

package pikafishbundle

import (
	"crypto/sha256"
	"embed"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
)

//go:embed payload/pikafish.exe payload/pikafish.nnue payload/Copying.txt payload/NNUE-License.md payload/README.md
var payload embed.FS

var Path = sync.OnceValues(materialize)

func materialize() (string, error) {
	cache, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	names := []string{"pikafish.exe", "pikafish.nnue", "Copying.txt", "NNUE-License.md", "README.md"}
	hashes := make([][sha256.Size]byte, len(names))
	digest := sha256.New()
	for i, name := range names {
		source, err := payload.Open("payload/" + name)
		if err != nil {
			return "", err
		}
		hash := sha256.New()
		_, readErr := io.Copy(hash, source)
		err = errors.Join(readErr, source.Close())
		if err != nil {
			return "", err
		}
		hash.Sum(hashes[i][:0])
		digest.Write(hashes[i][:])
	}
	dir := filepath.Join(cache, "ChessGame", "Pikafish", fmt.Sprintf("%x", digest.Sum(nil)))
	if err = os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	for i, name := range names {
		if err = cacheFile(dir, name, hashes[i]); err != nil {
			return "", fmt.Errorf("%s: %w", name, err)
		}
	}
	return filepath.Join(dir, "pikafish.exe"), nil
}

func cacheFile(dir, name string, checksum [sha256.Size]byte) error {
	target := filepath.Join(dir, name)
	if matches(target, checksum) {
		return nil
	}
	source, err := payload.Open("payload/" + name)
	if err != nil {
		return err
	}
	defer source.Close()
	temp, err := os.CreateTemp(dir, ".pikafish-*")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	_, writeErr := io.Copy(temp, source)
	if err = errors.Join(writeErr, temp.Close()); err != nil {
		return err
	}
	if err = os.Rename(temp.Name(), target); err != nil {
		// Another copy of the application may have installed the same file.
		if !matches(target, checksum) {
			return err
		}
	}
	return nil
}

func matches(path string, checksum [sha256.Size]byte) bool {
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	hash := sha256.New()
	if _, err = io.Copy(hash, file); err != nil {
		return false
	}
	var actual [sha256.Size]byte
	hash.Sum(actual[:0])
	return actual == checksum
}

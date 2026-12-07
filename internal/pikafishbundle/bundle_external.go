//go:build !windows || !amd64 || !pikafish_bundle

package pikafishbundle

func Path() (string, error) {
	return "", nil
}

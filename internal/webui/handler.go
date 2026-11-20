package webui

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed dist
var files embed.FS

func NewHandler(api http.Handler) (http.Handler, error) {
	assets, err := fs.Sub(files, "dist")
	if err != nil {
		return nil, err
	}
	static := http.FileServer(http.FS(assets))
	mux := http.NewServeMux()
	mux.Handle("/api/", api)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name != "." {
			if _, err := fs.Stat(assets, name); err == nil {
				static.ServeHTTP(w, r)
				return
			}
		}
		index, err := fs.ReadFile(assets, "index.html")
		if err != nil {
			index, err = fs.ReadFile(assets, "placeholder.html")
			if err != nil {
				http.Error(w, "frontend is not built; run build.ps1", http.StatusServiceUnavailable)
				return
			}
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(index)
	})
	return mux, nil
}

package appserver

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"go-quick/internal/api"
	"go-quick/internal/webui"
)

type Server struct {
	URL    string
	server *http.Server
	Errors chan error
}

func Start(address string) (*Server, error) {
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return nil, fmt.Errorf("listen on %s: %w", address, err)
	}
	return serve(listener)
}

func StartEphemeral() (*Server, error) {
	return Start("127.0.0.1:0")
}

func serve(listener net.Listener) (*Server, error) {
	origins := strings.Split(os.Getenv("GO_QUICK_CORS_ORIGINS"), ",")
	apiHandler := api.WithCORS(api.NewHandler(), origins)
	handler, err := webui.NewHandler(apiHandler)
	if err != nil {
		_ = listener.Close()
		return nil, err
	}
	httpServer := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	server := &Server{
		URL:    "http://" + listener.Addr().String(),
		server: httpServer,
		Errors: make(chan error, 1),
	}
	go func() {
		server.Errors <- httpServer.Serve(listener)
		close(server.Errors)
	}()
	return server, nil
}

func (s *Server) Close(ctx context.Context) error {
	return s.server.Shutdown(ctx)
}

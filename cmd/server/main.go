package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go-quick/internal/appserver"
)

func main() {
	address := os.Getenv("GO_QUICK_ADDR")
	if address == "" {
		address = "127.0.0.1:34115"
	}
	server, err := appserver.Start(address)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Go Quick HTTP server listening at %s (database: %s)", server.URL, server.DatabasePath)

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	select {
	case err := <-server.Errors:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	case <-stop:
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := server.Close(ctx); err != nil {
		log.Printf("shutdown HTTP server: %v", err)
	}
}

package main

import (
	"context"
	"log"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"go-quick/internal/appserver"
)

func main() {
	backend, err := appserver.StartEphemeral()
	if err != nil {
		log.Fatal(err)
	}
	defer shutdownBackend(backend)

	app := application.New(application.Options{
		Name:        "象棋",
		Description: "象棋练习和对弈",
		OnShutdown:  func() { shutdownBackend(backend) },
	})
	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:      "main-window",
		Title:     "象棋",
		URL:       backend.URL,
		Width:     1280,
		Height:    820,
		MinWidth:  900,
		MinHeight: 620,
	})
	window.Center()
	window.Show()
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

func shutdownBackend(backend *appserver.Server) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := backend.Close(ctx); err != nil {
		log.Printf("shutdown local API: %v", err)
	}
}

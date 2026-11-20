# Go Quick

Go Quick is a small starter for applications that share one Go HTTP API and React frontend across two runtimes:

- A Wails desktop application starts the Go server on an available loopback port and opens its embedded frontend.
- A browser deployment runs the same Go HTTP server and serves the built frontend, or hosts the frontend separately and proxies `/api` to Go.

The repository contains only framework plumbing and a health-check example. Add product behavior in your application after copying or forking this starter.

## Development

Requirements: Go, Node.js, pnpm, and the platform prerequisites for Wails when building desktop binaries.

Run `dev.bat` on Windows. It starts the Go API at `127.0.0.1:34115` and Vite at `127.0.0.1:5173`. Vite proxies `/api` to the Go server. To change the API port, set the matching target in Vite's `GO_QUICK_API_URL` environment variable and the Go process's `GO_QUICK_ADDR` variable.

Run the API and embedded web server directly with:

```sh
go run ./cmd/server
```

The server listens on `127.0.0.1:34115` by default. Set `GO_QUICK_ADDR` to change the address; for example, use `0.0.0.0:8080` when the server must accept connections from other machines. Build the frontend first if you want the server to serve the real UI rather than the checked-in placeholder page.

## Build

On Windows, run:

```powershell
./build.ps1
```

The script builds the frontend, copies it into the Go embed directory, then creates `dist/go-quick.exe` (Wails desktop) and `dist/go-quick-server.exe` (HTTP server with embedded frontend).

## HTTP API

The starter exposes `GET /api/health`. Add application endpoints under `internal/api`; keep the UI independent of the runtime by calling HTTP endpoints instead of Wails-bound methods.

The frontend uses same-origin `/api` requests by default. Set `VITE_API_BASE_URL` at frontend build time when the API is hosted on a separate origin, and configure `GO_QUICK_CORS_ORIGINS` on the Go server as a comma-separated allowlist of frontend origins. In a same-origin B/S deployment, route `/api` to Go with the web server or reverse proxy; CORS is not needed in that setup.

## Layout

```text
cmd/
  desktop/       Wails entry point; starts Go on an ephemeral loopback port
  server/        Standalone HTTP entry point
internal/
  api/           HTTP routes
  appserver/     Listener lifecycle and API + frontend wiring
  webui/         Embedded frontend and SPA fallback
web/             React + TypeScript + Vite frontend
```

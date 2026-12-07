# Go Quick

## 象棋练习模式

1. 下载并解压 [Pikafish 官方发行包](https://github.com/official-pikafish/Pikafish/releases/latest)。将可执行文件与包内的 NNUE 权重文件放在同一目录。
2. 在项目根目录的 PowerShell 中设置引擎路径，再启动已有的开发入口。

```powershell
$env:PIKAFISH_PATH = 'C:\path\to\pikafish.exe'
.\dev.bat
```

如果已将名为 `pikafish` 的可执行文件加入 PATH，可以省略环境变量。首次启动前在 `web` 目录执行 `pnpm install --frozen-lockfile`。

练习时你执红。选中棋子后，点击合法落点即可走棋。想比较某一步时，先点「分析这步」，再选棋子和落点。「提示」会显示候选走法，点击变化中的着法可在棋盘上回放。「悔棋」撤回你最近的一着和 Pikafish 随后的应棋，之后仍由你走。棋谱保存在当前浏览器，刷新后会恢复棋局。点击「重新开局」会清空当前棋谱。

## 象棋对弈

从「对弈」菜单选择入门、标准或挑战，再开始一局和 Pikafish 的对弈。难度通过搜索深度和候选走法选择实现；提示与局面估分沿用练习模式的分析设置。

对弈棋谱保存在 Go 后端的 SQLite 数据库中。进行中的棋局可以从「对弈记录」继续；结束后可以逐着回放。悔棋前的走法也会作为单独的棋谱保留，投降会结束当前对弈并保留记录。

## 真人对弈房间

从「房间」创建一局，创建者执红。另一位玩家通过房间号或邀请链接加入并执黑。双方准备后自动开局。当前标签页刷新会恢复席位和棋局，对局结束后可在房间或「对弈记录」打开棋谱。

两位玩家需要访问同一个应用地址。开发时使用两台局域网设备，可以让 Go 仍监听默认的本地地址，再在 `web` 目录运行 `pnpm dev -- --host 0.0.0.0`。两台设备用主机的局域网 IP 和 Vite 端口访问，再分享页面生成的邀请链接。同机测试可用两个独立标签页或两个浏览器窗口。

## 项目结构

Go Quick is a small starter for applications that share one Go HTTP API and React frontend across two runtimes:

- A Wails desktop application starts the Go server on an available loopback port and opens its embedded frontend.
- A browser deployment runs the same Go HTTP server and serves the built frontend, or hosts the frontend separately and proxies `/api` to Go.

The repository contains framework plumbing plus a small system-settings example. The settings page demonstrates a complete frontend-to-SQLite data flow; add product behavior in your application after copying or forking this starter.

## Development

Requirements: Go, Node.js, pnpm, and the platform prerequisites for Wails when building desktop binaries.

Run `dev.bat` on Windows. It starts the Go API at `127.0.0.1:34115` and Vite at `127.0.0.1:5173`. Vite proxies `/api` to the Go server. To change the API port, set the matching target in Vite's `GO_QUICK_API_URL` environment variable and the Go process's `GO_QUICK_ADDR` variable.

Run the API and embedded web server directly with:

```sh
go run ./cmd/server
```

The server listens on `127.0.0.1:34115` by default. Set `GO_QUICK_ADDR` to change the address; for example, use `0.0.0.0:8080` when the server must accept connections from other machines. Set `GO_QUICK_DB` to choose the SQLite file path; by default it uses the operating system's user config directory under `go-quick/go-quick.db`. Build the frontend first if you want the server to serve the real UI rather than the checked-in placeholder page.

## Build

On Windows, run:

```powershell
./build.ps1
```

Windows x64 构建需要先把 Pikafish 官方发行包解压到项目根目录的 `Pikafish`，也可以运行 `./build.ps1 -PikafishDir <目录>` 指定位置。构建产物为 `dist/chess-game.exe`（桌面版）和 `dist/chess-game-server.exe`（HTTP 服务版）。两个 exe 均内置前端、Go 后端、Pikafish 和 NNUE 权重。

运行时会将内置引擎释放到当前用户的缓存目录。可用 `PIKAFISH_PATH` 覆盖内置版本。桌面版使用 Windows 的 WebView2 运行时；服务版启动后访问 `http://127.0.0.1:34115`。

On Linux, install Go, Node.js, and pnpm. The Wails desktop build also requires a C compiler, `pkg-config`, and the GTK 4, WebKitGTK 6.0, and libsoup 3 development packages. On Ubuntu 24.04 LTS, install the system dependencies with the following commands.

```sh
sudo apt update
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev libsoup-3.0-dev
```

Run `./build.sh` from the repository root. The script installs frontend dependencies using the lockfile and produces `dist/go-quick` (desktop) and `dist/go-quick-server` (HTTP server).

If the desktop app exits on Ubuntu GNOME with a GSettings error about `org.gnome.settings-daemon.plugins.xsettings` and `antialiasing`, launch it from a terminal inside the GNOME session and try reading the desktop settings through the portal.

```sh
env -u GSETTINGS_SCHEMA_DIR GTK_USE_PORTAL=1 ./dist/go-quick
```

You can check that the session exposes the font setting through the portal with this command.

```sh
busctl --user call org.freedesktop.portal.Desktop /org/freedesktop/portal/desktop org.freedesktop.portal.Settings Read ss org.gnome.desktop.interface font-antialiasing
```

If the schema error persists and XWayland is available, try the X11 backend for this launch with `GDK_BACKEND=x11 ./dist/go-quick`.

## HTTP API

The starter exposes `GET /api/health` and CRUD-style endpoints for the system configuration table: `GET /api/settings`, `POST /api/settings` (insert or update by key), and `DELETE /api/settings/{key}`. GORM automatically migrates the `app_settings` table at startup. SQLite uses `github.com/glebarez/sqlite`, a pure-Go driver that does not require CGO. Add application endpoints under `internal/api`; keep the UI independent of the runtime by calling HTTP endpoints instead of Wails-bound methods.

The frontend uses same-origin `/api` requests by default. Set `VITE_API_BASE_URL` at frontend build time when the API is hosted on a separate origin, and configure `GO_QUICK_CORS_ORIGINS` on the Go server as a comma-separated allowlist of frontend origins. In a same-origin B/S deployment, route `/api` to Go with the web server or reverse proxy; CORS is not needed in that setup.

## Layout

```text
cmd/
  desktop/       Wails entry point; starts Go on an ephemeral loopback port
  server/        Standalone HTTP entry point
internal/
  api/           HTTP routes and CORS configuration
  appserver/     Listener lifecycle and API + frontend wiring
  database/      SQLite connection and GORM auto-migration
  model/         Shared persistence models, including app settings
  webui/         Embedded frontend and SPA fallback
web/             React + TypeScript + Vite frontend with home and settings pages
```

param(
    [string]$PikafishDir = (Join-Path $PSScriptRoot "Pikafish")
)

$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$webDir = Join-Path $root "web"
$embeddedDir = Join-Path $root "internal\webui\dist"
$payloadDir = Join-Path $root "internal\pikafishbundle\payload"
$outputDir = Join-Path $root "dist"

foreach ($command in @("go", "node")) {
    Get-Command $command -ErrorAction Stop | Out-Null
}
$pnpm = Get-Command pnpm.cmd, pnpm.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (!$pnpm) { throw "pnpm executable not found." }
$target = @(go env GOOS GOARCH)
if ($LASTEXITCODE -ne 0 -or ($target -join "/") -ne "windows/amd64") {
    throw "This build requires Go targeting windows/amd64."
}

$engineFiles = [ordered]@{
    "Pikafish-Windows-x86-64-universal.exe" = "pikafish.exe"
    "pikafish.nnue" = "pikafish.nnue"
    "Copying.txt" = "Copying.txt"
    "NNUE-License.md" = "NNUE-License.md"
    "README.md" = "README.md"
}
foreach ($name in $engineFiles.Keys) {
    $source = Join-Path $PikafishDir $name
    if (!(Test-Path -LiteralPath $source -PathType Leaf)) {
        throw "Missing Pikafish release file: $source"
    }
}

$previousApiBase = $env:VITE_API_BASE_URL
$env:VITE_API_BASE_URL = "/"
Push-Location $webDir
try {
    if (!(Test-Path -LiteralPath "node_modules\.bin\vite.cmd" -PathType Leaf)) {
        & $pnpm.Source install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw "Frontend dependency installation failed." }
    }
    & $pnpm.Source build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
} finally {
    $env:VITE_API_BASE_URL = $previousApiBase
    Pop-Location
}
$webDist = Join-Path $webDir "dist"
if (!(Test-Path -LiteralPath (Join-Path $webDist "index.html") -PathType Leaf)) {
    throw "The frontend build did not produce index.html."
}

New-Item -ItemType Directory -Path $embeddedDir, $payloadDir, $outputDir -Force | Out-Null
$expectedEmbeddedDir = [IO.Path]::GetFullPath($embeddedDir)
$resolvedEmbeddedDir = (Resolve-Path -LiteralPath $embeddedDir).ProviderPath
if ($resolvedEmbeddedDir -ne $expectedEmbeddedDir -or
    ((Get-Item -LiteralPath $embeddedDir).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw "Unexpected frontend embed directory: $resolvedEmbeddedDir"
}
foreach ($entry in Get-ChildItem -LiteralPath $embeddedDir -Force) {
    if ($entry.Name -eq "placeholder.html") { continue }
    $resolvedEntry = (Resolve-Path -LiteralPath $entry.FullName).ProviderPath
    if ((Split-Path -Parent $resolvedEntry) -ne $resolvedEmbeddedDir -or
        ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected frontend embed asset: $resolvedEntry"
    }
    Remove-Item -LiteralPath $resolvedEntry -Recurse -Force
}
foreach ($entry in Get-ChildItem -LiteralPath $webDist -Force) {
    Copy-Item -LiteralPath $entry.FullName -Destination $embeddedDir -Recurse -Force
}
foreach ($name in $engineFiles.Keys) {
    Copy-Item -LiteralPath (Join-Path $PikafishDir $name) -Destination (Join-Path $payloadDir $engineFiles[$name]) -Force
}

$buildID = [Guid]::NewGuid().ToString("N")
$desktopTemp = Join-Path $outputDir "chess-game-$buildID.exe"
$serverTemp = Join-Path $outputDir "chess-game-server-$buildID.exe"
Push-Location $root
try {
    go build -trimpath -tags pikafish_bundle -ldflags "-H=windowsgui" -o $desktopTemp ./cmd/desktop
    if ($LASTEXITCODE -ne 0) { throw "Desktop build failed." }
    go build -trimpath -tags pikafish_bundle -o $serverTemp ./cmd/server
    if ($LASTEXITCODE -ne 0) { throw "Server build failed." }
    Move-Item -LiteralPath $desktopTemp -Destination (Join-Path $outputDir "chess-game.exe") -Force
    Move-Item -LiteralPath $serverTemp -Destination (Join-Path $outputDir "chess-game-server.exe") -Force
} finally {
    Pop-Location
    foreach ($temp in @($desktopTemp, $serverTemp)) {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
    }
}

Write-Host "Built chess-game.exe and chess-game-server.exe in $outputDir"

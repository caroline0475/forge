# forge installer (Windows / PowerShell)
# Installs Ollama (if missing), pulls a coding model, and links forge globally.

$ErrorActionPreference = "Stop"

function Test-Cmd($name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

Write-Host "==> forge installer" -ForegroundColor Cyan

# 1. Node check
if (-not (Test-Cmd "node")) {
  Write-Host "Node.js not found. Install from https://nodejs.org/ (v20 or newer) and re-run this script." -ForegroundColor Red
  exit 1
}
$nodeVer = (node --version) -replace "v",""
$major = [int]($nodeVer.Split(".")[0])
if ($major -lt 20) {
  Write-Host "Node $nodeVer is too old. Need v20+." -ForegroundColor Red
  exit 1
}
Write-Host "[ok] node $nodeVer"

# 2. Ollama check
if (-not (Test-Cmd "ollama")) {
  Write-Host "[!] Ollama not installed."
  Write-Host "    Install it from https://ollama.com/download/windows, then re-run this script."
  Write-Host "    (We do not auto-download Ollama — you should review what you install.)"
  exit 1
}
Write-Host "[ok] ollama installed"

# 3. Make sure Ollama is running
$running = $false
try {
  $resp = Invoke-WebRequest -Uri "http://localhost:11434/api/tags" -UseBasicParsing -TimeoutSec 3
  if ($resp.StatusCode -eq 200) { $running = $true }
} catch {}

if (-not $running) {
  Write-Host "[!] Ollama service is not running. Start it with: ollama serve" -ForegroundColor Yellow
  Write-Host "    (or open the Ollama desktop app.) Then re-run this script."
  exit 1
}
Write-Host "[ok] ollama service reachable"

# 4. Pull model
$model = if ($env:FORGE_MODEL) { $env:FORGE_MODEL } else { "qwen2.5-coder:7b" }
Write-Host "==> Pulling model: $model (this can take a few minutes)" -ForegroundColor Cyan
ollama pull $model
if ($LASTEXITCODE -ne 0) {
  Write-Host "Failed to pull $model." -ForegroundColor Red
  exit 1
}
Write-Host "[ok] model pulled"

# 5. Link forge globally
Push-Location $PSScriptRoot\..
Write-Host "==> Linking forge globally via npm" -ForegroundColor Cyan
npm link
if ($LASTEXITCODE -ne 0) {
  Write-Host "npm link failed. You can still run forge with: node bin/forge.js" -ForegroundColor Yellow
} else {
  Write-Host "[ok] 'forge' is now on your PATH"
}
Pop-Location

Write-Host ""
Write-Host "Done. Try it:" -ForegroundColor Green
Write-Host "  forge"
Write-Host ""
Write-Host "Tips:"
Write-Host "  - Drop a FORGE.md in any project to give forge persistent context."
Write-Host "  - Copy settings.example.json to settings.json to override the model or hooks."
Write-Host "  - For lighter / faster: `$env:FORGE_MODEL='qwen2.5-coder:1.5b'; .\scripts\install.ps1"

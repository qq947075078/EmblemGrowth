$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Push-Location $repoRoot
try {
    Write-Host "==> [1/4] Verifying Core & C# Bridge (Checks.dll)..." -ForegroundColor Cyan
    & "$repoRoot/tools/check.ps1"

    Write-Host "==> [2/4] Capturing compliant Retina UI states..." -ForegroundColor Cyan
    node "$PSScriptRoot/capture_states.cjs"
    if ($LASTEXITCODE) { throw "capture_states.cjs failed" }

    Write-Host "==> [3/4] Synthesizing Chinese Voiceover, SRT & Tactical-RPG Soundtrack..." -ForegroundColor Cyan
    python "$PSScriptRoot/build_audio.py"
    if ($LASTEXITCODE) { throw "build_audio.py failed" }

    Write-Host "==> [4/4] Rendering 1920x1080 @ 60fps Promo Videos & 16:9 Cover..." -ForegroundColor Cyan
    node "$PSScriptRoot/render_video.cjs"
    if ($LASTEXITCODE) { throw "render_video.cjs failed" }

    Write-Host "==> Promo Video Suite Built Successfully in out/promo/ !" -ForegroundColor Green
} finally {
    Pop-Location
}

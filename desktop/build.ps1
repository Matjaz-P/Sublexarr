# Run in a Python environment containing pyinstaller and pysubs2.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $src = (Get-Location).Path
    New-Item -ItemType Directory -Force -Path '.docker-test/organizer-build', 'deploy-output/desktop' | Out-Null
    python -m PyInstaller --noconfirm --clean --windowed --onefile --name Sublexarr-Organizer `
        --paths $src --icon "$src/frontend/public/images/favicon.ico" `
        --add-data "$src/libs/babelfish/data/iso-639-3.tab:desktop" `
        --add-data "$src/libs/babelfish-0.6.1.dist-info/licenses/LICENSE:licenses/babelfish" `
        --add-data "$src/libs/pysubs2-1.8.1.dist-info/licenses/LICENSE.txt:licenses/pysubs2" `
        --add-data "$src/LICENSE:licenses" --specpath .docker-test/organizer-build `
        --distpath deploy-output/desktop --workpath .docker-test/organizer-build/work desktop/window.py
    if ($LASTEXITCODE) {throw 'Packaging failed'}
    $check = Start-Process -FilePath '.\deploy-output\desktop\Sublexarr-Organizer.exe' `
        -ArgumentList '--self-check' -WindowStyle Hidden -PassThru -Wait
    if ($check.ExitCode -ne 0) {throw 'Packaged self-check failed'}
    Get-Item -LiteralPath 'deploy-output/desktop/Sublexarr-Organizer.exe' | Select-Object Name,Length
} finally {
    Pop-Location
}

# Run in an isolated Python environment with desktop/requirements.txt installed.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $src = (Get-Location).Path
    New-Item -ItemType Directory -Force -Path '.docker-test/organizer-build', 'deploy-output/desktop', '.docker-test/organizer-dist' | Out-Null
    foreach ($code in 'eng','slv') {
        if (!(Test-Path -LiteralPath "data/tessdata/$code.traineddata")) { throw "Install the $code OCR model in data/tessdata" }
    }
    $site = python -c "import sysconfig; print(sysconfig.get_paths()['platlib'])"
    python -m PyInstaller --noconfirm --clean --windowed --onefile --name Sublexarr-Organizer `
        --paths $src --icon "$src/frontend/public/images/favicon.ico" `
        --collect-submodules av --collect-data certifi --collect-data tesserocr `
        --add-binary "$site/av.libs/*.dll:av.libs" --add-binary "$site/tesserocr.libs/*.dll:tesserocr.libs" `
        --add-data "$src/data/tessdata/eng.traineddata:tessdata" `
        --add-data "$src/data/tessdata/slv.traineddata:tessdata" `
        --add-data "$src/libs/babelfish/data/iso-639-3.tab:desktop" `
        --add-data "$src/libs/babelfish-0.6.1.dist-info/licenses/LICENSE:licenses/babelfish" `
        --add-data "$src/libs/pysubs2-1.8.1.dist-info/licenses/LICENSE.txt:licenses/pysubs2" `
        --add-data "$src/LICENSE:licenses" --specpath .docker-test/organizer-build `
        --distpath .docker-test/organizer-dist --workpath .docker-test/organizer-build/work desktop/window.py
    if ($LASTEXITCODE) {throw 'Packaging failed'}
    $check = Start-Process -FilePath '.\.docker-test\organizer-dist\Sublexarr-Organizer.exe' `
        -ArgumentList '--self-check' -WindowStyle Hidden -PassThru -Wait
    if ($check.ExitCode -ne 0) {throw 'Packaged self-check failed'}
    Copy-Item -LiteralPath '.docker-test/organizer-dist/Sublexarr-Organizer.exe' -Destination 'deploy-output/desktop/Sublexarr-Organizer.exe' -Force
    Get-Item -LiteralPath 'deploy-output/desktop/Sublexarr-Organizer.exe' | Select-Object Name,Length
} finally {
    Pop-Location
}

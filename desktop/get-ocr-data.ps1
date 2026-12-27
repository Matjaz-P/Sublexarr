# Windows OCR data from the Tesseract project. Verify before packaging.
$ErrorActionPreference = 'Stop'
$folder = Join-Path (Split-Path -Parent $PSScriptRoot) 'data/tessdata'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$expected = @{
    eng = '7D4322BD2A7749724879683FC3912CB542F19906C83BCC1A52132556427170B2'
    slv = 'B937632C17CE5FDF20535D25FEEC044DA10A0C4C8234F4302D5606FD671CF60D'
}
foreach ($code in $expected.Keys) {
    $file = Join-Path $folder "$code.traineddata"
    if (!(Test-Path -LiteralPath $file)) {
        Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/$code.traineddata" -OutFile $file
    }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected[$code]) {
        throw "Unexpected $code OCR model. Check the official tessdata_fast release before packaging."
    }
    Write-Output "Verified $code language data"
}

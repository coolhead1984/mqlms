$ErrorActionPreference = 'Stop'

$electronPath = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electronPath)) {
    throw 'The Quote Studio desktop runtime is not installed. Run npm install in the Quote Studio folder, then try again.'
}

Start-Process -FilePath $electronPath -ArgumentList ('"{0}"' -f $PSScriptRoot) -WorkingDirectory $PSScriptRoot

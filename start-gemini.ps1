$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Write-Host 'Bharat Trust Log Final - Gemini-enabled local demo'
$secret = Read-Host 'Enter your private Google AI Studio API key (hidden)' -AsSecureString
if ($secret.Length -eq 0) { throw 'No key entered. Use start.bat for the offline fallback demo.' }
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $env:GEMINI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  if (-not $env:GEMINI_MODEL) { $env:GEMINI_MODEL = 'gemini-3.8-flash' }
  $env:BTL_SEED = '1'
  $env:PORT = '3004'
  Write-Host 'Open http://localhost:3004. The key is not written to disk.'
  node server.mjs
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue
  $secret.Dispose()
}

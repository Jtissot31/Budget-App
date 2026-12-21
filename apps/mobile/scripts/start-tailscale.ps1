# Metro for the dev client, reachable over Tailscale (phone off the home Wi-Fi).
# Usage: powershell -ExecutionPolicy Bypass -File scripts/start-tailscale.ps1
$ip = (& tailscale ip -4 | Select-Object -First 1).Trim()
if (-not $ip) { Write-Error 'Tailscale IP introuvable : Tailscale est-il connecte ?'; exit 1 }
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $ip
Write-Host "Metro sur Tailscale : http://${ip}:8081"
npm run start:dev-client

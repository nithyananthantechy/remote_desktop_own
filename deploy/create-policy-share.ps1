# Creates the shared policy folder used by the admin console and all employee
# clients. Run this in PowerShell as Administrator on the admin machine.
#
# After running, set the same policyDir path on every client, for example:
#   C:\Users\<user>\AppData\Roaming\NITECHSPARK\RemoteDesktop\config.json
#   { "policyDir": "\\\\ADMIN-PC\\NITECHSPARK-RD" }

$ErrorActionPreference = "Stop"

$sharePath = "C:\NITECHSPARK-RD"
$shareName = "NITECHSPARK-RD"

New-Item -ItemType Directory -Force -Path $sharePath | Out-Null
foreach ($sub in @("presence", "requests", "sessions", "frames", "input")) {
  New-Item -ItemType Directory -Force -Path (Join-Path $sharePath $sub) | Out-Null
}

# Grant local users read/write (LAN pilot only — use dedicated accounts or AD
# groups in production).
$acl = Get-Acl $sharePath
$rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
  "Users", "Modify", "ContainerInherit,ObjectInherit", "None", "Allow"
)
$acl.SetAccessRule($rule)
Set-Acl -Path $sharePath -AclObject $acl

if (-not (Get-SmbShare -Name $shareName -ErrorAction SilentlyContinue)) {
  New-SmbShare -Name $shareName -Path $sharePath -FullAccess "Users" | Out-Null
}

Write-Host ""
Write-Host "Policy share ready:" -ForegroundColor Green
Write-Host ("  Local path : " + $sharePath)
Write-Host ("  UNC path   : \\" + $env:COMPUTERNAME + "\" + $shareName)
Write-Host ""
Write-Host "Set this UNC path as policyDir in config.json on every PC:"
Write-Host ('  {"policyDir":"\\\\' + $env:COMPUTERNAME + '\\' + $shareName + '"}')
Write-Host ""
Write-Host "For remote offices, put the machines on a VPN; do not expose SMB to the internet."

[CmdletBinding()]
param([string]$PythonPath)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!$PythonPath) { $PythonPath = Join-Path $root 'env\Scripts\python.exe' }
$python = (Resolve-Path $PythonPath).Path
Push-Location $root
try {
    & $python -c "import scripts.pull_cases"
    if ($LASTEXITCODE -ne 0) { throw 'Install requirements.txt in the selected Python environment first.' }
} finally { Pop-Location }
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
$action = New-ScheduledTaskAction -Execute $python -Argument '-m scripts.pull_cases' -WorkingDirectory $root
$boot = New-ScheduledTaskTrigger -AtStartup
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5) -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
$name = 'FinSight-MySQL-Sync'
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($boot,$hourly) -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name
Get-ScheduledTask -TaskName $name | Select-Object TaskName,State

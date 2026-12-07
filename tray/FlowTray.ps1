param(
    [ValidateRange(1, 65535)][int]$Port = 8090,
    [string]$ServerHost = '127.0.0.1',
    [System.Management.Automation.PSCredential]$Credential
)

$ErrorActionPreference = 'Stop'
if ($Credential -and $ServerHost -notin @('127.0.0.1', 'localhost', '::1', '[::1]')) {
    throw 'Use loopback when passing HTTP credentials to the tray.'
}
if ($ServerHost -eq '::1') { $ServerHost = '[::1]' }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Net.Http
[System.Windows.Forms.Application]::EnableVisualStyles()

if (-not ('FlowTrayNative' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class FlowTrayNative {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool DestroyIcon(IntPtr hIcon);
}
'@
}

$script:baseUri = "http://${ServerHost}:${Port}"
$script:Credential = $Credential
$script:context = [System.Windows.Forms.ApplicationContext]::new()
$script:menu = [System.Windows.Forms.ContextMenuStrip]::new()
$script:menu.ShowImageMargin = $false
$script:stateItem = $script:menu.Items.Add('Server: connecting')
$script:titleItem = $script:menu.Items.Add('Active torrent: none')
$script:speedItem = $script:menu.Items.Add('Download: 0 MiB/s')
$script:bufferItem = $script:menu.Items.Add('Buffer: 0 s')
$script:peersItem = $script:menu.Items.Add('Peers: 0')
foreach ($item in @($script:stateItem, $script:titleItem, $script:speedItem, $script:bufferItem, $script:peersItem)) {
    $item.Enabled = $false
}
[void]$script:menu.Items.Add([System.Windows.Forms.ToolStripSeparator]::new())
$script:openItem = $script:menu.Items.Add('Open UI')
$script:copyLanItem = $script:menu.Items.Add('Copy LAN / Lampa URL')
$script:updateItem = $script:menu.Items.Add('Check for Updates')
$script:restartItem = $script:menu.Items.Add('Restart Service')
$script:pauseItem = $script:menu.Items.Add('Pause')
$script:resumeItem = $script:menu.Items.Add('Resume')
[void]$script:menu.Items.Add([System.Windows.Forms.ToolStripSeparator]::new())
$script:exitItem = $script:menu.Items.Add('Exit Tray')

$script:iconCache = @{}
$script:currentBadgeKey = ''
$script:lanAddresses = @()
$script:trayTask = $null
$script:networkTask = $null
$script:actionTask = $null
$script:lastPollAt = [datetime]::MinValue
$script:lastNetworkPollAt = [datetime]::MinValue

$script:httpHandler = [System.Net.Http.HttpClientHandler]::new()
if ($script:Credential) {
    $script:httpHandler.Credentials = $script:Credential.GetNetworkCredential()
    $script:httpHandler.PreAuthenticate = $true
}
$script:httpClient = [System.Net.Http.HttpClient]::new($script:httpHandler)
$script:httpClient.Timeout = [TimeSpan]::FromSeconds(2)

function New-BadgeIcon {
    param([string]$Key, [System.Drawing.Color]$BadgeColor)
    if ($script:iconCache.ContainsKey($Key)) {
        return $script:iconCache[$Key]
    }
    $bmp = [System.Drawing.Bitmap]::new(16, 16)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $g.Clear([System.Drawing.Color]::Transparent)
        $bgBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(24, 34, 52))
        $dotBrush = [System.Drawing.SolidBrush]::new($BadgeColor)
        $ringPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(96, 165, 250), 1.5)
        try {
            $g.FillEllipse($bgBrush, 1, 1, 13, 13)
            $g.DrawEllipse($ringPen, 1, 1, 13, 13)
            $g.FillEllipse($dotBrush, 4, 4, 7, 7)
        } finally {
            $bgBrush.Dispose()
            $dotBrush.Dispose()
            $ringPen.Dispose()
        }
        $hIcon = $bmp.GetHicon()
        try {
            $managed = [System.Drawing.Icon]::FromHandle($hIcon).Clone()
            $script:iconCache[$Key] = $managed
            return $managed
        } finally {
            [void][FlowTrayNative]::DestroyIcon($hIcon)
        }
    } finally {
        $g.Dispose()
        $bmp.Dispose()
    }
}

function Set-TrayBadge {
    param([string]$State)
    $key = switch ($State) {
        'RUNNING' { 'running' }
        'PAUSED'  { 'paused' }
        'STARTING' { 'paused' }
        default   { 'offline' }
    }
    if ($key -eq $script:currentBadgeKey) { return }
    $color = switch ($key) {
        'running' { [System.Drawing.Color]::FromArgb(34, 197, 94) }
        'paused'  { [System.Drawing.Color]::FromArgb(245, 158, 11) }
        default   { [System.Drawing.Color]::FromArgb(148, 163, 184) }
    }
    $script:icon.Icon = New-BadgeIcon -Key $key -BadgeColor $color
    $script:currentBadgeKey = $key
}

$script:icon = [System.Windows.Forms.NotifyIcon]::new()
Set-TrayBadge -State 'connecting'
$script:icon.Text = 'TorrServer-Flow'
$script:icon.ContextMenuStrip = $script:menu
$script:icon.Visible = $true

function Apply-FlowTrayPayload {
    param([string]$Json)
    $status = $Json | ConvertFrom-Json -ErrorAction Stop
    $state = [string]$status.server_state
    $title = [string]$status.active_torrent
    if ([string]::IsNullOrWhiteSpace($title)) { $title = 'none' }
    if ($title.Length -gt 45) { $title = $title.Substring(0, 42) + '...' }
    $script:stateItem.Text = "Server: $state"
    $script:titleItem.Text = "Active torrent: $title"
    $script:speedItem.Text = ('Download: {0:N1} MiB/s' -f ([double]$status.download_rate / 1MB))
    $script:bufferItem.Text = ('Buffer: {0:N0} s' -f [double]$status.buffer_seconds)
    $script:peersItem.Text = "Peers: $($status.peer_count)"
    $script:icon.Text = "TorrServer-Flow - $state"
    $script:pauseItem.Enabled = $state -eq 'RUNNING'
    $script:resumeItem.Enabled = $state -eq 'PAUSED'
    Set-TrayBadge -State $state
}

function Set-TrayUnavailable {
    $script:stateItem.Text = 'Server: unavailable'
    $script:titleItem.Text = 'Active torrent: none'
    $script:speedItem.Text = 'Download: 0 MiB/s'
    $script:bufferItem.Text = 'Buffer: 0 s'
    $script:peersItem.Text = 'Peers: 0'
    $script:icon.Text = 'TorrServer-Flow - unavailable'
    $script:pauseItem.Enabled = $false
    $script:resumeItem.Enabled = $false
    Set-TrayBadge -State 'unavailable'
}

function Start-AsyncPoll {
    $now = [datetime]::UtcNow
    if ($null -eq $script:trayTask -and ($now - $script:lastPollAt).TotalMilliseconds -ge 4000) {
        $script:lastPollAt = $now
        $script:trayTask = $script:httpClient.GetStringAsync("$script:baseUri/flow/tray")
    }
    if ($null -eq $script:networkTask -and ($now - $script:lastNetworkPollAt).TotalSeconds -ge 30) {
        $script:lastNetworkPollAt = $now
        $script:networkTask = $script:httpClient.GetStringAsync("$script:baseUri/flow/network")
    }
}

function Complete-AsyncWork {
    if ($null -ne $script:trayTask -and $script:trayTask.IsCompleted) {
        $task = $script:trayTask
        $script:trayTask = $null
        try {
            if ($task.Status -eq [System.Threading.Tasks.TaskStatus]::RanToCompletion) {
                Apply-FlowTrayPayload -Json $task.Result
            } else {
                Set-TrayUnavailable
            }
        } catch {
            Set-TrayUnavailable
        }
    }
    if ($null -ne $script:networkTask -and $script:networkTask.IsCompleted) {
        $task = $script:networkTask
        $script:networkTask = $null
        if ($task.Status -eq [System.Threading.Tasks.TaskStatus]::RanToCompletion) {
            try {
                $net = $task.Result | ConvertFrom-Json -ErrorAction Stop
                if ($net.addresses) {
                    $script:lanAddresses = @($net.addresses | Where-Object { $_ -match '^http' })
                }
            } catch {}
        }
    }
    if ($null -ne $script:actionTask -and $script:actionTask.IsCompleted) {
        $task = $script:actionTask
        $script:actionTask = $null
        try {
            if ($task.Status -eq [System.Threading.Tasks.TaskStatus]::RanToCompletion) {
                $resp = $task.Result
                if ($resp.IsSuccessStatusCode) {
                    $script:lastPollAt = [datetime]::MinValue
                    Start-AsyncPoll
                } else {
                    [void][System.Windows.Forms.MessageBox]::Show("Control action failed (HTTP $([int]$resp.StatusCode)).", 'TorrServer-Flow')
                }
            } elseif ($task.Exception) {
                [void][System.Windows.Forms.MessageBox]::Show($task.Exception.GetBaseException().Message, 'TorrServer-Flow')
            }
        } catch {}
    }
}

function Invoke-FlowActionAsync {
    param([string]$Action)
    if ($null -ne $script:actionTask) { return }
    try {
        $payload = (@{ action = $Action } | ConvertTo-Json -Compress)
        $content = [System.Net.Http.StringContent]::new($payload, [System.Text.Encoding]::UTF8, 'application/json')
        $script:actionTask = $script:httpClient.PostAsync("$script:baseUri/flow/control", $content)
    } catch {
        [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'TorrServer-Flow')
    }
}

function Get-PrimaryLanUrl {
    $preferred = $script:lanAddresses | Where-Object { $_ -notmatch '127\.0\.0\.1|\[::1\]|localhost' } | Select-Object -First 1
    if ($preferred) { return $preferred }
    try {
        $ipv4 = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
            Where-Object {
                $_.OperationalStatus -eq [System.Net.NetworkInformation.OperationalStatus]::Up -and
                $_.NetworkInterfaceType -ne [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback
            } |
            ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
            Where-Object { $_.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork } |
            Select-Object -ExpandProperty Address -First 1
        if ($ipv4) {
            return "http://$($ipv4.IPAddressToString):${Port}"
        }
    } catch {}
    return $script:baseUri
}

# 250 ms non-blocking dispatcher checks completed background HttpClient tasks
# without ever stalling the WinForms message pump or context menu.
$script:timer = [System.Windows.Forms.Timer]::new()
$script:timer.Interval = 250
$script:timer.Add_Tick({
    Complete-AsyncWork
    Start-AsyncPoll
})

$script:openItem.Add_Click({ Start-Process -FilePath "$script:baseUri/" })
$script:icon.Add_DoubleClick({ Start-Process -FilePath "$script:baseUri/" })
$script:copyLanItem.Add_Click({
    $url = Get-PrimaryLanUrl
    try {
        [System.Windows.Forms.Clipboard]::SetText($url)
        $script:icon.ShowBalloonTip(2500, 'TorrServer-Flow', "Copied Lampa / LAN URL: $url", [System.Windows.Forms.ToolTipIcon]::Info)
    } catch {
        [void][System.Windows.Forms.MessageBox]::Show("LAN URL: $url", 'TorrServer-Flow')
    }
})
$script:updateItem.Add_Click({
    $localUpdater = @(
        (Join-Path $PSScriptRoot 'Update-Flow.ps1'),
        (Join-Path (Split-Path -Parent $PSScriptRoot) 'distribution\Update-Flow.ps1')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($localUpdater) {
        Start-Process -FilePath 'powershell.exe' -ArgumentList @(
            '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $localUpdater, '-CheckOnly'
        ) | Out-Null
    } else {
        Start-Process -FilePath 'https://github.com/gnbk21/TorrServer-Flow/releases/latest'
    }
})
$script:restartItem.Add_Click({
    try {
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList @(
            '-NoProfile', '-Command', "Restart-Service -Name 'TorrServer-Flow'"
        ) | Out-Null
    } catch {
        [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'TorrServer-Flow')
    }
})
$script:pauseItem.Add_Click({ Invoke-FlowActionAsync 'pause' })
$script:resumeItem.Add_Click({ Invoke-FlowActionAsync 'resume' })
$script:exitItem.Add_Click({
    $script:timer.Stop()
    $script:icon.Visible = $false
    $script:context.ExitThread()
})

try {
    Start-AsyncPoll
    $script:timer.Start()
    [System.Windows.Forms.Application]::Run($script:context)
} finally {
    $script:timer.Stop()
    $script:timer.Dispose()
    $script:icon.Visible = $false
    $script:icon.Dispose()
    foreach ($cached in $script:iconCache.Values) {
        $cached.Dispose()
    }
    $script:menu.Dispose()
    $script:httpClient.Dispose()
    $script:httpHandler.Dispose()
    $script:context.Dispose()
}

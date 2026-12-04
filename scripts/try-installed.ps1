# Starts the installed Pubbi for the user to try after a build, and closes it once they have not touched
# the mouse or keyboard for $Idle seconds (it only reads the idle time, it never sends input).
# Ends when Pubbi is closed, by the user or by this. Run it in the background after each install.
param([int]$Idle = 120)
$exe = Join-Path $env:LOCALAPPDATA 'Pubbi\pubbi.exe'
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UserIdle {
  [StructLayout(LayoutKind.Sequential)] struct L { public uint cb; public uint t; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  public static uint Ms() { var l = new L(); l.cb = (uint)Marshal.SizeOf(l); GetLastInputInfo(ref l); return unchecked((uint)Environment.TickCount - l.t); }
}
'@
$mine = { Get-Process pubbi -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } }
if (-not (& $mine)) {
  # shells started by Claude Code carry these; the app must not inherit them
  Get-ChildItem env: | Where-Object { $_.Name -like 'CLAUDE*' -or $_.Name -eq 'NO_COLOR' } | ForEach-Object { Remove-Item "env:$($_.Name)" }
  Start-Process $exe
}
$t0 = Get-Date
while ($true) {
  Start-Sleep 5
  if (-not (& $mine)) { 'Pubbi was closed by the user'; exit 0 }
  # count from the launch too, so an already idle user still gets the full time
  if (((Get-Date) - $t0).TotalSeconds -ge $Idle -and [UserIdle]::Ms() -ge $Idle * 1000) { break }
}
# a normal close of the window only (with /T Windows refuses: the webview children can only be forced); Pubbi saves and ends its children
& $mine | ForEach-Object { taskkill /PID $_.Id 2>&1 | Out-Null }
Start-Sleep 10
& $mine | ForEach-Object { taskkill /PID $_.Id /T /F 2>&1 | Out-Null; 'had to force it' }
"Pubbi closed after $Idle idle seconds"

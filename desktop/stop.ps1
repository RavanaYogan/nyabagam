# Stops Nyabagam's background server.
#
# Closing the app window leaves the server running, so the next open is
# instant. This is for when you want it gone: before a `git pull`, or to free
# the memory. Nothing you wrote is touched; every entry is already on disk.

param([int]$Port = 3017)

$listening = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
foreach ($connection in $listening) {
  Stop-Process -Id $connection.OwningProcess -Force -ErrorAction SilentlyContinue
}

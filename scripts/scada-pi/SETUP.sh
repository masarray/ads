#!/bin/bash
set -Eeuo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd)
log="$HOME/scada-setup.log"
exec > >(tee -a "$log") 2>&1
trap 'rc=$?; echo "Setup stopped at line $LINENO (code $rc). Log: $log"; exit "$rc"' ERR
[[ $(id -u) != 0 ]] || { echo 'Run as desktop user, not root.'; exit 1; }
[[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]] || { echo 'Open from desktop session.'; exit 1; }
[[ -f "$here/SCADA-Setup.deb" ]] || { echo 'SCADA-Setup.deb missing; extract entire ZIP.'; exit 1; }
echo 'SCADA Smart Setup — Install / Repair'
echo 'Internet may be needed once for missing OS dependencies; runtime is local.'
sudo -v
# First try using existing package lists / cache. On a failure refresh indexes once.
# --no-remove protects installed desktop packages; lock timeout allows normal OS updates to finish.
opts=(-o DPkg::Lock::Timeout=120 -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30)
if ! sudo apt-get "${opts[@]}" --no-remove -y install "$here/SCADA-Setup.deb"; then
    echo 'Refreshing configured OS repositories once, then resolving dependencies again.'
    sudo apt-get "${opts[@]}" update -o APT::Update::Error-Mode=any
    sudo apt-get "${opts[@]}" --no-remove -y install "$here/SCADA-Setup.deb"
fi
exec scada-demo-setup

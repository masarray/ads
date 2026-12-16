#!/bin/bash
# SCADA Smart Setup — self-contained offline payload.
set -Eeuo pipefail
if [[ $(id -u) != 0 ]]; then exec sudo bash "$0" "$@"; fi
umask 022
tmp=$(mktemp -d /var/tmp/scada-setup.XXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
log=/var/log/scada-deploy.log
# Bound persistent setup log to the latest run, and mirror to boot partition when available.
exec > >(tee "$log") 2>&1
echo "SCADA Smart Installer V5.25 — $(date -Is)"
line=$(awk '/^__SCADA_PAYLOAD_BELOW__$/ {print NR+1;exit}' "$0")
tail -n +"$line" "$0" > "$tmp/payload.tar.gz"
echo "@PAYLOAD_SHA256@  $tmp/payload.tar.gz" | sha256sum -c -
tar -xzf "$tmp/payload.tar.gz" -C "$tmp"
if bash "$tmp/payload/setup.sh" --no-reboot; then
    echo 'Installation verified. Kiosk configured for next boot.'
    if [[ -d /boot/firmware && -f /boot/firmware/config.txt ]]; then cp "$log" /boot/firmware/SCADA-RESULT.txt || :; fi
    sync
    if [[ ${1:-} != --no-reboot ]]; then systemctl reboot; fi
else
    rc=$?
    echo "FAILED ($rc). Existing runtime rollback attempted; see $log."
    if [[ -d /boot/firmware && -f /boot/firmware/config.txt ]]; then cp "$log" /boot/firmware/SCADA-RESULT.txt || :; fi
    exit "$rc"
fi
exit 0
__SCADA_PAYLOAD_BELOW__

#!/bin/bash
set -u
runtime="${XDG_RUNTIME_DIR:-/tmp/scada-showroom-$(id -u)}"
mkdir -p "$runtime"
exec 9>"$runtime/scada-showroom.lock"
flock -n 9 || exit 0
flag="$HOME/.config/scada-showroom/disabled"
browser="$(command -v chromium || command -v chromium-browser || true)"
[ -n "$browser" ] || exit 1
url="http://127.0.0.1:8765/kiosk/"
if [ "${XDG_SESSION_TYPE:-}" = x11 ] && command -v xset >/dev/null; then
    xset s off -dpms s noblank || true
fi
while [ ! -e "$flag" ]; do
    if curl -fsS --max-time 3 "$url" >/dev/null; then
        "$browser" --kiosk --no-first-run --no-default-browser-check --noerrdialogs --disable-session-crashed-bubble --disable-background-networking --user-data-dir="$runtime/scada-showroom-chromium" "$url" || true
    fi
    sleep 3
done

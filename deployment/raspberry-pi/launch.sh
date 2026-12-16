#!/bin/bash
# Must run in real desktop session, not from a system service as root.
set -u
[[ $(id -u) != 0 ]] || exit 1
runtime="${XDG_RUNTIME_DIR:-$HOME/.cache/scada-showroom}"
mkdir -p "$runtime" "$HOME/.config/scada-showroom"
exec 9>"$runtime/scada-showroom.lock"
flock -n 9 || exit 0
flag="$HOME/.config/scada-showroom/disabled"
status="$HOME/.config/scada-showroom/launcher-status.txt"
url=http://127.0.0.1:8765/kiosk/
browser=$(command -v chromium || command -v chromium-browser || true)
[[ -n "$browser" ]] || { echo 'Chromium missing' > "$status"; exit 1; }
[[ ${XDG_SESSION_TYPE:-} != x11 ]] || { command -v xset >/dev/null && xset s off -dpms s noblank || :; }
child=
stop(){ if [[ -n $child ]]; then kill -TERM -- "-$child" 2>/dev/null || :; for _ in 1 2 3 4 5; do kill -0 "$child" 2>/dev/null || break; sleep 1; done; kill -KILL -- "-$child" 2>/dev/null || :; wait "$child" 2>/dev/null || :; child=; fi; }
trap 'stop; exit 0' TERM INT HUP
healthy(){ curl --noproxy '*' -fsS --max-time 3 http://127.0.0.1:8765/health.json >/dev/null 2>&1; }
while [[ ! -e "$flag" ]]; do
    if ! healthy; then
        echo "$(date -Is) Waiting for local SCADA service" > "$status"
        sleep 3; continue
    fi
    echo "$(date -Is) HTTP ready; starting kiosk" > "$status"
    # Separate process group, so recovery cannot kill other Chromium sessions.
    setsid "$browser" --kiosk --no-first-run --no-default-browser-check --noerrdialogs --disable-session-crashed-bubble --disable-background-networking --password-store=basic --user-data-dir="$HOME/.config/scada-showroom/chromium" "$url" 9>&- >/dev/null 2>&1 &
    child=$!
    misses=0
    while kill -0 "$child" 2>/dev/null && [[ ! -e "$flag" ]]; do
        sleep 5
        if healthy; then misses=0; else ((misses+=1)); fi
        if ((misses>=3)); then echo "$(date -Is) HTTP lost; restarting kiosk" > "$status"; break; fi
    done
    stop
    sleep 3
done


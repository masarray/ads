#!/bin/bash
set -euo pipefail
die(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -ne 0 ] || die "Run as the desktop user: bash install.sh (without sudo)."
here="$(cd -- "$(dirname -- "$0")" && pwd)"
[ -f "$here/www/kiosk/index.html" ] && [ -f "$here/www/showroom/index.html" ] && [ -f "$here/www/app/index.html" ] || die "Incomplete package; use the built GitHub Actions ZIP."
[ -f /etc/os-release ] || die "Linux required."
command -v raspi-config >/dev/null || die "Raspberry Pi OS required."
if ! command -v labwc >/dev/null && ! command -v lightdm >/dev/null && [ ! -x /usr/sbin/lightdm ]; then
    die "Raspberry Pi OS Desktop is required (the Lite image has no graphical session)."
fi
printf 'Installing for desktop user %s. Local server port 8765; no remote access enabled.\n' "$USER"
sudo -v
packages=()
command -v python3 >/dev/null || packages+=(python3)
command -v curl >/dev/null || packages+=(curl)
command -v flock >/dev/null || packages+=(util-linux)
if ! command -v chromium >/dev/null && ! command -v chromium-browser >/dev/null; then packages+=(chromium); fi
if (("${#packages[@]}")); then
    sudo apt-get update
    sudo apt-get install -y "${packages[@]}"
fi
root=/opt/scada-showroom
slides=/var/lib/scada-showroom/slides
sudo install -d -m 755 "$root" /var/lib/scada-showroom
sudo install -d -m 755 -o "$USER" -g "$(id -gn)" "$slides"
if [ ! -f "$slides/playlist.json" ]; then
    printf '%s\n' '{"idleSeconds":120,"slideSeconds":12,"slides":[]}' > "$slides/playlist.json"
fi
stage="$root/www.new.$$"
sudo install -d -m 755 "$stage"
sudo cp -a "$here/www/." "$stage/"
sudo chown -R root:root "$stage"
sudo chmod -R a+rX "$stage"
sudo rm -rf "$stage/kiosk/slides"
sudo ln -s "$slides" "$stage/kiosk/slides"
sudo install -m 644 "$here/serve.py" "$root/serve.py"
sudo install -m 755 "$here/launch.sh" "$root/launch.sh"
sudo install -m 755 "$here/import-slides.py" "$root/import-slides.py"
sudo install -m 644 "$here/scada-showroom.service" /etc/systemd/system/scada-showroom.service
sudo systemctl daemon-reload
sudo systemctl stop scada-showroom.service || true
sudo rm -rf "$root/www.previous"
if [ -d "$root/www" ]; then sudo mv "$root/www" "$root/www.previous"; fi
sudo mv "$stage" "$root/www"
sudo systemctl enable --now scada-showroom.service
for i in $(seq 1 12); do
    if curl -fsS --max-time 2 http://127.0.0.1:8765/kiosk/ >/dev/null; then break; fi
    sleep 1
done
curl -fsS --max-time 3 http://127.0.0.1:8765/kiosk/ >/dev/null || die "Local service not responding. Check systemctl status scada-showroom.service."
mkdir -p "$HOME/.config/labwc" "$HOME/.config/autostart" "$HOME/.config/scada-showroom"
auto="$HOME/.config/labwc/autostart"
touch "$auto"
if ! grep -Fq '/opt/scada-showroom/launch.sh' "$auto"; then
    printf '\n# SCADA Showroom\n/opt/scada-showroom/launch.sh &\n' >> "$auto"
fi
cat > "$HOME/.config/autostart/scada-showroom.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=SCADA Showroom
Exec=/opt/scada-showroom/launch.sh
Terminal=false
DESKTOP
rm -f "$HOME/.config/scada-showroom/disabled"
sudo raspi-config nonint do_boot_behaviour B4
sudo raspi-config nonint do_blanking 1
printf '\nInstalled. Reboot with: sudo reboot\nLocal page: http://127.0.0.1:8765/kiosk/\nSlide data: %s\n' "$slides"

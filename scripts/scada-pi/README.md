# Raspberry Pi SCADA Smart Setup

The installer is intended for a dedicated Raspberry Pi OS Desktop demo, not a production control system. Raspberry Pi OS Desktop need not include Chromium. Install the local Debian package with APT, not bare dpkg, so the package's declared dependencies are resolved.

The private bundle uses this SETUP.sh unchanged. Place it alongside SCADA-Setup.deb, launch as the desktop user, and allow APT to install missing packages from the configured OS repositories. The package declares:

    Depends: bash, python3, curl, util-linux, chromium | chromium-browser, raspi-config, lightdm, systemd

The package supplies scada-demo-setup, which performs user-specific deployment and activation after the APT transaction. The wrapper never invokes APT from a maintainer script, never forces package removals, and does not perform an OS upgrade. A missing dependency with no repository access requires network access or a separately qualified offline dependency bundle.

References:
- https://www.raspberrypi.com/documentation/computers/os.html
- https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/
- https://www.debian.org/doc/manuals/debian-handbook/sect.apt-get.en.html

Acceptance: cached dependency install, stale package indexes, missing packages with unreachable repositories, HTTP readiness, actual non-root Chromium launch, and physical cold boot. The first three control paths were tested with mocked APT; this does not establish real ARM64 installation or cold boot.

This directory tracks the generic setup entrypoint only. Private presentation files and private deployment payloads must not be committed here.

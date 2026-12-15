SCADA SHOWROOM — Raspberry Pi OS Desktop
========================================
1. On Windows, extract this complete ZIP to a new folder SCADA-SHOWROOM
   at the root of the Raspberry Pi bootfs partition (for example D:\SCADA-SHOWROOM).
   Do not overwrite existing OS files, user-data, meta-data or network-config.
2. Eject the card, insert in the Pi, connect HDMI and keyboard, boot and
   finish the OS first-boot wizard if needed. Use a Desktop edition and an
   existing non-root desktop user with sudo access.
3. Open Terminal:
      bash /boot/firmware/SCADA-SHOWROOM/install.sh
   Older OS mount path: /boot/SCADA-SHOWROOM/install.sh
4. After successful installation:
      sudo reboot
   Future boots open the local Java transmission HMI in fullscreen.
   No Internet at runtime. If dependencies are absent, installation needs
   an Internet connection once. Do not use a live substation network.
5. Presentation: default idle 120 s, slides 12 s; click/touch/key to return.
   Without imported content, the built-in title slide is shown.
   To import your local PDF or PowerPoint (static slides, no PPT animation):
      sudo apt install poppler-utils libreoffice-impress
      python3 /opt/scada-showroom/import-slides.py /path/to/presentation.pdf
   Configure durations in /var/lib/scada-showroom/slides/playlist.json.
   Old decks remain until manually removed. Never remove the active deck.
6. Maintenance: Ctrl+Alt+F2 to console, log in as the desktop user:
      mkdir -p ~/.config/scada-showroom
      touch ~/.config/scada-showroom/disabled
   Return to graphical session and close Chromium (Alt+F4); it won't restart.
   Resume: rm ~/.config/scada-showroom/disabled ; sudo reboot
   Local service status: systemctl status scada-showroom.service
   Local page: http://127.0.0.1:8765/kiosk/
7. Reinstalling a newer package keeps the slide folder and replaces the
   local static app. The previous www folder is saved once for maintenance.
   The simulator is a fictional training model, not a real grid connection.
   Physical Pi boot, monitor, and 24/7 qualification are required.

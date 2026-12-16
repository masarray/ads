#!/bin/bash
set -Eeuo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd)
if [[ $(id -u) != 0 ]]; then exec sudo bash "$0" "$@"; fi
exec python3 "$here/deploy.py" "$@"

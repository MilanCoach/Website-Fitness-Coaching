#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
if ! command -v node >/dev/null; then print 'Install Node.js 22 or later, then run this installer again.'; exit 1; fi
node scripts/setup-mac-sync.mjs

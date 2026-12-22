#!/bin/sh
# Menyatukan berkas: shared/inti.js disalin ke inti.js (halaman), dan server/Code.gs = adaptor + inti.
set -e
cd "$(dirname "$0")"
cp shared/inti.js inti.js
{ cat server/adaptor-gas.js; echo; echo '/* =================== INTI ATURAN (sama dengan inti.js) =================== */'; cat shared/inti.js; } > server/Code.gs
echo "Selesai: inti.js dan server/Code.gs diperbarui."

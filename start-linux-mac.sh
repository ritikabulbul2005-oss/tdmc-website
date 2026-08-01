#!/usr/bin/env bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js not found - install v22+ from nodejs.org"; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund
export ADMIN_KEY="${ADMIN_KEY:-tdmc-local-2026}"
echo "Website:     http://localhost:3000"
echo "Admin panel: http://localhost:3000/admin.html  (key: $ADMIN_KEY)"
node server.js

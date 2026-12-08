#!/usr/bin/env bash
# Construit l'application puis crée module-ontm-erp.zip (sans node_modules, sans .env, sans pièces jointes)
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
rm -f module-ontm-erp.zip
zip -rq module-ontm-erp.zip \
  package.json package-lock.json README.md docs scripts \
  server/package.json server/package-lock.json server/tsconfig.json server/.env.example server/src server/dist server/assets server/uploads/.gitkeep \
  client/package.json client/package-lock.json client/tsconfig.json client/vite.config.ts client/index.html client/public client/src client/dist \
  -x "*/node_modules/*" "*.DS_Store"
echo "✔ module-ontm-erp.zip créé ($(du -h module-ontm-erp.zip | cut -f1))"

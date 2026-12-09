#!/bin/bash
# Chuẩn bị môi trường cho phiên Claude Code trên cloud (chạy tự động khi phiên bắt đầu).
# Trên máy local thì bỏ qua.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
set -e
cd "$CLAUDE_PROJECT_DIR"
[ -d node_modules ] || npm ci --no-audit --no-fund
[ -f .dev.vars ] || { cp .dev.vars.example .dev.vars; echo "SESSION_SECRET=cloud-$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')" >> .dev.vars; }
npx wrangler types >/dev/null 2>&1 || true
npx react-router typegen >/dev/null
npx wrangler d1 migrations apply baocuongutm_cms --local >/dev/null 2>&1 || true
git config core.hooksPath .githooks
echo "Môi trường cloud đã sẵn sàng: npm run typecheck / npm run build / npm run dev"

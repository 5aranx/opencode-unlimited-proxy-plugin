#!/usr/bin/env bash
set -euo pipefail

VERSION="${OPENCODE2API_VERSION:-v1.5.2}"
BIN_DIR="${HOME}/.local/bin"
BIN_PATH="${BIN_DIR}/opencode2api"
PLUGIN_DIR="${HOME}/.config/opencode/plugins"
PLUGIN_DEST="${PLUGIN_DIR}/opencode-unlimited-proxy.js"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

info() { printf '\033[34m[info]\033[0m %s\n' "$1"; }
ok()   { printf '\033[32m[ok]\033[0m %s\n' "$1"; }
err()  { printf '\033[31m[err]\033[0m %s\n' "$1" >&2; }

for cmd in git go; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    err "Required command '$cmd' not found in PATH."
    exit 1
  fi
done

mkdir -p "$BIN_DIR" "$PLUGIN_DIR"

if [ -x "$BIN_PATH" ]; then
  ok "opencode2api binary already present at $BIN_PATH"
else
  info "Building opencode2api ($VERSION)..."
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  git clone --depth 1 --branch "$VERSION" https://github.com/jasonxu114514/opencode2api "$TMP_DIR"
  (cd "$TMP_DIR" && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o "$BIN_PATH" ./cmd/opencode2api)
  ok "Built $BIN_PATH"
fi

cp "$SCRIPT_DIR/index.js" "$PLUGIN_DEST"
ok "Installed plugin to $PLUGIN_DEST"

if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
  SERVICE_DIR="${HOME}/.config/systemd/user"
  SERVICE_FILE="${SERVICE_DIR}/opencode-unlimited-proxy.service"
  if [ ! -f "$SERVICE_FILE" ]; then
    mkdir -p "$SERVICE_DIR"
    cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=OpenCode Unlimited Proxy (opencode2api)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${BIN_PATH} -config ${HOME}/.config/opencode-unlimited-proxy/config.json
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF
    ok "Created systemd user service at $SERVICE_FILE (plugin will also auto-create config.json on first run)"
  fi
fi

ok "Done! Run 'opencode run -m opencode/deepseek-v4.1-flash-free \"Hello\"' to test."

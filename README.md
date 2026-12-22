# opencode-unlimited-proxy-plugin

<p align="center">
  <strong>Zero-config OpenCode plugin for rotating free-tier egress on <code>opencode/*</code> models.</strong>
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-blue.svg"></a>
  <img alt="Node.js >= 18" src="https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg">
  <img alt="Dependencies: 0" src="https://img.shields.io/badge/dependencies-0-success.svg">
  <a href="https://github.com/jasonxu114514/opencode2api"><img alt="Engine: opencode2api v1.5.2" src="https://img.shields.io/badge/engine-opencode2api%20v1.5.2-orange.svg"></a>
</p>

---

## Overview

`opencode-unlimited-proxy-plugin` is a lightweight, zero-dependency OpenCode plugin that automatically manages a local [`opencode2api`](https://github.com/jasonxu114514/opencode2api) gateway (with a built-in Cloudflare WARP IPv6 rotating pool, as packaged in [`ebouther/opencode-unlimited-proxy`](https://github.com/ebouther/opencode-unlimited-proxy)) and routes **only `opencode/*` free-tier models** through it.

All other providers, MCP servers, and your global default `model` configuration remain completely untouched.

### How It Works

```text
OpenCode CLI
  ├── opencode/* models ──► http://127.0.0.1:18080/v1 (opencode2api) ──► WARP IPv6 Pool ──► opencode.ai
  └── other providers   ──► direct (untouched)
```

On OpenCode startup, the plugin:
1. Ensures `~/.config/opencode-unlimited-proxy/config.json` exists (generating fresh random credentials with `0600` permissions on first run).
2. Checks `http://127.0.0.1:18080/healthz` and automatically spawns `opencode2api` in the background if it is not already running.
3. Fetches the live free-tier catalogue from `/v1/models`.
4. Injects only `config.provider.opencode` via OpenCode's `config` hook.

---

## Features

- **Strictly Scoped:** Overrides only `provider.opencode`; never hijacks your default model or third-party providers.
- **Zero Hardcoded Secrets:** Generates a unique `server_keys` token and WebUI password per machine on first run.
- **Auto-Start & Live Discovery:** Starts `opencode2api` automatically if needed and syncs the current free model list from `/v1/models`.
- **Conflict-Safe Ports:** Defaults to `127.0.0.1:18080` (API) and `127.0.0.1:18081` (WebUI) to avoid colliding with common local tools on port `8080`.
- **Zero npm Dependencies:** Pure Node.js/Bun ESM.

---

## Prerequisites

- **OS:** Linux (recommended for the built-in WARP IPv6 pool; requires outbound UDP `2408` and TCP `443`)
- **Build Tools:** `git` and `go` (`1.24+` recommended)
- **Runtime:** OpenCode CLI & Node.js `>= 18` (or Bun)

> **Note:** Using the built-in Cloudflare WARP pool is subject to [Cloudflare's Application Terms](https://www.cloudflare.com/application/terms/).

---

## Quick Start

```bash
git clone https://github.com/5aranx/opencode-unlimited-proxy-plugin
cd opencode-unlimited-proxy-plugin
chmod +x install.sh
./install.sh
```

The installer will:
1. Build `opencode2api` (`v1.5.2`) into `~/.local/bin/opencode2api` (skipped if already present).
2. Install the plugin to `~/.config/opencode/plugins/opencode-unlimited-proxy.js`.
3. Create a `systemd --user` service (`opencode-unlimited-proxy.service`) if `systemd --user` is active.

Verify it works:

```bash
opencode run -m opencode/deepseek-v4.1-flash-free "Reply with only: 42"
```

---

## Manual Installation

1. **Build `opencode2api`:**
   ```bash
   mkdir -p ~/.local/bin
   git clone --depth 1 --branch v1.5.2 https://github.com/jasonxu114514/opencode2api /tmp/opencode2api
   cd /tmp/opencode2api
   CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=v1.5.2" -o ~/.local/bin/opencode2api ./cmd/opencode2api
   rm -rf /tmp/opencode2api
   ```

2. **Install the plugin:**
   Copy [`index.js`](index.js) to `~/.config/opencode/plugins/opencode-unlimited-proxy.js`, or add this repository path/package to `"plugins"` in `~/.config/opencode/opencode.json`.

---

## Configuration

The plugin works out of the box with zero configuration. Optional environment variables:

| Variable | Default | Description |
|---|---|---|
| `OPENCODE_UNLIMITED_PROXY_PORT` | `18080` | Local OpenAI-compatible API port |
| `OPENCODE_UNLIMITED_PROXY_WEBUI_PORT` | `18081` | Local WebUI dashboard port |
| `OPENCODE_UNLIMITED_PROXY_BIN` | `~/.local/bin/opencode2api` | Path to the `opencode2api` binary |
| `OPENCODE_UNLIMITED_PROXY_CONFIG` | `~/.config/opencode-unlimited-proxy/config.json` | Path to the proxy config file |
| `OPENCODE_UNLIMITED_PROXY_AUTOSTART` | `true` | Set to `false` to disable auto-spawning `opencode2api` |

---

## Service Management & Monitoring

If you use the `systemd --user` service created by `install.sh`:

```bash
# Enable and start in the background
systemctl --user daemon-reload
systemctl --user enable --now opencode-unlimited-proxy.service

# Check status and live logs
systemctl --user status opencode-unlimited-proxy.service
journalctl --user -u opencode-unlimited-proxy.service -f
```

- **Health Check:** `curl -s http://127.0.0.1:18080/healthz`
- **Web Dashboard:** `http://127.0.0.1:18081` (username `admin`; password is stored in `~/.config/opencode-unlimited-proxy/config.json`)

---

## Security & Privacy

- Both the API (`18080`) and WebUI (`18081`) bind strictly to `127.0.0.1` (loopback only).
- `~/.config/opencode-unlimited-proxy/config.json` is created with `0600` file permissions and freshly generated random credentials.

---

## Troubleshooting

| Symptom | Cause / Resolution |
|---|---|
| `opencode2api binary not found` | Ensure `~/.local/bin/opencode2api` exists or set `OPENCODE_UNLIMITED_PROXY_BIN`. |
| First request returns `429` | A newly registered WARP exit may already be at its daily quota; `opencode2api` automatically retires and rotates to a fresh exit within a few seconds. |
| `warp` stays `starting` or `degraded` | Check `journalctl --user -u opencode-unlimited-proxy.service` and ensure outbound UDP `2408` is not blocked by a firewall. |
| Port `18080` already in use | Set `OPENCODE_UNLIMITED_PROXY_PORT` (and update `listen` in `config.json` if already generated). |

---

## Credits

- [`ebouther/opencode-unlimited-proxy`](https://github.com/ebouther/opencode-unlimited-proxy) — Free-tier gateway stack & research
- [`jasonxu114514/opencode2api`](https://github.com/jasonxu114514/opencode2api) — Go gateway & WARP rotation engine

## License

[MIT](LICENSE)

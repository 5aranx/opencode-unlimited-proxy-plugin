# opencode-unlimited-proxy-plugin

An OpenCode plugin that automatically configures and starts a local [`opencode2api`](https://github.com/jasonxu114514/opencode2api) (WARP IPv6 rotating proxy) instance and routes **only `opencode/*` free-tier models** through it—leaving all other providers, MCP servers, and default model settings untouched.

## Features

- **Zero-config first run**: Automatically generates `~/.config/opencode-unlimited-proxy/config.json` (`0600`) with fresh random `server_keys` and `webui.password`—no hardcoded credentials.
- **Auto-start**: Checks `http://127.0.0.1:18080/healthz` on OpenCode startup and launches `opencode2api` in the background if not already running.
- **Scoped strictly to `opencode` models**: Updates only `config.provider.opencode` with the live `/v1/models` list from the proxy.
- **Zero npm dependencies**: Pure Node/Bun ESM.

## Requirements

- Linux (recommended for built-in WARP IPv6 pool; outbound UDP `2408` and TCP `443`)
- `git` and `go` (1.24+) to build `opencode2api`
- OpenCode CLI

## Quick Install

```bash
git clone https://github.com/5aranx/opencode-unlimited-proxy-plugin
cd opencode-unlimited-proxy-plugin
chmod +x install.sh
./install.sh
```

This will:
1. Build `opencode2api` (`v1.5.2`) into `~/.local/bin/opencode2api` (if not already present).
2. Install the plugin to `~/.config/opencode/plugins/opencode-unlimited-proxy.js`.
3. Optionally create a `systemd --user` unit (`opencode-unlimited-proxy.service`).

## Manual Install (or via `opencode.json`)

1. Install `opencode2api` to `~/.local/bin/opencode2api`:
   ```bash
   git clone --depth 1 --branch v1.5.2 https://github.com/jasonxu114514/opencode2api /tmp/opencode2api
   cd /tmp/opencode2api && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=v1.5.2" -o ~/.local/bin/opencode2api ./cmd/opencode2api
   rm -rf /tmp/opencode2api
   ```
2. Copy `index.js` to `~/.config/opencode/plugins/opencode-unlimited-proxy.js` (or reference this package path in `"plugins"` in `~/.config/opencode/opencode.json`).

## Environment Variables (Optional)

| Variable | Default | Description |
|---|---|---|
| `OPENCODE_UNLIMITED_PROXY_PORT` | `18080` | Local API listen port |
| `OPENCODE_UNLIMITED_PROXY_WEBUI_PORT` | `18081` | Local WebUI listen port |
| `OPENCODE_UNLIMITED_PROXY_BIN` | `~/.local/bin/opencode2api` | Path to `opencode2api` binary |
| `OPENCODE_UNLIMITED_PROXY_CONFIG` | `~/.config/opencode-unlimited-proxy/config.json` | Path to `config.json` |
| `OPENCODE_UNLIMITED_PROXY_AUTOSTART` | `true` | Set to `false` to disable spawning `opencode2api` |

## Usage

Run any `opencode/*` model as usual:

```bash
opencode run -m opencode/deepseek-v4.1-flash-free "Reply with only: 42"
```

## License

MIT

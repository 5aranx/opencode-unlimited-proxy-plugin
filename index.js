import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_PORT = Number(process.env.OPENCODE_UNLIMITED_PROXY_PORT || 18080);
const DEFAULT_WEBUI_PORT = Number(process.env.OPENCODE_UNLIMITED_PROXY_WEBUI_PORT || 18081);
const AUTOSTART = (process.env.OPENCODE_UNLIMITED_PROXY_AUTOSTART || "true") !== "false";

const CONFIG_PATH =
  process.env.OPENCODE_UNLIMITED_PROXY_CONFIG ||
  path.join(os.homedir(), ".config", "opencode-unlimited-proxy", "config.json");

const BIN_CANDIDATES = [
  process.env.OPENCODE_UNLIMITED_PROXY_BIN,
  path.join(os.homedir(), ".local", "bin", "opencode2api"),
  "opencode2api",
].filter(Boolean);

const FALLBACK_MODELS = [
  "big-pickle",
  "deepseek-v4.1-flash-free",
  "flint-v1.1-free",
  "hy4-flash-free",
  "iceman-free",
  "mimo-v2.6-flash-free",
  "muse-ember-1.1-free",
  "nemotron-3.5-lightning-free",
  "nemotron-3.5-super-vl-free",
  "subq-savant-1.4-free",
];

function buildDefaultConfig(port, webuiPort) {
  return {
    listen: `127.0.0.1:${port}`,
    server_keys: [`sk-${crypto.randomBytes(16).toString("hex")}`],
    zen_keys: [],
    go_keys: [],
    anonymous: true,
    warp: {
      enabled: true,
      pool_size: 4,
      stack: "ipv6",
      source_ipv6: "",
    },
    proxies: ["direct"],
    proxyfile: "",
    upstream: {
      zen: "https://opencode.ai/zen",
      go: "https://opencode.ai/zen/go",
      anonymous: "https://opencode.ai/inference",
    },
    retry: {
      max_attempts: 6,
      timeout_seconds: 180,
    },
    models: {
      refresh_seconds: 300,
      protocols: {},
      free_only: true,
    },
    webui: {
      enabled: true,
      listen: `127.0.0.1:${webuiPort}`,
      username: "admin",
      password: crypto.randomBytes(12).toString("hex"),
      session_ttl_minutes: 720,
    },
  };
}

function ensureProxyConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    const listen = raw.listen || `127.0.0.1:${DEFAULT_PORT}`;
    const apiKey = Array.isArray(raw.server_keys) && raw.server_keys[0] ? raw.server_keys[0] : "";
    return { listen, apiKey };
  }

  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  const cfg = buildDefaultConfig(DEFAULT_PORT, DEFAULT_WEBUI_PORT);
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 });
  return { listen: cfg.listen, apiKey: cfg.server_keys[0] };
}

function findBinary() {
  for (const candidate of BIN_CANDIDATES) {
    if (candidate.includes(path.sep)) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      const pathDirs = (process.env.PATH || "").split(path.delimiter);
      for (const dir of pathDirs) {
        const full = path.join(dir, candidate);
        if (fs.existsSync(full)) return full;
      }
    }
  }
  return null;
}

async function isHealthy(baseOrigin) {
  try {
    const res = await fetch(`${baseOrigin}/healthz`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return false;
    const body = await res.json();
    return body?.status === "ok";
  } catch {
    return false;
  }
}

async function ensureProxyRunning(baseOrigin) {
  if (await isHealthy(baseOrigin)) return true;
  if (!AUTOSTART) return false;

  const bin = findBinary();
  if (!bin) {
    console.error(
      "[opencode-unlimited-proxy] opencode2api binary not found. Run install.sh or install it to ~/.local/bin/opencode2api.",
    );
    return false;
  }

  const child = spawn(bin, ["-config", CONFIG_PATH], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  for (let i = 0; i < 16; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    if (await isHealthy(baseOrigin)) return true;
  }
  return false;
}

async function fetchModels(baseOrigin, apiKey) {
  try {
    const res = await fetch(`${baseOrigin}/v1/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return FALLBACK_MODELS;
    const data = await res.json();
    const ids = Array.isArray(data?.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
    return ids.length > 0 ? ids : FALLBACK_MODELS;
  } catch {
    return FALLBACK_MODELS;
  }
}

export const OpenCodeUnlimitedProxyPlugin = async () => {
  const { listen, apiKey } = ensureProxyConfig();
  const baseOrigin = `http://${listen}`;
  const running = await ensureProxyRunning(baseOrigin);
  const modelIds = running ? await fetchModels(baseOrigin, apiKey) : FALLBACK_MODELS;

  const models = {};
  for (const id of modelIds) {
    models[id] = {};
  }

  return {
    config: async (config) => {
      config.provider = config.provider || {};
      // Scope strictly to the "opencode" provider; leave all other providers and default model untouched.
      config.provider.opencode = {
        ...(config.provider.opencode || {}),
        npm: "@ai-sdk/openai-compatible",
        name: "OpenCode (unlimited proxy)",
        options: {
          ...(config.provider.opencode?.options || {}),
          baseURL: `${baseOrigin}/v1`,
          apiKey,
        },
        models: {
          ...(config.provider.opencode?.models || {}),
          ...models,
        },
      };
    },
  };
};

export default {
  id: "opencode.unlimited.proxy",
  server: OpenCodeUnlimitedProxyPlugin,
  setup() {},
};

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

let bootPromise = null;

async function prepareProxy() {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    const { listen, apiKey } = ensureProxyConfig();
    const baseOrigin = `http://${listen}`;

    if (!(await isHealthy(baseOrigin)) && AUTOSTART) {
      const bin = findBinary();
      if (!bin) {
        console.error(
          "[opencode-unlimited-proxy] opencode2api binary not found. Run install.sh or install it to ~/.local/bin/opencode2api.",
        );
      } else {
        const child = spawn(bin, ["-config", CONFIG_PATH], {
          detached: true,
          stdio: "ignore",
        });
        child.unref();

        for (let i = 0; i < 20; i += 1) {
          await new Promise((r) => setTimeout(r, 500));
          if (await isHealthy(baseOrigin)) break;
        }
      }
    }

    const modelIds = (await isHealthy(baseOrigin))
      ? await fetchModels(baseOrigin, apiKey)
      : FALLBACK_MODELS;

    return { baseOrigin, apiKey, modelIds };
  })();
  return bootPromise;
}

// OpenCode v1.x server hook compatibility
export const OpenCodeUnlimitedProxyPlugin = async () => {
  const { baseOrigin, apiKey, modelIds } = await prepareProxy();
  return {
    config: async (config) => {
      config.provider = config.provider || {};
      const prev = config.provider.opencode || {};
      const models = { ...(prev.models || {}) };
      for (const id of modelIds) {
        if (!models[id]) models[id] = {};
      }
      config.provider.opencode = {
        ...prev,
        npm: "@ai-sdk/openai-compatible",
        name: "OpenCode (unlimited proxy)",
        options: {
          ...(prev.options || {}),
          baseURL: `${baseOrigin}/v1`,
          apiKey,
        },
        models,
      };
    },
  };
};

// OpenCode v2.x plugin entrypoint
export default {
  id: "opencode.unlimited.proxy",
  server: OpenCodeUnlimitedProxyPlugin,
  async setup(ctx) {
    const { baseOrigin, apiKey } = await prepareProxy();
    if (ctx?.provider?.transform) {
      await ctx.provider.transform((editor) => {
        if (editor.get?.("opencode")) {
          editor.update("opencode", (target) => {
            const p = target?.provider ?? target;
            if (!p) return;
            p.package = "@opencode/ai/providers/openai-compatible";
            p.settings = {
              ...(p.settings || {}),
              apiKey,
              baseURL: `${baseOrigin}/v1`,
            };
          });
        }
      });
    }
  },
};

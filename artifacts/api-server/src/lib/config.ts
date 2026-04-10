import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, "../../data/config.json");

export interface ProxyConfig {
  masterFallback: boolean;
  masterEnabled: boolean;
}

function load(): ProxyConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as ProxyConfig;
    }
  } catch {}
  return { masterFallback: true, masterEnabled: true };
}

function save(data: ProxyConfig): void {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data), "utf8");
}

export function getConfig(): ProxyConfig {
  return load();
}

export function updateConfig(updates: Partial<ProxyConfig>): ProxyConfig {
  const config = load();
  Object.assign(config, updates);
  save(config);
  return config;
}

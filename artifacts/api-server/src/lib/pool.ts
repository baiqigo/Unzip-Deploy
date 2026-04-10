import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, "../../data/pool.json");

export interface PoolNode {
  id: string;
  url: string;
  label: string;
  addedAt: string;
}

interface PoolData {
  nodes: PoolNode[];
}

function load(): PoolData {
  try {
    if (fs.existsSync(DATA_PATH)) {
      return JSON.parse(fs.readFileSync(DATA_PATH, "utf8")) as PoolData;
    }
  } catch {
  }
  return { nodes: [] };
}

function save(data: PoolData): void {
  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2), "utf8");
}

export function getNodes(): PoolNode[] {
  return load().nodes;
}

export function addNode(url: string, label: string): PoolNode {
  const data = load();
  const normalized = url.replace(/\/+$/, "");
  const existing = data.nodes.find((n) => n.url === normalized);
  if (existing) return existing;
  const node: PoolNode = {
    id: Math.random().toString(36).slice(2, 10),
    url: normalized,
    label: label || normalized,
    addedAt: new Date().toISOString(),
  };
  data.nodes.push(node);
  save(data);
  return node;
}

export function removeNode(id: string): boolean {
  const data = load();
  const before = data.nodes.length;
  data.nodes = data.nodes.filter((n) => n.id !== id);
  save(data);
  return data.nodes.length < before;
}

let _counter = 0;

export function pickNode(): PoolNode | null {
  const nodes = getNodes();
  if (nodes.length === 0) return null;
  const total = nodes.length + 1;
  const pick = _counter % total;
  _counter = (_counter + 1) % (total * 1000);
  if (pick === 0) return null;
  return nodes[pick - 1];
}

let _remoteCounter = 0;

export function pickRemoteNode(): PoolNode | null {
  const nodes = getNodes();
  if (nodes.length === 0) return null;
  const node = nodes[_remoteCounter % nodes.length];
  _remoteCounter = (_remoteCounter + 1) % (nodes.length * 1000);
  return node;
}

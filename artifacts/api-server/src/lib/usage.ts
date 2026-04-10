import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USAGE_PATH = path.resolve(__dirname, "../../data/usage.json");

export const BUDGET_USD = 30;

export const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  "gpt-5.2":            { input: 15.00, output: 60.00 },
  "gpt-5-mini":         { input:  0.15, output:  0.60 },
  "gpt-5-nano":         { input:  0.10, output:  0.40 },
  "o4-mini":            { input:  1.50, output:  6.00 },
  "o3":                 { input: 10.00, output: 40.00 },
  "claude-opus-4-6":    { input: 15.00, output: 75.00 },
  "claude-opus-4.6-fast": { input: 15.00, output: 75.00 },
  "claude-sonnet-4-6":  { input:  3.00, output: 15.00 },
  "claude-haiku-4-5":   { input:  0.80, output:  4.00 },
  "gemini-3.1-pro-preview": { input: 1.25, output: 10.00 },
};

export interface UsageData {
  totalInputTokens: number;
  totalOutputTokens: number;
  byModel: Record<string, { inputTokens: number; outputTokens: number }>;
  requestCount: number;
  estimatedCost: number;
}

function load(): UsageData {
  try {
    if (fs.existsSync(USAGE_PATH)) {
      return JSON.parse(fs.readFileSync(USAGE_PATH, "utf8")) as UsageData;
    }
  } catch {}
  return { totalInputTokens: 0, totalOutputTokens: 0, byModel: {}, requestCount: 0, estimatedCost: 0 };
}

function save(data: UsageData): void {
  fs.mkdirSync(path.dirname(USAGE_PATH), { recursive: true });
  fs.writeFileSync(USAGE_PATH, JSON.stringify(data), "utf8");
}

export function recordUsage(model: string, inputTokens: number, outputTokens: number): void {
  if (!inputTokens && !outputTokens) return;
  const data = load();
  data.totalInputTokens += inputTokens;
  data.totalOutputTokens += outputTokens;
  data.requestCount += 1;
  if (!data.byModel[model]) data.byModel[model] = { inputTokens: 0, outputTokens: 0 };
  data.byModel[model].inputTokens += inputTokens;
  data.byModel[model].outputTokens += outputTokens;
  const prices = MODEL_PRICES[model];
  if (prices) {
    data.estimatedCost += (inputTokens / 1_000_000) * prices.input + (outputTokens / 1_000_000) * prices.output;
  }
  save(data);
}

export function getUsage(): UsageData & { remaining: number; budget: number } {
  const data = load();
  return { ...data, remaining: Math.max(0, BUDGET_USD - data.estimatedCost), budget: BUDGET_USD };
}

export function resetUsage(): void {
  save({ totalInputTokens: 0, totalOutputTokens: 0, byModel: {}, requestCount: 0, estimatedCost: 0 });
}

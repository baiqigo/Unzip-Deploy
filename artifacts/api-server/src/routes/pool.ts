import { Router } from "express";
import { getNodes, addNode, removeNode } from "../lib/pool.js";
import { getConfig, updateConfig } from "../lib/config.js";
import { getUsage, resetUsage } from "../lib/usage.js";

const router = Router();

function authCheck(req: import("express").Request, res: import("express").Response, next: () => void) {
  const proxyKey = process.env.PROXY_API_KEY;
  const authHeader = req.headers["authorization"] ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!proxyKey || token !== proxyKey) {
    res.status(401).json({ error: { message: "Unauthorized", type: "auth_error" } });
    return;
  }
  next();
}

router.get("/pool", authCheck, (_req, res) => {
  res.json({ nodes: getNodes() });
});

router.post("/pool", authCheck, async (req, res) => {
  const { url, label } = req.body as { url?: string; label?: string };
  if (!url) {
    res.status(400).json({ error: { message: "url is required" } });
    return;
  }
  const normalized = url.replace(/\/+$/, "");
  const proxyKey = process.env.PROXY_API_KEY ?? "";
  try {
    const r = await fetch(`${normalized}/v1/models`, {
      headers: { Authorization: `Bearer ${proxyKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      res.status(400).json({ error: { message: `节点验证失败 (HTTP ${r.status})，请确认 URL 正确且密钥相同` } });
      return;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "连接失败";
    res.status(400).json({ error: { message: `无法连接到节点：${msg}` } });
    return;
  }
  const node = addNode(normalized, label ?? "");
  res.json({ node });
});

router.delete("/pool/:id", authCheck, (req, res) => {
  const ok = removeNode(req.params["id"] as string);
  res.json({ ok });
});

router.get("/pool/ping", authCheck, (_req, res) => {
  res.json({ ok: true });
});

router.get("/config", authCheck, (_req, res) => {
  res.json(getConfig());
});

router.post("/config", authCheck, (req, res) => {
  const updates = req.body as { masterFallback?: boolean; masterEnabled?: boolean };
  const config = updateConfig(updates);
  res.json(config);
});

router.get("/usage", authCheck, (_req, res) => {
  res.json(getUsage());
});

router.post("/usage/reset", authCheck, (_req, res) => {
  resetUsage();
  res.json({ ok: true });
});

export default router;

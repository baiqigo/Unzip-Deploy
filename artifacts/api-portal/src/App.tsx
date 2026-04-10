import { useState, useEffect, useCallback, useRef } from "react";

const MODELS = [
  { id: "gpt-5.2",          provider: "openai",    label: "GPT-5.2",           best: "coding" },
  { id: "gpt-5-mini",       provider: "openai",    label: "GPT-5 Mini",        best: "fast" },
  { id: "gpt-5-nano",       provider: "openai",    label: "GPT-5 Nano",        best: "cheap" },
  { id: "o4-mini",          provider: "openai",    label: "o4-mini",           best: "reasoning" },
  { id: "o3",               provider: "openai",    label: "o3",                best: "reasoning" },
  { id: "claude-opus-4-6",  provider: "anthropic", label: "Claude Opus 4.6",        best: "coding" },
  { id: "claude-opus-4.6-fast", provider: "anthropic", label: "Claude Opus 4.6 Fast", best: "fast" },
  { id: "claude-sonnet-4-6",provider: "anthropic", label: "Claude Sonnet 4.6",      best: "coding" },
  { id: "claude-haiku-4-5", provider: "anthropic", label: "Claude Haiku 4.5",       best: "cheap" },
  { id: "gemini-3.1-pro-preview", provider: "google", label: "Gemini 3.1 Pro Preview", best: "coding" },
];

const BEST_LABELS: Record<string, { label: string; color: string }> = {
  coding:    { label: "写代码首选", color: "#22c55e" },
  reasoning: { label: "推理/数学",  color: "#a78bfa" },
  fast:      { label: "速度快",     color: "#38bdf8" },
  cheap:     { label: "省费用",     color: "#fb923c" },
};

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [text]);
  return (
    <button
      onClick={handleCopy}
      style={{
        background: copied ? "#22c55e22" : "#ffffff12",
        border: `1px solid ${copied ? "#22c55e66" : "#ffffff22"}`,
        borderRadius: 6,
        color: copied ? "#4ade80" : "#94a3b8",
        cursor: "pointer",
        fontSize: 11,
        padding: "3px 12px",
        transition: "all 0.15s",
        fontFamily: "monospace",
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      {copied ? "✓ 已复制" : label ?? "复制"}
    </button>
  );
}

function Field({ label, value, mono = true, hint, copyText }: {
  label: string; value: string; mono?: boolean; hint?: string; copyText?: string;
}) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 5 }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{
          flex: 1,
          background: "#0a0f1a",
          border: "1px solid #ffffff18",
          borderRadius: 7,
          padding: "9px 14px",
          fontFamily: mono ? "monospace" : "inherit",
          fontSize: 13,
          color: "#e2e8f0",
          fontWeight: mono ? 600 : 400,
          wordBreak: "break-all",
        }}>
          {value}
        </div>
        <CopyButton text={copyText ?? value} />
      </div>
      {hint && (
        <div style={{ fontSize: 11, color: "#475569", marginTop: 5, lineHeight: 1.5 }}>{hint}</div>
      )}
    </div>
  );
}

function StepBadge({ n }: { n: number }) {
  return (
    <div style={{
      minWidth: 26, height: 26, borderRadius: "50%",
      background: "#1e40af33", border: "1px solid #3b82f666",
      color: "#60a5fa", display: "flex", alignItems: "center",
      justifyContent: "center", fontWeight: 800, fontSize: 12, flexShrink: 0,
    }}>{n}</div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 style={{
      fontSize: 11, fontWeight: 700, color: "#475569",
      textTransform: "uppercase", letterSpacing: "0.1em",
      marginBottom: 14, marginTop: 0,
    }}>{children}</h2>
  );
}

function Card({ children, accent }: { children: React.ReactNode; accent?: string }) {
  return (
    <div style={{
      background: "#ffffff07",
      border: `1px solid ${accent ?? "#ffffff14"}`,
      borderRadius: 12,
      padding: "20px 22px",
      display: "flex",
      flexDirection: "column",
      gap: 16,
    }}>
      {children}
    </div>
  );
}

function StatusDot({ online }: { online: boolean | null }) {
  return (
    <span style={{
      display: "inline-block", width: 8, height: 8, borderRadius: "50%",
      background: online === null ? "#64748b" : online ? "#22c55e" : "#ef4444",
      marginRight: 7,
      boxShadow: online ? "0 0 6px #22c55e99" : "none",
    }} />
  );
}

interface PoolNode {
  id: string;
  url: string;
  label: string;
  addedAt: string;
}

interface UsageInfo {
  estimatedCost: number;
  remaining: number;
  budget: number;
  requestCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}

interface ProxyConfig {
  masterFallback: boolean;
  masterEnabled: boolean;
}

function PoolTab({ baseUrl }: { baseUrl: string }) {
  const [nodes, setNodes] = useState<PoolNode[]>([]);
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, boolean | null>>({});
  const [nodeUsage, setNodeUsage] = useState<Record<string, UsageInfo | null>>({});
  const [localUsage, setLocalUsage] = useState<UsageInfo | null>(null);
  const [config, setConfig] = useState<ProxyConfig>({ masterFallback: true, masterEnabled: true });
  const [urlInput, setUrlInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [loading, setLoading] = useState(true);
  const [promptKey, setPromptKey] = useState("");
  const [subNodeUrl, setSubNodeUrl] = useState("");
  const [copied1, setCopied1] = useState(false);
  const [copied2, setCopied2] = useState(false);
  const pingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const fetchNodes = useCallback(async (key: string) => {
    if (!key) return;
    try {
      const [rNodes, rConfig, rUsage] = await Promise.all([
        fetch(`${baseUrl}/api/pool`, { headers: { Authorization: `Bearer ${key}` } }),
        fetch(`${baseUrl}/api/config`, { headers: { Authorization: `Bearer ${key}` } }),
        fetch(`${baseUrl}/api/usage`, { headers: { Authorization: `Bearer ${key}` } }),
      ]);
      if (rNodes.ok) {
        const d = await rNodes.json() as { nodes: PoolNode[] };
        setNodes(d.nodes);
      }
      if (rConfig.ok) setConfig(await rConfig.json() as ProxyConfig);
      if (rUsage.ok) setLocalUsage(await rUsage.json() as UsageInfo);
    } catch { }
    setLoading(false);
  }, [baseUrl]);

  useEffect(() => {
    if (apiKeyInput) fetchNodes(apiKeyInput);
  }, [apiKeyInput, fetchNodes]);

  const fetchNodeUsage = useCallback(async (node: PoolNode, key: string) => {
    try {
      const r = await fetch(`${node.url}/api/usage`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(6000),
      });
      if (r.ok) {
        const usage = await r.json() as UsageInfo;
        setNodeUsage((prev) => ({ ...prev, [node.id]: usage }));
      }
    } catch {
      setNodeUsage((prev) => ({ ...prev, [node.id]: null }));
    }
  }, []);

  const pingNode = useCallback(async (node: PoolNode, key: string) => {
    setNodeStatuses((prev) => ({ ...prev, [node.id]: null }));
    try {
      const r = await fetch(`${node.url}/v1/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(6000),
      });
      setNodeStatuses((prev) => ({ ...prev, [node.id]: r.ok }));
      if (r.ok) fetchNodeUsage(node, key);
    } catch {
      setNodeStatuses((prev) => ({ ...prev, [node.id]: false }));
    }
  }, [fetchNodeUsage]);

  useEffect(() => {
    if (nodes.length && apiKeyInput) {
      nodes.forEach((n) => pingNode(n, apiKeyInput));
    }
  }, [nodes, apiKeyInput, pingNode]);

  const updateConfig = useCallback(async (updates: Partial<ProxyConfig>, key: string) => {
    try {
      const r = await fetch(`${baseUrl}/api/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(updates),
      });
      if (r.ok) setConfig(await r.json() as ProxyConfig);
    } catch { }
  }, [baseUrl]);

  const handleAdd = async () => {
    if (!urlInput || !apiKeyInput) {
      setAddError("请填写节点 URL 和本地密钥");
      return;
    }
    setAdding(true);
    setAddError("");
    try {
      const r = await fetch(`${baseUrl}/api/pool`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKeyInput}`,
        },
        body: JSON.stringify({ url: urlInput.trim(), label: labelInput.trim() }),
      });
      const d = await r.json() as { node?: PoolNode; error?: { message: string } };
      if (!r.ok) {
        setAddError(d.error?.message ?? "添加失败");
      } else {
        setUrlInput("");
        setLabelInput("");
        await fetchNodes(apiKeyInput);
      }
    } catch {
      setAddError("请求失败，请检查网络");
    }
    setAdding(false);
  };

  const handleRemove = async (id: string) => {
    if (!apiKeyInput) return;
    await fetch(`${baseUrl}/api/pool/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${apiKeyInput}` },
    });
    setNodes((prev) => prev.filter((n) => n.id !== id));
    clearTimeout(pingTimers.current[id]);
  };

  const inputStyle: React.CSSProperties = {
    background: "#0a0f1a",
    border: "1px solid #ffffff22",
    borderRadius: 7,
    color: "#e2e8f0",
    fontSize: 13,
    padding: "9px 12px",
    width: "100%",
    boxSizing: "border-box",
    fontFamily: "monospace",
    outline: "none",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card accent="#7c3aed44">
        <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.7 }}>
          <strong style={{ color: "#e2e8f0" }}>联合节点池</strong> — 把多个使用相同密钥的部署实例加入轮询池，
          请求会自动分配到各节点，有效叠加各账号的 AI Integration 配额。
          <br />
          <span style={{ color: "#7c3aed", fontWeight: 600 }}>要求：所有节点必须使用相同的 PROXY_API_KEY</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            本地 API 密钥（用于验证权限）
          </div>
          <input
            type="password"
            placeholder="输入你的 PROXY_API_KEY…"
            value={apiKeyInput}
            onChange={(e) => { setApiKeyInput(e.target.value); if (e.target.value) { setLoading(true); fetchNodes(e.target.value); } else { setLoading(false); setNodes([]); } }}
            style={inputStyle}
          />
        </div>
      </Card>

      {/* ===== 提示词卡片 1：给子账号的 AI ===== */}
      <Card accent="#0ea5e944">
        <SectionTitle>📋 第一步：发给子账号的 AI 助手</SectionTitle>
        <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6, marginBottom: 10 }}>
          把下面这段话复制，粘贴给子账号 Replit 项目里的 AI 助手（比如 Replit AI），让它帮你完成配置和发布。
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#475569", marginBottom: 2 }}>
            先填入你们约定的共用密钥，提示词会自动包含进去：
          </div>
          <input
            type="text"
            placeholder="填入 PROXY_API_KEY 的值（会嵌入提示词）"
            value={promptKey}
            onChange={(e) => setPromptKey(e.target.value)}
            style={{ ...inputStyle, fontFamily: "monospace" }}
          />
        </div>
        {(() => {
          const prompt1 = `请帮我完成以下四步操作：

1. 添加 AI Integrations（最重要的一步）：
   在左侧工具栏找到「Extensions」或「Integrations」入口，依次搜索并添加以下三个 Integration：
   - OpenAI
   - Anthropic
   - OpenRouter
   添加后 Replit 会自动注入 AI_INTEGRATIONS_* 系列环境变量，无需手动填写。

2. 在 Secrets（左侧锁形图标）中添加一个环境变量：
   Key:   PROXY_API_KEY
   Value: ${promptKey || "（我们约定的密钥值）"}

3. 重启服务，确认控制台无报错、服务正常运行。

4. 发布项目：点击右上角 Deploy 按钮 → 选择 Autoscale → 完成后把 .replit.app 结尾的地址发给我。

完成后请告诉我发布地址，谢谢！`;
          return (
            <div>
              <div style={{ fontSize: 11, color: "#475569", marginBottom: 6 }}>提示词预览：</div>
              <div style={{
                background: "#0a0f1a",
                border: "1px solid #0ea5e933",
                borderRadius: 8,
                padding: "12px 14px",
                fontSize: 12,
                color: "#cbd5e1",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
                lineHeight: 1.7,
                position: "relative",
              }}>
                {prompt1}
                <button
                  onClick={() => { navigator.clipboard.writeText(prompt1); setCopied1(true); setTimeout(() => setCopied1(false), 2000); }}
                  style={{
                    position: "absolute", top: 8, right: 8,
                    background: copied1 ? "#22c55e22" : "#1e293b",
                    border: `1px solid ${copied1 ? "#22c55e44" : "#ffffff22"}`,
                    borderRadius: 5, color: copied1 ? "#22c55e" : "#94a3b8",
                    cursor: "pointer", fontSize: 11, fontWeight: 600, padding: "4px 10px",
                    transition: "all 0.15s",
                  }}
                >
                  {copied1 ? "已复制 ✓" : "复制"}
                </button>
              </div>
            </div>
          );
        })()}
      </Card>

      {/* ===== 提示词卡片 2：给自己的 AI ===== */}
      <Card accent="#f59e0b44">
        <SectionTitle>📋 第二步：拿到地址后发给自己的 AI</SectionTitle>
        <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6, marginBottom: 10 }}>
          子账号发布完成后，把发布地址填入下方，再复制提示词发给这个页面的 AI，让它帮你添加到节点池。
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#475569", marginBottom: 2 }}>子账号的发布地址：</div>
          <input
            type="url"
            placeholder="https://子账号项目名.replit.app"
            value={subNodeUrl}
            onChange={(e) => setSubNodeUrl(e.target.value)}
            style={{ ...inputStyle, fontFamily: "monospace" }}
          />
        </div>
        {(() => {
          const urlPart = subNodeUrl.trim();
          const prompt2 = urlPart
            ? `请帮我把以下节点加入节点池并进行连接测试：

节点 URL：${urlPart}
备注名称：子账号

添加成功后请告诉我节点状态，谢谢！`
            : `请帮我把子账号的节点加入节点池并进行连接测试。
节点 URL：（请先在上方输入子账号的发布地址）`;
          return (
            <div>
              <div style={{ fontSize: 11, color: "#475569", marginBottom: 6 }}>提示词预览：</div>
              <div style={{
                background: "#0a0f1a",
                border: "1px solid #f59e0b33",
                borderRadius: 8,
                padding: "12px 14px",
                fontSize: 12,
                color: "#cbd5e1",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
                lineHeight: 1.7,
                position: "relative",
              }}>
                {prompt2}
                <button
                  onClick={() => { navigator.clipboard.writeText(prompt2); setCopied2(true); setTimeout(() => setCopied2(false), 2000); }}
                  style={{
                    position: "absolute", top: 8, right: 8,
                    background: copied2 ? "#22c55e22" : "#1e293b",
                    border: `1px solid ${copied2 ? "#22c55e44" : "#ffffff22"}`,
                    borderRadius: 5, color: copied2 ? "#22c55e" : "#94a3b8",
                    cursor: "pointer", fontSize: 11, fontWeight: 600, padding: "4px 10px",
                    transition: "all 0.15s",
                  }}
                >
                  {copied2 ? "已复制 ✓" : "复制"}
                </button>
              </div>
            </div>
          );
        })()}
      </Card>

      {apiKeyInput && (
        <Card>
          <SectionTitle>添加新节点</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 2 }}>
                <div style={{ fontSize: 11, color: "#475569", marginBottom: 5 }}>节点 URL</div>
                <input
                  type="url"
                  placeholder="https://proxy-gateway-2.replit.app"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#475569", marginBottom: 5 }}>备注名称（可选）</div>
                <input
                  type="text"
                  placeholder="账号2"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>
            {addError && (
              <div style={{ background: "#ef444411", border: "1px solid #ef444444", borderRadius: 7, padding: "8px 12px", color: "#f87171", fontSize: 12 }}>
                {addError}
              </div>
            )}
            <button
              onClick={handleAdd}
              disabled={adding || !urlInput}
              style={{
                background: adding ? "#1e3a8a" : "#1e40af",
                border: "none",
                borderRadius: 7,
                color: "#fff",
                cursor: adding || !urlInput ? "not-allowed" : "pointer",
                fontSize: 13,
                fontWeight: 600,
                padding: "9px 20px",
                opacity: adding || !urlInput ? 0.6 : 1,
                transition: "all 0.15s",
                alignSelf: "flex-start",
              }}
            >
              {adding ? "验证中…" : "验证并添加节点"}
            </button>
            <div style={{ fontSize: 11, color: "#475569", lineHeight: 1.6 }}>
              添加时会自动用本地密钥向目标节点发起验证请求，密钥不匹配则拒绝添加。
            </div>
          </div>
        </Card>
      )}

      {apiKeyInput && (
        <Card>
          <SectionTitle>主号控制开关</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[
              {
                key: "masterEnabled" as const,
                label: "主号参与轮询",
                desc: "开启后：当前部署（主号）加入轮询池，与远程节点均摊请求。关闭后：所有请求只走远程节点，主号完全不参与轮询（主号的配额完全留给兜底使用）。",
                color: "#22c55e",
              },
              {
                key: "masterFallback" as const,
                label: "主号兜底",
                desc: "开启后：远程节点出现错误时，自动回退到主号处理，确保请求不丢失。关闭后：远程节点报错直接返回错误，不使用主号兜底（适合完全不想消耗主号配额的场景）。",
                color: "#f59e0b",
              },
            ].map(({ key, label, desc, color }) => {
              const isOn = config[key];
              return (
                <div key={key} style={{ display: "flex", gap: 14, alignItems: "flex-start", background: "#ffffff05", borderRadius: 8, padding: "14px 16px" }}>
                  <button
                    onClick={() => updateConfig({ [key]: !isOn }, apiKeyInput)}
                    style={{
                      flexShrink: 0, width: 44, height: 24, borderRadius: 12, border: "none",
                      background: isOn ? color : "#334155",
                      cursor: "pointer", position: "relative", transition: "background 0.2s",
                    }}
                  >
                    <span style={{
                      position: "absolute", top: 3, left: isOn ? 23 : 3,
                      width: 18, height: 18, borderRadius: "50%", background: "#fff",
                      transition: "left 0.2s", display: "block",
                    }} />
                  </button>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>{label}</span>
                      <span style={{
                        fontSize: 10, fontWeight: 700, padding: "1px 8px", borderRadius: 4,
                        background: isOn ? `${color}22` : "#33415522",
                        color: isOn ? color : "#64748b",
                        border: `1px solid ${isOn ? `${color}44` : "#33415544"}`,
                      }}>{isOn ? "已开启" : "已关闭"}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.6 }}>{desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {apiKeyInput && (
        <Card>
          <SectionTitle>当前节点池 ({loading ? "…" : `${nodes.length + 1} 个节点`})</SectionTitle>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {/* 本地节点 */}
            <div style={{
              background: "#22c55e0a", border: "1px solid #22c55e33", borderRadius: 8, padding: "12px 14px",
            }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: localUsage ? 10 : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <StatusDot online={true} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>
                      本节点（主号）{config.masterEnabled ? "" : " · 未参与轮询"}
                    </div>
                    <div style={{ fontSize: 11, color: "#475569", marginTop: 2 }}>{baseUrl}</div>
                  </div>
                </div>
                <span style={{ fontSize: 11, background: "#22c55e22", color: "#4ade80", borderRadius: 5, padding: "3px 10px", fontWeight: 600 }}>
                  {config.masterEnabled ? "轮询中" : "仅兜底"}
                </span>
              </div>
              {localUsage && <UsageBar usage={localUsage} />}
            </div>

            {nodes.length === 0 && !loading && (
              <div style={{ textAlign: "center", padding: "24px 0", color: "#475569", fontSize: 13 }}>
                暂无远程节点，添加其他部署的 URL 来开始轮询
              </div>
            )}

            {nodes.map((node) => {
              const status = nodeStatuses[node.id] ?? null;
              const usage = nodeUsage[node.id];
              return (
                <div key={node.id} style={{
                  background: "#ffffff07", border: "1px solid #ffffff14", borderRadius: 8, padding: "12px 14px",
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: usage ? 10 : 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <StatusDot online={status} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>{node.label || node.url}</div>
                        <div style={{ fontSize: 11, color: "#475569", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {node.label ? node.url : ""}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <button onClick={() => pingNode(node, apiKeyInput)} style={{ background: "#ffffff0a", border: "1px solid #ffffff18", borderRadius: 6, color: "#94a3b8", cursor: "pointer", fontSize: 11, padding: "4px 10px" }}>
                        测试
                      </button>
                      <button onClick={() => handleRemove(node.id)} style={{ background: "#ef444411", border: "1px solid #ef444433", borderRadius: 6, color: "#f87171", cursor: "pointer", fontSize: 11, padding: "4px 10px" }}>
                        移除
                      </button>
                    </div>
                  </div>
                  {usage && <UsageBar usage={usage} />}
                </div>
              );
            })}
          </div>

          {nodes.length > 0 && (
            <div style={{ background: "#1e40af11", border: "1px solid #1e40af33", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#60a5fa" }}>
              轮询策略：每 {(config.masterEnabled ? 1 : 0) + nodes.length} 个节点均摊请求
              {config.masterFallback ? "，远程节点出错时主号自动兜底" : "，兜底已关闭"}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function UsageBar({ usage }: { usage: UsageInfo }) {
  const pct = Math.min(100, (usage.estimatedCost / usage.budget) * 100);
  const remaining = usage.remaining;
  const color = remaining > 10 ? "#22c55e" : remaining > 5 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
        <span>已用 ${usage.estimatedCost.toFixed(4)} / ${usage.budget}</span>
        <span style={{ color, fontWeight: 600 }}>剩余 ${remaining.toFixed(3)}</span>
      </div>
      <div style={{ height: 5, background: "#ffffff12", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.3s" }} />
      </div>
      <div style={{ fontSize: 10, color: "#475569" }}>
        {usage.requestCount} 次请求 · {usage.totalInputTokens.toLocaleString()} 输入 + {usage.totalOutputTokens.toLocaleString()} 输出 token
      </div>
    </div>
  );
}

export default function App() {
  const baseUrl = window.location.origin;
  const v1Url = `${baseUrl}/v1`;
  const [online, setOnline] = useState<boolean | null>(null);
  const [tab, setTab] = useState<"cursor" | "kilo" | "cherry" | "api" | "pool">("cursor");

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/healthz`);
        setOnline(res.ok);
      } catch {
        setOnline(false);
      }
    };
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, [baseUrl]);

  const tabStyle = (t: string): React.CSSProperties => ({
    padding: "7px 18px",
    borderRadius: 7,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    border: "none",
    background: tab === t ? "#1e40af" : "transparent",
    color: tab === t ? "#fff" : "#64748b",
    transition: "all 0.15s",
  });

  return (
    <div style={{
      minHeight: "100vh",
      background: "#0d1117",
      color: "#e2e8f0",
      fontFamily: "'Inter', system-ui, sans-serif",
      padding: "0 16px 80px",
    }}>
      {/* Header */}
      <div style={{ maxWidth: 860, margin: "0 auto", paddingTop: 44, paddingBottom: 28, borderBottom: "1px solid #ffffff12", marginBottom: 36 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>AI Proxy Gateway</h1>
              <span style={{ background: "#1e40af33", border: "1px solid #3b82f655", color: "#60a5fa", borderRadius: 5, fontSize: 10, fontWeight: 700, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                OpenAI Compatible
              </span>
            </div>
            <p style={{ color: "#475569", fontSize: 13, margin: 0 }}>
              统一 API 入口 · 免填 API Key · 支持 OpenAI + Anthropic 全系模型
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", background: "#ffffff08", border: "1px solid #ffffff14", borderRadius: 8, padding: "7px 14px", fontSize: 13 }}>
            <StatusDot online={online} />
            <span style={{ color: online === null ? "#64748b" : online ? "#4ade80" : "#f87171" }}>
              {online === null ? "检测中…" : online ? "服务正常" : "离线"}
            </span>
          </div>
        </div>

        {/* Base URL 快速复制 */}
        <div style={{ marginTop: 20, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "#475569", whiteSpace: "nowrap" }}>Base URL</span>
          <code style={{ flex: 1, background: "#0a0f1a", border: "1px solid #ffffff18", borderRadius: 7, padding: "7px 14px", fontSize: 13, color: "#60a5fa", fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {v1Url}
          </code>
          <CopyButton text={v1Url} label="复制 /v1 地址" />
        </div>
      </div>

      <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32 }}>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 4, background: "#ffffff08", padding: 4, borderRadius: 10, width: "fit-content" }}>
          {([
            { id: "cursor", label: "⌨️  Cursor 原生" },
            { id: "kilo",   label: "🔌  KILO 插件" },
            { id: "cherry", label: "🍒  CherryStudio" },
            { id: "api",    label: "📡  API 参考" },
            { id: "pool",   label: "🔗  节点池" },
          ] as const).map(({ id, label }) => (
            <button key={id} onClick={() => setTab(id)} style={tabStyle(id)}>{label}</button>
          ))}
        </div>

        {/* ===== Cursor 原生 ===== */}
        {tab === "cursor" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <Card accent="#1e40af44">
              <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.7 }}>
                Cursor 的 <strong style={{ color: "#e2e8f0" }}>Settings → Models → OpenAI API Key</strong> 区域支持自定义 Base URL，把这个代理填进去就能直接用 GPT-5 / Claude 系列写代码，无需自己的 API Key。
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <StepBadge n={1} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>打开 Cursor 设置 → Models</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      <code style={{ background: "#ffffff10", padding: "1px 6px", borderRadius: 4 }}>Cmd/Ctrl + ,</code> → 左侧选 <strong>Models</strong>，找到 <strong>OpenAI API Key</strong> 区域
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <StepBadge n={2} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>填写 Override OpenAI Base URL</div>
                    <Field
                      label="Override OpenAI Base URL"
                      value={v1Url}
                      hint="必须带 /v1 结尾 — Cursor 会在后面拼 /chat/completions"
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <StepBadge n={3} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>填写 API Key</div>
                    <Field
                      label="OpenAI API Key"
                      value="你的 PROXY_API_KEY"
                      hint="就是你在 Replit Secrets 里设置的那个 PROXY_API_KEY 的值"
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <StepBadge n={4} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>手动添加模型 ID</div>
                    <div style={{ fontSize: 12, color: "#64748b", marginBottom: 10 }}>
                      点击 <strong>+ Add model</strong>，把下方模型 ID 一条条填进去。推荐先加：
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {["claude-sonnet-4-6", "gpt-5.2", "o4-mini"].map(id => (
                        <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#0a0f1a", border: "1px solid #ffffff14", borderRadius: 6, padding: "7px 12px" }}>
                          <code style={{ flex: 1, fontFamily: "monospace", fontSize: 13, color: "#e2e8f0" }}>{id}</code>
                          <CopyButton text={id} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <StepBadge n={5} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>点击 Verify → 开始写代码</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      点 <strong>Verify</strong> 按钮确认连接成功后，在 Cursor Chat / Composer 里选刚才加的模型即可使用。
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: "10px 14px", background: "#22c55e0f", border: "1px solid #22c55e33", borderRadius: 8, fontSize: 12, color: "#4ade80" }}>
                ✓ 适用于：Cursor Chat、Cursor Composer、Tab 补全（需在 Models 里启用对应模型）
              </div>
            </Card>
          </div>
        )}

        {/* ===== KILO 插件 ===== */}
        {tab === "kilo" && (
          <Card accent="#7c3aed44">
            <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.7 }}>
              KILO 插件会把 Base URL 当作根地址，直接拼 <code style={{ background: "#ffffff14", padding: "1px 6px", borderRadius: 4 }}>/chat/completions</code>，所以填<strong style={{ color: "#e2e8f0" }}>根域名，不加 /v1</strong>。
            </div>

            <Field
              label="Base URL"
              value={baseUrl}
              hint={`✗ 不要填 ${baseUrl}/v1 或 ${baseUrl}/api/v1`}
            />
            <Field
              label="API Key"
              value="你的 PROXY_API_KEY"
              hint="填你在 Replit Secrets 里设置的 PROXY_API_KEY 值"
            />

            <div style={{ padding: "10px 14px", background: "#22c55e0f", border: "1px solid #22c55e33", borderRadius: 8, fontSize: 12, color: "#4ade80" }}>
              ✓ 以下三条路径均支持：&nbsp;
              <code style={{ background: "#ffffff14", padding: "1px 5px", borderRadius: 4 }}>/chat/completions</code>&nbsp;
              <code style={{ background: "#ffffff14", padding: "1px 5px", borderRadius: 4 }}>/v1/chat/completions</code>&nbsp;
              <code style={{ background: "#ffffff14", padding: "1px 5px", borderRadius: 4 }}>/api/v1/chat/completions</code>
            </div>
          </Card>
        )}

        {/* ===== CherryStudio ===== */}
        {tab === "cherry" && (
          <Card>
            {[
              { n: 1, title: "Settings → Model Provider", detail: "打开 CherryStudio，进入 Settings → Model Provider" },
              { n: 2, title: "新增 Provider → 选 OpenAI Compatible", detail: "点击 \"Add Provider\"，类型选 \"OpenAI Compatible\"" },
              {
                n: 3, title: "填写 Base URL 和 API Key",
                detail: (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 6 }}>
                    <Field label="Base URL" value={baseUrl} hint="CherryStudio 会自动补 /v1，所以这里只填根域名" />
                    <Field label="API Key" value="你的 PROXY_API_KEY" />
                  </div>
                ),
              },
              { n: 4, title: "手动添加模型 ID 后即可对话", detail: "从下方「模型列表」里复制 ID，逐个添加到 CherryStudio 里的模型列表中。" },
            ].map(({ n, title, detail }) => (
              <div key={n} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <StepBadge n={n} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{title}</div>
                  <div style={{ fontSize: 12, color: "#64748b", lineHeight: 1.6 }}>{detail}</div>
                </div>
              </div>
            ))}
          </Card>
        )}

        {/* ===== API 参考 ===== */}
        {tab === "api" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <Card>
              <SectionTitle>Endpoints</SectionTitle>
              {[
                { method: "GET",  path: "/v1/models",           desc: "列出所有可用模型" },
                { method: "POST", path: "/v1/chat/completions",  desc: "发起对话，支持 stream: true" },
              ].map(ep => (
                <div key={ep.path} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{
                    background: ep.method === "GET" ? "#22c55e22" : "#f59e0b22",
                    border: `1px solid ${ep.method === "GET" ? "#22c55e55" : "#f59e0b55"}`,
                    color: ep.method === "GET" ? "#4ade80" : "#fbbf24",
                    borderRadius: 4, fontSize: 10, fontWeight: 700,
                    padding: "2px 8px", fontFamily: "monospace", minWidth: 38, textAlign: "center",
                  }}>{ep.method}</span>
                  <code style={{ fontFamily: "monospace", fontSize: 13, color: "#c9d1d9", flex: 1, minWidth: 200 }}>{ep.path}</code>
                  <span style={{ fontSize: 12, color: "#475569" }}>{ep.desc}</span>
                  <CopyButton text={`${baseUrl}${ep.path}`} />
                </div>
              ))}
            </Card>

            <Card>
              <SectionTitle>Authentication</SectionTitle>
              <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.6 }}>
                所有请求必须携带 <code style={{ background: "#ffffff14", padding: "1px 6px", borderRadius: 4, color: "#c9d1d9" }}>Authorization</code> 头：
              </div>
              <div style={{ background: "#0a0f1a", border: "1px solid #ffffff14", borderRadius: 8, padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#c9d1d9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Authorization: Bearer {"<PROXY_API_KEY>"}</span>
                <CopyButton text="Authorization: Bearer <PROXY_API_KEY>" />
              </div>
            </Card>

            <Card>
              <SectionTitle>cURL 示例</SectionTitle>
              <div style={{ position: "relative" }}>
                <div style={{ position: "absolute", top: 10, right: 10 }}>
                  <CopyButton text={`curl ${v1Url}/chat/completions \\\n  -H "Authorization: Bearer YOUR_PROXY_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"claude-sonnet-4-6","messages":[{"role":"user","content":"帮我写一个快速排序"}],"stream":true}'`} />
                </div>
                <pre style={{ margin: 0, background: "#0a0f1a", border: "1px solid #ffffff14", borderRadius: 8, padding: "14px 16px", fontFamily: "monospace", fontSize: 12, color: "#c9d1d9", overflowX: "auto", lineHeight: 1.7 }}>
{`curl ${v1Url}/chat/completions \\
  -H "Authorization: Bearer YOUR_PROXY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "claude-sonnet-4-6",
    "messages": [{"role": "user", "content": "帮我写一个快速排序"}],
    "stream": true
  }'`}
                </pre>
              </div>
            </Card>
          </div>
        )}

        {/* 模型列表（始终显示） */}
        <section>
          <SectionTitle>可用模型 — 点击复制 ID</SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 8 }}>
            {MODELS.map((m) => {
              const best = BEST_LABELS[m.best];
              return (
                <div
                  key={m.id}
                  style={{
                    background: "#ffffff07",
                    border: "1px solid #ffffff12",
                    borderRadius: 10,
                    padding: "11px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    cursor: "pointer",
                  }}
                >
                  <div>
                    <code style={{ fontFamily: "monospace", fontSize: 12, color: "#e2e8f0", fontWeight: 600, display: "block" }}>{m.id}</code>
                    <div style={{ display: "flex", gap: 6, marginTop: 4, alignItems: "center" }}>
                      <span style={{
                        background: m.provider === "openai" ? "#1d4ed822" : m.provider === "google" ? "#14532d22" : "#92400e22",
                        border: `1px solid ${m.provider === "openai" ? "#3b82f644" : m.provider === "google" ? "#22c55e44" : "#f59e0b44"}`,
                        color: m.provider === "openai" ? "#60a5fa" : m.provider === "google" ? "#4ade80" : "#fbbf24",
                        borderRadius: 4, fontSize: 9, fontWeight: 700,
                        padding: "1px 6px", textTransform: "uppercase",
                      }}>
                        {m.provider === "openai" ? "OpenAI" : m.provider === "google" ? "Google" : "Anthropic"}
                      </span>
                      <span style={{ fontSize: 10, color: best.color, fontWeight: 600 }}>{best.label}</span>
                    </div>
                  </div>
                  <CopyButton text={m.id} />
                </div>
              );
            })}
          </div>
        </section>

        {/* ===== 节点池 ===== */}
        {tab === "pool" && <PoolTab baseUrl={baseUrl} />}

        {/* Footer */}
        <div style={{ borderTop: "1px solid #ffffff0e", paddingTop: 20, textAlign: "center", color: "#334155", fontSize: 11 }}>
          Powered by Replit AI Integrations · OpenAI &amp; Anthropic · 无需自备 API Key
        </div>
      </div>
    </div>
  );
}

import { Router, type IRouter, type Request, type Response } from "express";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { pickNode, pickRemoteNode, getNodes } from "../lib/pool.js";
import { getConfig } from "../lib/config.js";
import { recordUsage } from "../lib/usage.js";

const router: IRouter = Router();

let _openaiClient: OpenAI | null = null;
let _anthropicClient: Anthropic | null = null;
let _openrouterClient: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
  if (!_openaiClient) {
    _openaiClient = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY!,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL!,
      timeout: 90000,
    });
  }
  return _openaiClient;
}

function getAnthropicClient(): Anthropic {
  if (!_anthropicClient) {
    _anthropicClient = new Anthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY!,
      baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL!,
      timeout: 90000,
    });
  }
  return _anthropicClient;
}

function getOpenRouterClient(): OpenAI {
  if (!_openrouterClient) {
    _openrouterClient = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENROUTER_API_KEY!,
      baseURL: process.env.AI_INTEGRATIONS_OPENROUTER_BASE_URL!,
      timeout: 90000,
    });
  }
  return _openrouterClient;
}

function convertToAnthropicMessages(
  messages: Array<{ role: string; content: unknown; tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>; tool_call_id?: string }>
): Anthropic.MessageParam[] {
  const result: Anthropic.MessageParam[] = [];
  let i = 0;
  while (i < messages.length) {
    const m = messages[i];
    if (m.role === "tool") {
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      while (i < messages.length && messages[i].role === "tool") {
        const tm = messages[i] as { role: string; content: unknown; tool_call_id?: string };
        toolResults.push({
          type: "tool_result",
          tool_use_id: tm.tool_call_id ?? "",
          content: typeof tm.content === "string" ? tm.content : JSON.stringify(tm.content),
        });
        i++;
      }
      result.push({ role: "user", content: toolResults });
    } else if (m.role === "assistant") {
      if (m.tool_calls && m.tool_calls.length > 0) {
        const content: Array<Anthropic.TextBlockParam | Anthropic.ToolUseBlockParam> = [];
        if (m.content && typeof m.content === "string" && m.content.length > 0) {
          content.push({ type: "text", text: m.content });
        }
        for (const tc of m.tool_calls) {
          let input: unknown = {};
          try { input = JSON.parse(tc.function.arguments); } catch { input = {}; }
          content.push({ type: "tool_use", id: tc.id, name: tc.function.name, input: input as Record<string, unknown> });
        }
        result.push({ role: "assistant", content });
      } else {
        result.push({ role: "assistant", content: typeof m.content === "string" ? m.content : "" });
      }
      i++;
    } else {
      result.push({ role: "user", content: typeof m.content === "string" ? m.content : JSON.stringify(m.content) });
      i++;
    }
  }
  return result;
}

const OPENROUTER_MODEL_MAP: Record<string, string> = {
  "claude-opus-4.6-fast":     "anthropic/claude-opus-4.6-fast",
  "gemini-3.1-pro-preview":   "google/gemini-3.1-pro-preview",
};

// Alias map: maps popular/legacy model names → actual supported model id
// Coding tools like Cursor often send these names; route to the fastest equivalent
const MODEL_ALIASES: Record<string, string> = {
  // OpenAI aliases → fast equivalents
  "gpt-4o":                        "gpt-5-mini",
  "gpt-4o-2024-11-20":             "gpt-5-mini",
  "gpt-4o-2024-08-06":             "gpt-5-mini",
  "gpt-4o-mini":                   "gpt-5-nano",
  "gpt-4o-mini-2024-07-18":        "gpt-5-nano",
  "gpt-4":                         "gpt-5-mini",
  "gpt-4-turbo":                   "gpt-5-mini",
  "gpt-4-turbo-preview":           "gpt-5-mini",
  "gpt-3.5-turbo":                 "gpt-5-nano",
  "gpt-3.5-turbo-0125":            "gpt-5-nano",
  "o1":                            "o3",
  "o1-mini":                       "o4-mini",
  "o1-preview":                    "o3",
  // Anthropic aliases → fast equivalents
  "claude-3-5-sonnet-20241022":    "claude-sonnet-4-6",
  "claude-3-5-sonnet-latest":      "claude-sonnet-4-6",
  "claude-3-7-sonnet-20250219":    "claude-sonnet-4-6",
  "claude-3-7-sonnet-latest":      "claude-sonnet-4-6",
  "claude-sonnet-4-5":             "claude-sonnet-4-6",
  "claude-3-5-haiku-20241022":     "claude-haiku-4-5",
  "claude-3-5-haiku-latest":       "claude-haiku-4-5",
  "claude-3-haiku-20240307":       "claude-haiku-4-5",
  "claude-haiku-4-0":              "claude-haiku-4-5",
  "claude-3-opus-20240229":        "claude-sonnet-4-6",
  "claude-opus-4-5":               "claude-sonnet-4-6",
  "claude-3-sonnet-20240229":      "claude-sonnet-4-6",
};

const MODELS = [
  { id: "gpt-5.2",                  owned_by: "openai" },
  { id: "gpt-5-mini",               owned_by: "openai" },
  { id: "gpt-5-nano",               owned_by: "openai" },
  { id: "o4-mini",                  owned_by: "openai" },
  { id: "o3",                       owned_by: "openai" },
  { id: "claude-opus-4-6",          owned_by: "anthropic" },
  { id: "claude-opus-4.6-fast",     owned_by: "anthropic" },
  { id: "claude-sonnet-4-6",        owned_by: "anthropic" },
  { id: "claude-haiku-4-5",         owned_by: "anthropic" },
  { id: "gemini-3.1-pro-preview",   owned_by: "google" },
  // Aliases — appear in model list so clients can select them directly
  { id: "gpt-4o",                   owned_by: "openai" },
  { id: "gpt-4o-mini",              owned_by: "openai" },
  { id: "gpt-3.5-turbo",            owned_by: "openai" },
  { id: "o1-mini",                  owned_by: "openai" },
  { id: "claude-3-5-sonnet-20241022", owned_by: "anthropic" },
  { id: "claude-3-5-sonnet-latest", owned_by: "anthropic" },
  { id: "claude-3-7-sonnet-latest", owned_by: "anthropic" },
  { id: "claude-3-5-haiku-20241022", owned_by: "anthropic" },
  { id: "claude-3-opus-20240229",   owned_by: "anthropic" },
];

function authMiddleware(req: Request, res: Response, next: () => void) {
  const proxyKey = process.env.PROXY_API_KEY;
  const authHeader = req.headers["authorization"] ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!proxyKey || token !== proxyKey) {
    res.status(401).json({ error: { message: "Invalid API key", type: "invalid_request_error", code: "invalid_api_key" } });
    return;
  }
  next();
}

router.get("/models", authMiddleware, (_req: Request, res: Response) => {
  res.json({
    object: "list",
    data: MODELS.map((m) => ({
      id: m.id,
      object: "model",
      created: 1700000000,
      owned_by: m.owned_by,
    })),
  });
});

router.post("/chat/completions", authMiddleware, async (req: Request, res: Response) => {
  const body = req.body as {
    model: string;
    messages: Array<{ role: string; content: unknown }>;
    stream?: boolean;
    max_tokens?: number;
    max_completion_tokens?: number;
    temperature?: number;
    top_p?: number;
    tools?: unknown[];
    tool_choice?: unknown;
    response_format?: unknown;
    stop?: unknown;
    presence_penalty?: number;
    frequency_penalty?: number;
    logit_bias?: unknown;
    user?: string;
    seed?: number;
    n?: number;
  };

  const { messages, stream } = body;
  // Resolve alias: if the requested model name is an alias, resolve to the real model
  const rawModel = MODEL_ALIASES[body.model] ?? body.model;

  const isOpenRouter = rawModel in OPENROUTER_MODEL_MAP;
  const openrouterModelId = OPENROUTER_MODEL_MAP[rawModel];
  const isOpenAI = !isOpenRouter && (rawModel.startsWith("gpt") || rawModel.startsWith("o"));
  const isAnthropic = !isOpenRouter && rawModel.startsWith("claude");

  if (!isOpenRouter && !isOpenAI && !isAnthropic) {
    res.status(400).json({ error: { message: `Unknown model: ${body.model}`, type: "invalid_request_error" } });
    return;
  }

  if (!req.headers["x-pool-hop"]) {
    const cfg = getConfig();
    const proxyKey = process.env.PROXY_API_KEY ?? "";

    // Helper: forward request to a specific node, returns true on success
    const forwardToNode = async (node: { url: string }): Promise<boolean> => {
      const target = `${node.url}/v1/chat/completions`;
      const upstream = await fetch(target, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${proxyKey}`,
          "X-Pool-Hop": "1",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok && !stream) {
        // Only propagate genuine client errors (400 bad request) — for 401/404/5xx fall back to master
        if (upstream.status === 400) {
          const data = await upstream.json();
          res.status(upstream.status).json(data);
          return true; // handled, don't retry
        }
        return false; // trigger fallback to master
      }
      if (stream) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders();
        const reader = upstream.body?.getReader();
        if (reader) {
          const decoder = new TextDecoder();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
            (res as unknown as { flush?: () => void }).flush?.();
          }
        }
        res.end();
      } else {
        const data = await upstream.json();
        res.status(upstream.status).json(data);
      }
      return true;
    };

    if (!cfg.masterEnabled) {
      // All-remote mode: try up to 3 different sub-nodes before giving up
      const nodes = getNodes();
      if (nodes.length === 0) {
        res.status(503).json({ error: { message: "No remote nodes available and master is disabled", type: "api_error" } });
        return;
      }
      const maxAttempts = Math.min(3, nodes.length);
      const tried = new Set<string>();
      for (let i = 0; i < maxAttempts; i++) {
        const node = pickRemoteNode();
        if (!node || tried.has(node.url)) continue;
        tried.add(node.url);
        try {
          const handled = await forwardToNode(node);
          if (handled) return;
        } catch {
          // node failed or timed out, try next
        }
      }
      if (!cfg.masterFallback) {
        res.status(503).json({ error: { message: "All pool nodes failed or timed out", type: "api_error" } });
        return;
      }
    } else {
      // Master-enabled mode: try one pool node, fall back to master on failure
      const node = pickNode();
      if (node) {
        try {
          const handled = await forwardToNode(node);
          if (handled) return;
        } catch {
          if (!cfg.masterFallback) {
            res.status(503).json({ error: { message: "Pool node failed and master fallback is disabled", type: "api_error" } });
            return;
          }
        }
      }
    }
  }

  const openaiExtra = {
      ...(body.tools ? { tools: body.tools as OpenAI.Chat.ChatCompletionTool[] } : {}),
      ...(body.tool_choice !== undefined ? { tool_choice: body.tool_choice as OpenAI.Chat.ChatCompletionToolChoiceOption } : {}),
      ...(body.temperature !== undefined ? { temperature: body.temperature } : {}),
      ...(body.top_p !== undefined ? { top_p: body.top_p } : {}),
      ...((body.max_completion_tokens ?? body.max_tokens) !== undefined ? { max_completion_tokens: body.max_completion_tokens ?? body.max_tokens } : {}),
      ...(body.response_format !== undefined ? { response_format: body.response_format as OpenAI.ResponseFormatText } : {}),
      ...(body.stop !== undefined ? { stop: body.stop as string | string[] } : {}),
      ...(body.presence_penalty !== undefined ? { presence_penalty: body.presence_penalty } : {}),
      ...(body.frequency_penalty !== undefined ? { frequency_penalty: body.frequency_penalty } : {}),
      ...(body.seed !== undefined ? { seed: body.seed } : {}),
      ...(body.n !== undefined ? { n: body.n } : {}),
      ...(body.user !== undefined ? { user: body.user } : {}),
  };

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const keepaliveInterval = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
        (res as unknown as { flush?: () => void }).flush?.();
      } catch {
      }
    }, 5000);

    req.on("close", () => {
      clearInterval(keepaliveInterval);
    });

    try {
      if (isOpenRouter) {
        const or = getOpenRouterClient();
        const orStream = await or.chat.completions.create({
          model: openrouterModelId,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          stream: true,
          stream_options: { include_usage: true },
          ...openaiExtra,
        } as Parameters<typeof or.chat.completions.create>[0]) as AsyncIterable<OpenAI.Chat.ChatCompletionChunk>;
        for await (const chunk of orStream) {
          chunk.model = rawModel;
          if ((chunk as { usage?: { prompt_tokens: number; completion_tokens: number } }).usage) {
            const u = (chunk as { usage: { prompt_tokens: number; completion_tokens: number } }).usage;
            recordUsage(rawModel, u.prompt_tokens, u.completion_tokens);
          }
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          (res as unknown as { flush?: () => void }).flush?.();
        }
        res.write("data: [DONE]\n\n");
      } else if (isOpenAI) {
        const openai = getOpenAIClient();
        const openaiStream = await openai.chat.completions.create({
          model: rawModel,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          stream: true,
          stream_options: { include_usage: true },
          ...openaiExtra,
        } as Parameters<typeof openai.chat.completions.create>[0]) as AsyncIterable<OpenAI.Chat.ChatCompletionChunk>;
        for await (const chunk of openaiStream) {
          if ((chunk as { usage?: { prompt_tokens: number; completion_tokens: number } }).usage) {
            const u = (chunk as { usage: { prompt_tokens: number; completion_tokens: number } }).usage;
            recordUsage(rawModel, u.prompt_tokens, u.completion_tokens);
          }
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          (res as unknown as { flush?: () => void }).flush?.();
        }
        res.write("data: [DONE]\n\n");
      } else {
        const anthropic = getAnthropicClient();

        const systemMessages = messages
          .filter((m) => m.role === "system")
          .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
          .join("\n");
        const rawChatMessages = convertToAnthropicMessages(
          messages.filter((m) => m.role !== "system") as Array<{ role: string; content: unknown; tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>; tool_call_id?: string }>
        );
        while (rawChatMessages.length > 0 && rawChatMessages[rawChatMessages.length - 1].role === "assistant") {
          rawChatMessages.pop();
        }
        const chatMessages = rawChatMessages;

        const anthropicTools = body.tools ? (body.tools as Array<{ type: string; function: { name: string; description?: string; parameters?: unknown } }>)
          .filter((t) => t.type === "function")
          .map((t) => ({
            name: t.function.name,
            description: t.function.description ?? "",
            input_schema: (t.function.parameters ?? { type: "object", properties: {} }) as Anthropic.Tool["input_schema"],
          })) : undefined;

        const anthropicStream = anthropic.messages.stream({
          model: rawModel,
          max_tokens: body.max_completion_tokens ?? body.max_tokens ?? 8192,
          ...(systemMessages ? { system: systemMessages } : {}),
          messages: chatMessages,
          ...(anthropicTools ? { tools: anthropicTools } : {}),
          ...(body.temperature !== undefined ? { temperature: body.temperature } : {}),
          ...(body.top_p !== undefined ? { top_p: body.top_p } : {}),
        });

        const requestId = `chatcmpl-${Date.now()}`;
        let inputTokens = 0;
        let outputTokens = 0;
        let sentRole = false;
        const toolCallAccum: Record<number, { id: string; name: string; args: string }> = {};

        for await (const event of anthropicStream) {
          if (event.type === "message_start" && event.message.usage) {
            inputTokens = event.message.usage.input_tokens;
          } else if (event.type === "content_block_start") {
            if (event.content_block.type === "tool_use") {
              const idx = event.index;
              toolCallAccum[idx] = { id: event.content_block.id, name: event.content_block.name, args: "" };
              const delta: Record<string, unknown> = {};
              if (!sentRole) { delta.role = "assistant"; sentRole = true; }
              delta.tool_calls = [{ index: idx, id: event.content_block.id, type: "function", function: { name: event.content_block.name, arguments: "" } }];
              res.write(`data: ${JSON.stringify({ id: requestId, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: rawModel, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
              (res as unknown as { flush?: () => void }).flush?.();
            } else if (event.content_block.type === "text" && !sentRole) {
              sentRole = true;
              res.write(`data: ${JSON.stringify({ id: requestId, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: rawModel, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] })}\n\n`);
              (res as unknown as { flush?: () => void }).flush?.();
            }
          } else if (event.type === "content_block_delta") {
            if (event.delta.type === "text_delta") {
              res.write(`data: ${JSON.stringify({ id: requestId, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: rawModel, choices: [{ index: 0, delta: { content: event.delta.text }, finish_reason: null }] })}\n\n`);
              (res as unknown as { flush?: () => void }).flush?.();
            } else if (event.delta.type === "input_json_delta") {
              const idx = event.index;
              if (toolCallAccum[idx]) toolCallAccum[idx].args += event.delta.partial_json;
              res.write(`data: ${JSON.stringify({ id: requestId, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: rawModel, choices: [{ index: 0, delta: { tool_calls: [{ index: idx, function: { arguments: event.delta.partial_json } }] }, finish_reason: null }] })}\n\n`);
              (res as unknown as { flush?: () => void }).flush?.();
            }
          } else if (event.type === "message_delta") {
            if (event.usage) outputTokens = event.usage.output_tokens;
          }
        }

        recordUsage(rawModel, inputTokens, outputTokens);
        const hasToolCalls = Object.keys(toolCallAccum).length > 0;
        const doneChunk = {
          id: requestId,
          object: "chat.completion.chunk",
          created: Math.floor(Date.now() / 1000),
          model: rawModel,
          choices: [{ index: 0, delta: {}, finish_reason: hasToolCalls ? "tool_calls" : "stop" }],
          usage: { prompt_tokens: inputTokens, completion_tokens: outputTokens, total_tokens: inputTokens + outputTokens },
        };
        res.write(`data: ${JSON.stringify(doneChunk)}\n\n`);
        res.write("data: [DONE]\n\n");
      }
    } finally {
      clearInterval(keepaliveInterval);
      res.end();
    }
  } else {
    try {
      if (isOpenRouter) {
        const or = getOpenRouterClient();
        const response = await or.chat.completions.create({
          model: openrouterModelId,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          stream: false,
          ...openaiExtra,
        });
        response.model = rawModel;
        if (response.usage) recordUsage(rawModel, response.usage.prompt_tokens, response.usage.completion_tokens);
        res.json(response);
      } else if (isOpenAI) {
        const openai = getOpenAIClient();
        const response = await openai.chat.completions.create({
          model: rawModel,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          stream: false,
          ...openaiExtra,
        });
        if (response.usage) recordUsage(rawModel, response.usage.prompt_tokens, response.usage.completion_tokens);
        res.json(response);
      } else {
        const anthropic = getAnthropicClient();

        const systemMessages = messages
          .filter((m) => m.role === "system")
          .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
          .join("\n");
        const rawChatMessages2 = convertToAnthropicMessages(
          messages.filter((m) => m.role !== "system") as Array<{ role: string; content: unknown; tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>; tool_call_id?: string }>
        );
        while (rawChatMessages2.length > 0 && rawChatMessages2[rawChatMessages2.length - 1].role === "assistant") {
          rawChatMessages2.pop();
        }
        const chatMessages = rawChatMessages2;

        const anthropicTools = body.tools ? (body.tools as Array<{ type: string; function: { name: string; description?: string; parameters?: unknown } }>)
          .filter((t) => t.type === "function")
          .map((t) => ({
            name: t.function.name,
            description: t.function.description ?? "",
            input_schema: (t.function.parameters ?? { type: "object", properties: {} }) as Anthropic.Tool["input_schema"],
          })) : undefined;

        const response = await anthropic.messages.create({
          model: rawModel,
          max_tokens: body.max_completion_tokens ?? body.max_tokens ?? 8192,
          ...(systemMessages ? { system: systemMessages } : {}),
          messages: chatMessages,
          ...(anthropicTools ? { tools: anthropicTools } : {}),
          ...(body.temperature !== undefined ? { temperature: body.temperature } : {}),
          ...(body.top_p !== undefined ? { top_p: body.top_p } : {}),
        });

        const textContent = response.content.filter((b) => b.type === "text").map((b) => (b as { type: "text"; text: string }).text).join("");
        const toolUseBlocks = response.content.filter((b) => b.type === "tool_use") as Array<{ type: "tool_use"; id: string; name: string; input: unknown }>;

        const hasToolCalls = toolUseBlocks.length > 0;
        const finishReason = response.stop_reason === "tool_use" ? "tool_calls" : response.stop_reason === "end_turn" ? "stop" : response.stop_reason;

        const message: Record<string, unknown> = {
          role: "assistant",
          content: textContent || null,
        };
        if (hasToolCalls) {
          message.tool_calls = toolUseBlocks.map((b) => ({
            id: b.id,
            type: "function",
            function: {
              name: b.name,
              arguments: JSON.stringify(b.input),
            },
          }));
        }

        recordUsage(rawModel, response.usage.input_tokens, response.usage.output_tokens);
        res.json({
          id: `chatcmpl-${response.id}`,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: rawModel,
          choices: [{ index: 0, message, finish_reason: finishReason }],
          usage: {
            prompt_tokens: response.usage.input_tokens,
            completion_tokens: response.usage.output_tokens,
            total_tokens: response.usage.input_tokens + response.usage.output_tokens,
          },
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Internal server error";
      res.status(500).json({ error: { message, type: "api_error" } });
    }
  }
});

export default router;

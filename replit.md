# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Hosts an OpenAI-compatible reverse proxy API and an API portal frontend.

## Artifacts

- **API Server** (`artifacts/api-server`) — Express API at `/api` and OpenAI-compatible proxy at `/v1`
- **API Portal** (`artifacts/api-portal`) — React portal (dark theme) at `/` showing docs, models, CherryStudio guide

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **AI**: Replit AI Integrations — OpenAI (`openai` SDK) + Anthropic (`@anthropic-ai/sdk`)
- **Frontend**: React + Vite + Tailwind CSS
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Proxy API

- `GET /v1/models` — lists all 8 models (5 OpenAI, 3 Anthropic)
- `POST /v1/chat/completions` — routes by model prefix: `gpt`/`o` → OpenAI, `claude` → Anthropic
- Auth: `Authorization: Bearer <PROXY_API_KEY>` (set in Replit Secrets)
- Streaming: supports `stream: true` with SSE, keepalive every 5s
- Body limit: 50mb

## Secrets Required

- `PROXY_API_KEY` — Bearer token for proxy auth
- `SESSION_SECRET` — session signing
- `AI_INTEGRATIONS_OPENAI_API_KEY` / `AI_INTEGRATIONS_OPENAI_BASE_URL` — auto-provisioned
- `AI_INTEGRATIONS_ANTHROPIC_API_KEY` / `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` — auto-provisioned

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

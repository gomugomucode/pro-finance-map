import { ensureNeonEnvLoaded } from "./env.server";

export interface AiGatewayModelsResult {
  ok: boolean;
  status: number;
  baseUrl: string;
  enabledCount: number;
  unavailableReason?: string;
  models: Array<{ id: string; owned_by?: string; enabled?: boolean; unavailable_reason?: string }>;
  error?: string;
}

export interface AiGatewayChatResult {
  ok: boolean;
  status: number;
  model: string;
  reply?: string;
  error?: string;
  rawError?: string;
}

function getGatewayConfig() {
  ensureNeonEnvLoaded();
  const rawBaseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;
  if (!rawBaseUrl || !token) {
    throw new Error(
      "Missing NEON_AI_GATEWAY_BASE_URL or NEON_AI_GATEWAY_TOKEN environment variables.",
    );
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");
  return { baseUrl, token };
}

export async function listAiGatewayModels(): Promise<AiGatewayModelsResult> {
  const { baseUrl, token } = getGatewayConfig();
  const res = await fetch(`${baseUrl}/v1/models`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  const body = (await res.json().catch(() => ({}))) as {
    data?: Array<{ id: string; owned_by?: string; enabled?: boolean; unavailable_reason?: string }>;
    error?: { message?: string } | string;
    message?: string;
  };

  if (!res.ok) {
    const errMsg =
      typeof body.error === "string"
        ? body.error
        : body.error?.message || body.message || `AI Gateway HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      baseUrl,
      enabledCount: 0,
      models: [],
      error: errMsg,
    };
  }

  const allModels = Array.isArray(body.data) ? body.data : [];
  const enabledModels = allModels.filter((m) => m.enabled !== false);
  const firstReason = allModels.find((m) => m.unavailable_reason)?.unavailable_reason;

  return {
    ok: true,
    status: res.status,
    baseUrl,
    enabledCount: enabledModels.length,
    unavailableReason: enabledModels.length === 0 ? firstReason : undefined,
    models: allModels.map((m) => ({
      id: m.id,
      owned_by: m.owned_by,
      enabled: m.enabled,
      unavailable_reason: m.unavailable_reason,
    })),
  };
}

export async function askAiGateway(params: {
  prompt: string;
  contextSummary?: string;
  model?: string;
}): Promise<AiGatewayChatResult> {
  const { baseUrl, token } = getGatewayConfig();
  const model = params.model || "openai/gpt-4o-mini";

  const messages = [
    {
      role: "system",
      content:
        "You are KhataFlow Finance Copilot. Give concise, practical accounting and cash-flow advice based only on the user's provided summary.",
    },
    ...(params.contextSummary
      ? [{ role: "user", content: `Business ledger snapshot:\n${params.contextSummary}` }]
      : []),
    { role: "user", content: params.prompt },
  ];

  const res = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: 300,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string } | string;
    message?: string;
  };

  if (!res.ok) {
    const errMsg =
      typeof body.error === "string"
        ? body.error
        : body.error?.message || body.message || `AI Gateway HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      model,
      error: errMsg,
      rawError: JSON.stringify(body),
    };
  }

  const reply = body.choices?.[0]?.message?.content?.trim() || "";
  return {
    ok: true,
    status: res.status,
    model,
    reply,
  };
}

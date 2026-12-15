import { ensureNeonEnvLoaded } from "./env.server";

export function getNeonFunctionUrl(slug: string, pathSuffix = "/"): string {
  ensureNeonEnvLoaded();
  const branchId = process.env.NEON_BRANCH_ID;
  const suffix = process.env.NEON_FUNCTION_HOST_SUFFIX;
  if (!branchId || !suffix) {
    throw new Error("Missing NEON_BRANCH_ID or NEON_FUNCTION_HOST_SUFFIX environment variables.");
  }
  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedPath = pathSuffix.startsWith("/") ? pathSuffix : `/${pathSuffix}`;
  return `https://${branchId}-${cleanSlug}${suffix}${normalizedPath}`;
}

export async function invokeNeonFunction<T = unknown>(params: {
  slug: string;
  path?: string;
  method?: "GET" | "POST";
  bearerToken?: string | null;
  body?: unknown;
}): Promise<{ ok: boolean; status: number; url: string; data: T | string }> {
  const url = getNeonFunctionUrl(params.slug, params.path ?? "/");
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (params.bearerToken) {
    headers.Authorization = `Bearer ${params.bearerToken}`;
  }
  if (params.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url, {
    method: params.method ?? "GET",
    headers,
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
  });

  const text = await res.text();
  let parsed: T | string = text;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    // Plain text response (such as hello function)
  }

  return {
    ok: res.ok,
    status: res.status,
    url,
    data: parsed,
  };
}

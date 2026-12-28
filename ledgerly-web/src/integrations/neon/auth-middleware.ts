import { createMiddleware } from "@tanstack/react-start";

export const requireNeonAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  if (legacyNeonRetired()) throw new Error("Legacy Neon business workspace is retired.");
  const { resolveNeonSessionFromRequest } = await import("./auth.server");
  const user = await resolveNeonSessionFromRequest();
  if (!user) {
    throw new Error("UNAUTHORIZED: Sign in with Neon Auth to continue.");
  }
  return next({ context: { neonUser: user } });
});

function legacyNeonRetired(): boolean {
  return true;
}

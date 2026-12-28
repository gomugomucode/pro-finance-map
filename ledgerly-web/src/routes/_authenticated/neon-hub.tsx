import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/neon-hub")({
  beforeLoad: () => {
    throw redirect({ to: "/business", replace: true });
  },
});

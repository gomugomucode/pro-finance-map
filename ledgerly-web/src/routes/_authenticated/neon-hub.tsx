import { createFileRoute } from "@tanstack/react-router";
import { NeonWorkspacePanel } from "@/components/NeonWorkspacePanel";

export const Route = createFileRoute("/_authenticated/neon-hub")({
  component: NeonHubRoute,
});

function NeonHubRoute() {
  return <NeonWorkspacePanel />;
}

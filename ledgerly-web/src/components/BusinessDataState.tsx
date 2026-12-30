import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/ds";
import { Button } from "@/components/ui/button";

/** A failed financial read is not an empty ledger or zero balance. */
export function BusinessDataState({
  label,
  failed,
  retry,
}: {
  label: string;
  failed: boolean;
  retry: () => void;
}) {
  if (!failed) {
    return (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        Loading {label}…
      </p>
    );
  }
  return (
    <div role="alert">
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
        title={`Could not load ${label}`}
        description="Your financial records have not been changed. Check your connection and access, then retry. Incomplete balances are not displayed."
        action={
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        }
      />
    </div>
  );
}

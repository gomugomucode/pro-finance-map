import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  paid: "border-success/30 bg-success/10 text-success",
  active: "border-success/30 bg-success/10 text-success",
  delivered: "border-success/30 bg-success/10 text-success",
  in_stock: "border-success/30 bg-success/10 text-success",
  partial: "border-warning/30 bg-warning/10 text-warning",
  invited: "border-warning/30 bg-warning/10 text-warning",
  low_stock: "border-warning/30 bg-warning/10 text-warning",
  queued: "border-info/30 bg-info/10 text-info",
  unpaid: "border-destructive/30 bg-destructive/10 text-destructive",
  out_of_stock: "border-destructive/30 bg-destructive/10 text-destructive",
  cancelled: "border-destructive/30 bg-destructive/10 text-destructive",
  failed: "border-destructive/30 bg-destructive/10 text-destructive",
  returned: "border-warning/30 bg-warning/10 text-warning",
  disabled: "border-border bg-muted text-muted-foreground",
  draft: "border-border bg-muted text-muted-foreground",
  not_configured: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const key = status.toLowerCase();
  const display = label ?? status.replace(/_/g, " ");
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[11px] font-medium capitalize px-2 py-0.5 rounded-md",
        STATUS_STYLES[key] ?? "border-border bg-muted text-muted-foreground",
        className,
      )}
    >
      {display}
    </Badge>
  );
}

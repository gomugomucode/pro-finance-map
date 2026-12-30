import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface KpiCardProps {
  label: string;
  value: string;
  icon?: ReactNode;
  comparison?: string | null;
  trend?: "up" | "down" | "neutral";
  trendTone?: "positive" | "negative" | "neutral";
  loading?: boolean;
  className?: string;
}

export function KpiCard({
  label,
  value,
  icon,
  comparison,
  trend = "neutral",
  trendTone = "neutral",
  loading,
  className,
}: KpiCardProps) {
  if (loading) {
    return (
      <div className={cn("card-elevated min-w-0 p-4 space-y-3", className)}>
        <div className="flex items-center justify-between">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-7 rounded-md" />
        </div>
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-3 w-28" />
      </div>
    );
  }

  const toneClass =
    trendTone === "positive"
      ? "text-success"
      : trendTone === "negative"
        ? "text-destructive"
        : "text-muted-foreground";

  const TrendIcon = trend === "up" ? ArrowUpRight : trend === "down" ? ArrowDownRight : Minus;

  return (
    <div
      className={cn(
        "card-elevated min-w-0 p-3 sm:p-4 transition-colors hover:border-foreground/15",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground break-words">{label}</span>
        {icon && (
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border bg-muted/50 text-muted-foreground">
            {icon}
          </span>
        )}
      </div>

      <div className="mt-2.5 text-xl sm:text-2xl font-semibold tracking-tight tabular-nums leading-tight text-foreground [overflow-wrap:anywhere]">
        {value}
      </div>

      {comparison && (
        <div className={cn("mt-2 inline-flex items-center gap-1 text-xs font-medium", toneClass)}>
          <TrendIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{comparison}</span>
        </div>
      )}
    </div>
  );
}

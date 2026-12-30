import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: string; count?: number };

/** Single-selection, keyboard-operable filters that wrap instead of overflowing on phones. */
export function BusinessFilterBar<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex min-h-11 sm:min-h-9 max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === option.value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="tabular-nums text-xs">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

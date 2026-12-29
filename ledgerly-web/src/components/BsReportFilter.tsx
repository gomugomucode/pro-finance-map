import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bsDateLabel, bsFiscalToDate, bsToAd } from "@/lib/bikram-sambat";
export function BsReportFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  function apply(fn: () => { from: string; to: string }) {
    try {
      const range = fn();
      if (range.from > range.to) throw new Error("Start date must precede end date.");
      onChange(range.from, range.to);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid BS period.");
    }
  }
  return (
    <section
      className="rounded-xl border p-4 space-y-3"
      aria-label="Bikram Sambat reporting period"
    >
      <h2 className="font-medium">Nepali reporting period · वि.सं.</h2>
      <p className="text-sm text-muted-foreground">
        Civil date conversion for 2082–2083 BS; fiscal presets use Shrawan 1 and Nepal local time.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => apply(() => bsFiscalToDate())}>
          BS fiscal year to date
        </Button>
        <Button variant="outline" onClick={() => apply(() => bsFiscalToDate(new Date(), true))}>
          Previous BS fiscal year
        </Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          apply(() => ({ from: bsToAd(start), to: bsToAd(end) }));
        }}
      >
        <label className="text-sm flex-1 min-w-32">
          Start date (BS)
          <Input
            value={start}
            onChange={(e) => setStart(e.target.value)}
            placeholder="2083-04-01"
            required
          />
        </label>
        <label className="text-sm flex-1 min-w-32">
          End date (BS)
          <Input
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            placeholder="2083-09-01"
            required
          />
        </label>
        <Button type="submit">Apply BS range</Button>
      </form>
      {(from || to) && (
        <p className="text-sm">
          Selected: {bsDateLabel(from) || "Any start"} – {bsDateLabel(to) || "Any end"}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

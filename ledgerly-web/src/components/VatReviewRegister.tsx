import { useState } from "react";
import { vatRegister } from "@/lib/vat-register";
import { downloadCsvFile } from "@/lib/csv-export";
import { Button } from "@/components/ui/button";
import { formatNepaliNumber } from "@/lib/business-accounting";

type Inputs = Parameters<typeof vatRegister>;
export function VatReviewRegister({
  sales,
  purchases,
  parties,
  currency,
  canExport,
}: {
  sales: Inputs[0];
  purchases: Inputs[1];
  parties: Inputs[2];
  currency: string;
  canExport: boolean;
}) {
  const [page, setPage] = useState(0);
  let rows: ReturnType<typeof vatRegister>;
  try {
    rows = vatRegister(sales, purchases, parties);
  } catch {
    return <p role="alert">VAT register unavailable: invalid recorded document data.</p>;
  }
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 50) - 1));
  const money = (n: number) => formatNepaliNumber(n, currency);
  return (
    <section className="space-y-3 rounded-xl border p-4" aria-label="VAT review register">
      <h2 className="font-semibold">Nepal VAT review register</h2>
      <p className="text-sm text-muted-foreground">
        Draft reconciliation only, not an IRD return. PAN/VAT is the current party record, not a
        historical snapshot. Zero-tax documents require classification; purchase tax is not
        necessarily eligible for credit. Reversals remain visible for review.
      </p>
      {canExport && (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsvFile("nepal-vat-review.csv", [
              [
                "Type",
                "AD date (Nepal)",
                "BS date",
                "Document",
                "Party",
                "Current PAN/VAT",
                "Status",
                "Total",
                "Recorded VAT",
                "Total less VAT",
                "Review",
              ],
              ...rows.map((r) => [
                r.kind,
                r.ad,
                r.bs,
                r.number,
                r.party,
                r.taxId,
                r.status,
                r.total / 100,
                r.tax / 100,
                r.net / 100,
                r.review,
              ]),
            ])
          }
        >
          Export VAT review CSV
        </Button>
      )}
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Scrollable VAT document register"
      >
        <table className="w-full text-sm whitespace-nowrap text-left">
          <thead>
            <tr>
              {[
                "Type",
                "AD / BS date",
                "Document",
                "Party / current PAN",
                "Status",
                "Total",
                "Recorded VAT",
                "Total less VAT",
                "Review",
              ].map((h) => (
                <th key={h} scope="col" className="p-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(current * 50, current * 50 + 50).map((r) => (
              <tr key={r.kind + r.id} className="border-t">
                <td className="p-2">{r.kind}</td>
                <td className="p-2">
                  {r.ad}
                  <div>{r.bs}</div>
                </td>
                <td className="p-2">{r.number}</td>
                <td className="p-2">
                  {r.party || "—"}
                  <div>{r.taxId || "—"}</div>
                </td>
                <td className="p-2">{r.status}</td>
                <td className="p-2">{money(r.total)}</td>
                <td className="p-2">{money(r.tax)}</td>
                <td className="p-2">{money(r.net)}</td>
                <td className="p-2">{r.review || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={current === 0}
          onClick={() => setPage(current - 1)}
        >
          Previous
        </Button>
        <span role="status">
          {rows.length ? current * 50 + 1 : 0}–{Math.min(rows.length, (current + 1) * 50)} of{" "}
          {rows.length}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={(current + 1) * 50 >= rows.length}
          onClick={() => setPage(current + 1)}
        >
          Next
        </Button>
      </div>
    </section>
  );
}

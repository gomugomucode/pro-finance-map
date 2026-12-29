import { vatRateReview, type RateRow } from "@/lib/vat-rate-review";
import { downloadCsvFile } from "@/lib/csv-export";
import { Button } from "@/components/ui/button";
import { formatNepaliNumber } from "@/lib/business-accounting";
export function VatRateReview({
  data,
  currency,
  canExport,
}: {
  data: RateRow[];
  currency: string;
  canExport: boolean;
}) {
  let rows: ReturnType<typeof vatRateReview>;
  try {
    rows = vatRateReview(data);
  } catch {
    return <p role="alert">Rate reconciliation unavailable: invalid recorded amounts.</p>;
  }
  const money = (n: number) => formatNepaliNumber(n, currency);
  return (
    <section className="min-w-0 space-y-2" aria-label="VAT rate reconciliation">
      <h3 className="font-medium">Recorded tax-rate breakdown</h3>
      <p className="text-sm text-muted-foreground">
        Active sale and purchase lines, grouped by Nepal calendar month and recorded rate. Bases are
        after line discounts but before document discounts; zero-rate classification, document
        discounts and purchase credit require review. Not a filing return.
      </p>
      {canExport && (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsvFile("nepal-vat-rate-review.csv", [
              [
                "Period",
                "Type",
                "Rate %",
                "Line count",
                "Line base before document discount",
                "Recorded VAT",
                "Discounted documents within rate",
                "Review",
              ],
              ...rows.map((r) => [
                r.period,
                r.kind,
                r.rate / 100,
                r.lines,
                r.base / 100,
                r.tax / 100,
                r.discountDocs,
                r.rate === 0 ? "Unclassified zero tax" : "Recorded rate only",
              ]),
            ])
          }
        >
          Export rate breakdown
        </Button>
      )}
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Scrollable tax-rate reconciliation"
      >
        <table className="text-sm whitespace-nowrap text-left w-full">
          <thead>
            <tr>
              {[
                "Period",
                "Type",
                "Rate",
                "Lines",
                "Line base",
                "Recorded VAT",
                "Discount review",
              ].map((h) => (
                <th key={h} scope="col" className="p-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.period + r.kind + r.rate} className="border-t">
                <td className="p-2">{r.period}</td>
                <td className="p-2">{r.kind}</td>
                <td className="p-2">
                  {r.rate / 100}%{r.rate === 0 ? " (unclassified)" : ""}
                </td>
                <td className="p-2">{r.lines}</td>
                <td className="p-2">{money(r.base)}</td>
                <td className="p-2">{money(r.tax)}</td>
                <td className="p-2">{r.discountDocs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

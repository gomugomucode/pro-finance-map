import { useState } from "react";
import { vatTaxExceptions, type RateRow } from "@/lib/vat-rate-review";
import { vatRegister, vatMonthlyReview } from "@/lib/vat-register";
import { downloadCsvFile } from "@/lib/csv-export";
import { Button } from "@/components/ui/button";
import { formatNepaliNumber } from "@/lib/business-accounting";

type Inputs = Parameters<typeof vatRegister>;
export function VatReviewRegister({
  sales,
  purchases,
  parties,
  identities,
  rates,
  currency,
  canExport,
}: {
  sales: Inputs[0];
  purchases: Inputs[1];
  parties: Inputs[2];
  identities: Inputs[3];
  rates: RateRow[];
  currency: string;
  canExport: boolean;
}) {
  const [page, setPage] = useState(0);
  let rows: ReturnType<typeof vatRegister>;
  let months: ReturnType<typeof vatMonthlyReview>;
  let exceptions: ReturnType<typeof vatTaxExceptions>;
  try {
    rows = vatRegister(sales, purchases, parties, identities);
    months = vatMonthlyReview(rows);
    exceptions = vatTaxExceptions(rates, rows);
  } catch {
    return <p role="alert">VAT register unavailable: invalid recorded document data.</p>;
  }
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 50) - 1));
  const money = (n: number) => formatNepaliNumber(n, currency);
  return (
    <section className="space-y-3 min-w-0 rounded-xl border p-4" aria-label="VAT review register">
      <h2 className="font-semibold">Nepal VAT review register</h2>
      <p className="text-sm text-muted-foreground">
        Draft reconciliation only, not an IRD return. New documents preserve the party identity at
        posting. Older documents use current master data and are flagged as unverified. Zero-tax
        documents require classification; purchase tax is not necessarily eligible for credit.
        Reversals remain visible for review.
      </p>
      <section className="space-y-2 min-w-0" aria-label="VAT tax exceptions">
        <h3 className="font-medium">Line-to-document VAT exceptions</h3>
        {exceptions.length ? (
          <>
            <p role="alert" className="text-sm">
              Recorded line and document totals need review. Discounts, rounding, missing lines or
              reversals may explain differences; do not use these totals for filing without
              reconciliation.
            </p>
            {canExport && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsvFile("nepal-vat-exceptions.csv", [
                    [
                      "Period",
                      "Type",
                      "Documents",
                      "Lines",
                      "Document VAT",
                      "Line VAT",
                      "Difference",
                    ],
                    ...exceptions.map((r) => [
                      r.period,
                      r.kind,
                      r.documents,
                      r.lines,
                      r.documentTax / 100,
                      r.lineTax / 100,
                      (r.documentTax - r.lineTax) / 100,
                    ]),
                  ])
                }
              >
                Export exceptions
              </Button>
            )}
            <div
              className="overflow-x-auto"
              role="region"
              tabIndex={0}
              aria-label="Scrollable VAT exceptions"
            >
              <table className="w-full text-sm whitespace-nowrap text-left">
                <thead>
                  <tr>
                    {[
                      "Period",
                      "Type",
                      "Documents",
                      "Lines",
                      "Document VAT",
                      "Line VAT",
                      "Difference",
                    ].map((h) => (
                      <th key={h} scope="col" className="p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {exceptions.map((r) => (
                    <tr key={r.period + r.kind} className="border-t">
                      <td className="p-2">{r.period}</td>
                      <td className="p-2">{r.kind}</td>
                      <td className="p-2">{r.documents}</td>
                      <td className="p-2">{r.lines}</td>
                      <td className="p-2">{money(r.documentTax)}</td>
                      <td className="p-2">{money(r.lineTax)}</td>
                      <td className="p-2">{money(r.documentTax - r.lineTax)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No aggregate tax differences or missing line groups detected for this range. This is not
            a document-level or tax eligibility audit.
          </p>
        )}
      </section>
      <section className="space-y-2 min-w-0" aria-label="Monthly VAT reconciliation">
        <h3 className="font-medium">Monthly VAT reconciliation</h3>
        <p className="text-sm text-muted-foreground">
          Based on the selected report range, not necessarily complete months. Reversed records are
          excluded from totals. Purchase tax is recorded tax, not approved input credit.
        </p>
        {canExport && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              downloadCsvFile("nepal-monthly-vat-review.csv", [
                [
                  "Period",
                  "Sales gross",
                  "Recorded sales VAT",
                  "Purchases gross",
                  "Recorded purchase VAT",
                  "Active documents",
                  "Documents needing review",
                  "Excluded documents",
                ],
                ...months.map((m) => [
                  m.period,
                  m.sales / 100,
                  m.salesTax / 100,
                  m.purchases / 100,
                  m.purchaseTax / 100,
                  m.activeCount,
                  m.reviewCount,
                  m.excludedCount,
                ]),
              ])
            }
          >
            Export monthly reconciliation
          </Button>
        )}
        <div
          className="overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label="Scrollable monthly reconciliation"
        >
          <table className="w-full text-sm whitespace-nowrap text-left">
            <thead>
              <tr>
                {[
                  "Period",
                  "Sales gross",
                  "Sales VAT",
                  "Purchases gross",
                  "Purchase VAT",
                  "Active",
                  "Review",
                  "Excluded",
                ].map((h) => (
                  <th className="p-2" key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr className="border-t" key={m.period}>
                  <td className="p-2">{m.period}</td>
                  <td className="p-2">{money(m.sales)}</td>
                  <td className="p-2">{money(m.salesTax)}</td>
                  <td className="p-2">{money(m.purchases)}</td>
                  <td className="p-2">{money(m.purchaseTax)}</td>
                  <td className="p-2">{m.activeCount}</td>
                  <td className="p-2">{m.reviewCount}</td>
                  <td className="p-2">{m.excludedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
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
                "PAN/VAT",
                "Identity source",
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
                r.identitySource,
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
                "Party / PAN (source)",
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
                  <div>
                    {r.taxId || "—"} · {r.identitySource}
                  </div>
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

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useBusiness } from "@/hooks/useBusiness";
import { getSaleForPrint } from "@/lib/finance.functions";
import { buildSaleDocument, printSaleDocument, saleDocumentHeaders } from "@/lib/sale-document";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function SaleDocumentDialog({
  businessId,
  saleId,
  onClose,
  defaultLayout = "a4",
}: {
  businessId: string;
  saleId: string;
  onClose: () => void;
  defaultLayout?: "a4" | "thermal";
}) {
  const { business, settings } = useBusiness();
  const [layout, setLayout] = useState(defaultLayout);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["sale_print", businessId, saleId],
    queryFn: () => getSaleForPrint({ data: { business_id: businessId, sale_id: saleId } }),
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always",
  });
  let document: ReturnType<typeof buildSaleDocument> | null = null;
  let problem = "";
  if (query.data && business && settings && !query.isError) {
    try {
      document = buildSaleDocument(query.data, business, settings);
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{document?.title ?? "Sale document"}</DialogTitle>
          <DialogDescription>
            Print the recorded sale or save a PDF using your browser.
          </DialogDescription>
        </DialogHeader>
        {query.isFetching && (
          <p role="status" className="text-sm">
            Loading saved invoice…
          </p>
        )}
        {(query.isError || problem) && (
          <div role="alert" className="space-y-2 text-sm text-destructive">
            <p>{problem || "Unable to load this invoice. The sale is not resubmitted."}</p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {document && !query.isFetching && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={layout === "a4" ? "default" : "outline"}
                aria-pressed={layout === "a4"}
                onClick={() => setLayout("a4")}
              >
                A4 invoice
              </Button>
              <Button
                size="sm"
                variant={layout === "thermal" ? "default" : "outline"}
                aria-pressed={layout === "thermal"}
                onClick={() => setLayout("thermal")}
              >
                80 mm receipt
              </Button>
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => {
                  try {
                    printSaleDocument(document!, layout);
                    setError("");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Printer className="mr-1 h-4 w-4" />
                Print / PDF
              </Button>
            </div>
            <article
              className={`mx-auto w-full space-y-4 rounded border bg-white p-4 text-slate-900 ${layout === "thermal" ? "max-w-[320px]" : ""}`}
            >
              <div className="border-b pb-3">
                {document.business.map((line, i) => (
                  <p key={i} className={i === 0 ? "font-semibold" : "text-xs"}>
                    {line}
                  </p>
                ))}
                <h3 className="mt-2 font-semibold">
                  {document.title} · {document.number}
                </h3>
                <p className="text-xs font-semibold">{document.status}</p>
                <p className="text-xs">{document.date} (NPT)</p>
                <p className="text-xs">Customer: {document.customer}</p>
                {document.dueDate && <p className="text-xs">Due date: {document.dueDate}</p>}
              </div>
              {layout === "a4" ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        {saleDocumentHeaders.map((h) => (
                          <th key={h} className="p-1 text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {document.items.map((row, i) => (
                        <tr key={i} className="border-t">
                          {row.map((value, j) => (
                            <td key={j} className="p-1">
                              {value}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                document.items.map(([name, qty, rate, discount, tax, amount], i) => (
                  <div key={i} className="border-b border-dashed pb-2 text-xs">
                    <p className="font-semibold">{name}</p>
                    <div className="flex justify-between">
                      <span>
                        {qty} × {rate}
                      </span>
                      <span>{amount}</span>
                    </div>
                    <p>
                      Discount: {discount} · Tax: {tax}
                    </p>
                  </div>
                ))
              )}
              <div className="ml-auto max-w-xs space-y-1 text-xs">
                {document.totals.map(([label, value], i) => (
                  <div
                    key={label}
                    className={`flex justify-between gap-2 ${i === 3 ? "border-t pt-1 font-bold" : ""}`}
                  >
                    <span>{label}</span>
                    <span>{value}</span>
                  </div>
                ))}
              </div>
              {document.note && <p className="whitespace-pre-wrap text-xs">{document.note}</p>}
              {document.footer && (
                <p className="border-t pt-2 text-center text-xs">{document.footer}</p>
              )}
            </article>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

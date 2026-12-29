import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { importInventoryCsv } from "@/lib/finance.functions";
import { parseInventoryCsv, productCsvHeaders } from "@/lib/inventory-import";
import { readInventoryWorkbook } from "@/lib/inventory-workbook-browser";
import { downloadCsvFile } from "@/lib/csv-export";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function InventoryImportDialog({
  businessId,
  onClose,
}: {
  businessId: string;
  onClose: () => void;
}) {
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof parseInventoryCsv>>([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const selection = useRef(0);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => importInventoryCsv({ data: { business_id: businessId, csv } }),
    onSuccess: async ({ count }) => {
      await Promise.all(
        ["business_products", "pos_catalog", "business_dashboard", "business_reports"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key, businessId] }),
        ),
      );
      toast.success(`Imported ${count} products.`);
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Import failed."),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import product catalog</DialogTitle>
          <DialogDescription>
            Upload a CSV or Excel (.xlsx) file with up to 200 new products. Use the template
            headers, format SKU/barcodes as text, and paste values instead of formulas. Existing
            products are not overwritten.
          </DialogDescription>
        </DialogHeader>
        <Button
          variant="outline"
          onClick={() => downloadCsvFile("product-import-template.csv", [productCsvHeaders])}
        >
          Download CSV template
        </Button>
        <div className="space-y-1">
          <Label htmlFor="product-csv">Product spreadsheet</Label>
          <Input
            id="product-csv"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={mutation.isPending}
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              const current = ++selection.current;
              setReading(Boolean(file));
              setCsv("");
              setPreview([]);
              setError("");
              if (!file) return;
              try {
                const excel = /\.xlsx$/i.test(file.name);
                if (!excel && !/\.csv$/i.test(file.name))
                  throw new Error("Choose a CSV or XLSX file.");
                if (!excel && file.size > 256000) throw new Error("CSV exceeds 256 KB.");
                const text = excel ? await readInventoryWorkbook(file) : await file.text();
                if (selection.current !== current) return;
                const rows = parseInventoryCsv(text);
                setCsv(text);
                setPreview(rows);
              } catch (err) {
                if (selection.current === current) setError((err as Error).message);
              } finally {
                if (selection.current === current) setReading(false);
              }
            }}
          />
        </div>
        {reading && (
          <p role="status" className="text-sm">
            Reading spreadsheet…
          </p>
        )}
        {preview.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {preview.length} products ready – opening stock will be recorded.
            </p>
            <div className="max-h-48 overflow-auto rounded border p-2 text-sm">
              {preview.map((p) => (
                <div key={p.sku} className="flex justify-between gap-2 border-b py-1">
                  <span>
                    {p.name} · {p.sku}
                  </span>
                  <span>
                    {p.current_stock} {p.unit} · {(p.selling_price_minor / 100).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          disabled={!preview.length || mutation.isPending || reading}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? "Importing…" : "Confirm import"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

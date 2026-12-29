import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { importInventoryCsv } from "@/lib/finance.functions";
import { parseInventoryCsv, productCsvHeaders } from "@/lib/inventory-import";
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
            Upload a comma-separated UTF-8 spreadsheet with up to 200 new products. Existing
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
          <Label htmlFor="product-csv">Product CSV</Label>
          <Input
            id="product-csv"
            type="file"
            accept=".csv,text/csv"
            disabled={mutation.isPending}
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              setCsv("");
              setPreview([]);
              setError("");
              if (!file) return;
              try {
                if (file.size > 256000) throw new Error("File exceeds 256 KB.");
                const text = await file.text();
                const rows = parseInventoryCsv(text);
                setCsv(text);
                setPreview(rows);
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          />
        </div>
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
                    {p.current_stock} {p.unit}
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
        <Button disabled={!preview.length || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? "Importing…" : "Confirm import"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

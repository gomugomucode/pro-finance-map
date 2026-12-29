import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  barcodeLabelCode,
  barcodeLabelPng,
  parseLabelCount,
  type LabelProduct,
} from "@/lib/barcode-labels";
import { formatNepaliNumber } from "@/lib/business-accounting";

export function BarcodeLabelDialog({
  product,
  currency,
  onClose,
}: {
  product: LabelProduct;
  currency: string;
  onClose: () => void;
}) {
  const [count, setCount] = useState("1");
  const [layout, setLayout] = useState<"sheet" | "thermal">("sheet");
  const [label, setLabel] = useState<{ code: string; image: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      const { code, pattern } = barcodeLabelCode(product);
      setLabel({ code, image: barcodeLabelPng(pattern) });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [product]);
  const price =
    product.mrp_minor == null
      ? formatNepaliNumber(product.selling_price_minor, currency)
      : "MRP " + formatNepaliNumber(product.mrp_minor, currency);

  async function print() {
    if (!label) return;
    let copies: number;
    try {
      copies = parseLabelCount(count);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    const popup = window.open("", "_blank");
    if (!popup) {
      setError("Allow popups to open the print preview.");
      return;
    }
    popup.opener = null;
    try {
      const doc = popup.document;
      doc.title = "Product labels";
      const style = doc.createElement("style");
      style.textContent = `
        @page { size: ${layout === "thermal" ? "60mm 40mm" : "A4"}; margin: ${layout === "thermal" ? "0" : "8mm"}; }
        * { box-sizing: border-box; }
        body { margin: 0; color: #000; font: 11px Arial, sans-serif; }
        main { display: ${layout === "thermal" ? "block" : "grid"}; grid-template-columns: repeat(3, 60mm); gap: 3mm; }
        article { width: 60mm; height: 40mm; padding: 2mm; border: ${layout === "thermal" ? "0" : "1px dotted #888"}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1mm; text-align: center; break-inside: avoid; }
        article strong { max-width: 100%; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        article img { width: 56mm; height: 16mm; object-fit: fill; }
        ${layout === "thermal" ? "article:not(:last-child) { break-after: page; }" : ""}
      `;
      doc.head.append(style);
      const main = doc.createElement("main");
      const images: HTMLImageElement[] = [];
      for (let i = 0; i < copies; i++) {
        const article = doc.createElement("article");
        const name = doc.createElement("strong");
        name.textContent = product.name;
        const image = doc.createElement("img");
        image.alt = "Barcode " + label.code;
        image.src = label.image;
        images.push(image);
        const code = doc.createElement("span");
        code.textContent = label.code;
        const amount = doc.createElement("strong");
        amount.textContent = price;
        article.append(name, image, code, amount);
        main.append(article);
      }
      doc.body.append(main);
      await Promise.all(images.map((img) => img.decode()));
      popup.focus();
      popup.print();
      setError("");
    } catch {
      popup.close();
      setError("Could not prepare the labels for printing.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Print barcode labels</DialogTitle>
          <DialogDescription>Print the saved barcode or SKU and product price.</DialogDescription>
        </DialogHeader>
        {label && (
          <div className="mx-auto flex w-full max-w-[240px] flex-col items-center gap-1 rounded border bg-white p-3 text-center text-sm text-black">
            <strong className="break-all">{product.name}</strong>
            <img src={label.image} alt={"Barcode " + label.code} className="h-16 w-full" />
            <span className="break-all font-mono text-xs">{label.code}</span>
            <strong>{price}</strong>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="label-count">Copies</Label>
            <Input
              id="label-count"
              type="number"
              min="1"
              max="100"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="label-layout">Paper</Label>
            <Select value={layout} onValueChange={(v: "sheet" | "thermal") => setLayout(v)}>
              <SelectTrigger id="label-layout">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sheet">A4 sheet</SelectItem>
                <SelectItem value="thermal">60 × 40 mm</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Use actual size (100%) and disable browser headers and footers. Test a label with your
          scanner before printing a batch.
        </p>
        <Button disabled={!label} onClick={() => void print()}>
          <Printer className="mr-2 h-4 w-4" /> Print labels
        </Button>
      </DialogContent>
    </Dialog>
  );
}

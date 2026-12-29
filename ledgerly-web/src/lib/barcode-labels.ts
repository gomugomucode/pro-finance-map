import JsBarcode from "jsbarcode";
import type { ProductRecord } from "@/types/business";

export type LabelProduct = Pick<
  ProductRecord,
  "id" | "name" | "barcode" | "sku" | "selling_price_minor" | "mrp_minor"
>;

export function barcodeLabelCode(product: Pick<LabelProduct, "barcode" | "sku">) {
  const code = product.barcode?.trim() || product.sku?.trim();
  if (!code || !/^[\x20-\x7e]{1,60}$/.test(code))
    throw new Error("Set a printable ASCII barcode or SKU in the product editor.");
  const target: { encodings?: { data: string }[] } = {};
  JsBarcode(target, code, { format: "CODE128" });
  const pattern = target.encodings?.map((entry) => entry.data).join("") ?? "";
  // Preserve readable module width on the 60mm label, including quiet zones.
  if (!pattern || pattern.length > 180)
    throw new Error("This code is too long for a 60 mm label. Use a shorter barcode or SKU.");
  return { code, pattern };
}

export function parseLabelCount(value: string) {
  const count = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(count) || count < 1 || count > 100)
    throw new Error("Choose between 1 and 100 labels.");
  return count;
}

export function barcodeLabelPng(pattern: string) {
  const canvas = document.createElement("canvas");
  const scale = 4;
  const quiet = 10;
  canvas.width = (pattern.length + 2 * quiet) * scale;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Barcode rendering is not available in this browser.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "1") ctx.fillRect((i + quiet) * scale, 0, scale, canvas.height);
  }
  return canvas.toDataURL("image/png");
}

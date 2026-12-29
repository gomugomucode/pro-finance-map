import { maxWorkbookBytes, validateWorkbookArchive } from "./inventory-xlsx";

export async function readInventoryWorkbook(file: File): Promise<string> {
  if (file.size > maxWorkbookBytes) throw new Error("Excel workbook must be at most 512 KB.");
  const bytes = await file.arrayBuffer();
  validateWorkbookArchive(bytes);
  const worker = new Worker(new URL("./inventory-xlsx.worker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => finish(new Error("Excel import timed out. Use a smaller workbook.")),
      12_000,
    );
    function finish(error?: Error, csv?: string) {
      window.clearTimeout(timer);
      worker.terminate();
      if (error) reject(error);
      else resolve(csv!);
    }
    worker.onmessage = ({ data }) => {
      if (typeof data?.csv === "string") finish(undefined, data.csv);
      else
        finish(
          new Error(typeof data?.error === "string" ? data.error : "Unable to read Excel file."),
        );
    };
    worker.onerror = () => finish(new Error("Unable to read Excel file."));
    worker.postMessage(bytes, [bytes]);
  });
}

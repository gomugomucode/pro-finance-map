import { readSheet } from "read-excel-file/web-worker";
import { workbookCellsToCsv } from "./inventory-xlsx";

self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    const cells = await readSheet(data, 1, { detailed: true });
    self.postMessage({ csv: workbookCellsToCsv(cells) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "Unable to read Excel file.",
    });
  }
};

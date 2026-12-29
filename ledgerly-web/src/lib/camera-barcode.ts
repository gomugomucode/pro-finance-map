type Result = { rawValue: string; format?: string };
type Detector = { detect(source: HTMLVideoElement): Promise<Result[]> };
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

const retailFormats = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "itf",
  "qr_code",
];
export function selectBarcodeFormats(supported: readonly string[]) {
  return retailFormats.filter((format) => supported.includes(format));
}
export function singleBarcode(results: readonly Result[]) {
  const unique = new Set(
    results
      .map((r) => r.rawValue.trim())
      .filter(
        (v) =>
          v.length > 0 &&
          v.length <= 128 &&
          ![...v].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127),
      ),
  );
  return unique.size === 1 ? [...unique][0] : null;
}
export function getBarcodeDetector(): DetectorClass | undefined {
  return (globalThis as typeof globalThis & { BarcodeDetector?: DetectorClass }).BarcodeDetector;
}
export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

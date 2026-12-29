import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Package,
  Receipt,
  Store,
  Users,
} from "lucide-react";

/** Illustrative UI only: never load or display actual customer/financial records. */
export function BusinessPreview() {
  const weeklySales = [30, 54, 42, 70, 58, 84, 67];
  return (
    <figure
      aria-label="Illustrative KhataFlow dashboard, sample business data"
      className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-[0_24px_70px_-30px_rgba(15,23,42,0.45)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-700 text-white">
            <Store className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Business overview</p>
            <p className="text-xs text-slate-500">Sample shop</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          Demo data
        </span>
      </div>
      <div className="grid min-w-0 grid-cols-1 sm:grid-cols-[102px_minmax(0,1fr)]">
        <div className="hidden border-r border-slate-100 bg-slate-50 p-2.5 sm:block">
          {[
            [BarChart3, "Overview"],
            [Receipt, "Sales"],
            [Package, "Inventory"],
            [Users, "Parties"],
          ].map(([Icon, label], i) => {
            const Glyph = Icon as typeof Store;
            return (
              <div
                key={String(label)}
                className={
                  "mb-2 flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-medium " +
                  (i === 0 ? "bg-teal-100 text-teal-800" : "text-slate-500")
                }
              >
                <Glyph className="size-3 shrink-0" aria-hidden="true" />
                {String(label)}
              </div>
            );
          })}
        </div>
        <div className="min-w-0 space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Monthly sales</p>
              <p className="mt-1 text-lg font-bold tabular-nums">रू 48,250</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-teal-800">
                <ArrowUpRight className="size-3" aria-hidden="true" /> Sample income
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Outstanding dues</p>
              <p className="mt-1 text-lg font-bold tabular-nums">रू 6,840</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-amber-800">
                <ArrowDownRight className="size-3" aria-hidden="true" /> To collect
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Sales activity</p>
              <p className="text-xs text-slate-500">7 days</p>
            </div>
            <div className="mt-3 flex h-28 items-end gap-2 sm:gap-3" aria-hidden="true">
              {weeklySales.map((value, i) => (
                <div key={i} className="flex h-full min-w-0 flex-1 items-end">
                  <div
                    className="w-full rounded-t-md bg-teal-600/85"
                    style={{ height: value + "%" }}
                  />
                </div>
              ))}
            </div>
            <div
              className="mt-1 grid grid-cols-7 text-center text-[10px] text-slate-500"
              aria-hidden="true"
            >
              {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <span className="sr-only">
              Illustrative weekly sales chart, not actual financial data.
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs">
            <span className="flex items-center gap-2 font-semibold">
              <Package className="size-4 text-teal-700" aria-hidden="true" /> Inventory alerts
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-900">
              4 low-stock items
            </span>
          </div>
        </div>
      </div>
    </figure>
  );
}

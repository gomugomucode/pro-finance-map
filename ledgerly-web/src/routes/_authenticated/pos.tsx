import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { SaleDocumentDialog } from "@/components/SaleDocumentDialog";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ds";
import { useBusiness } from "@/hooks/useBusiness";
import { syncPosSale, getPosCatalog } from "@/lib/finance.functions";
import { useProfile } from "@/hooks/useProfile";
import {
  posSyncPayload,
  pendingPosKey,
  readPendingPos,
  storePendingPos,
  removePendingPos,
  type PendingPos,
} from "@/lib/pos-sync";
import { acknowledgePending } from "@/lib/pending-ack";
import { CameraBarcodeDialog } from "@/components/CameraBarcodeDialog";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { canUsePos } from "@/lib/business-workflows";
import {
  parsePosMoney,
  nextPosQuantity,
  posInvoice,
  posPaymentAccountType,
  preparePosSale,
  resolvePosScan,
  searchPosProducts,
  validatePosQuantity,
  type PosCartLine,
  type PosPaymentMethod,
  type PosProduct,
} from "@/lib/pos-checkout";

export const Route = createFileRoute("/_authenticated/pos")({ component: PosRoute });

function PosRoute() {
  const { profile } = useProfile();
  return (
    <BusinessPageShell
      title="Quick POS"
      subtitle="Scan or select products and record a sale at the counter."
      requiredPermission="sales:write"
    >
      {({ businessId, currency, can }) =>
        canUsePos(can) ? (
          profile?.id ? (
            <Register
              key={profile.id + businessId}
              userId={profile.id}
              businessId={businessId}
              currency={currency}
            />
          ) : (
            <p role="status">Checking signed-in user…</p>
          )
        ) : (
          <EmptyState
            title="Access restricted"
            description="The register requires sales, inventory and customer permissions."
          />
        )
      }
    </BusinessPageShell>
  );
}

function Register({
  businessId,
  currency,
  userId,
}: {
  businessId: string;
  currency: string;
  userId: string;
}) {
  const { settings } = useBusiness();
  const allowNegative = settings?.allow_negative_stock === true;
  const qc = useQueryClient();
  const catalog = useQuery({
    queryKey: ["pos_catalog", businessId],
    queryFn: () => getPosCatalog({ data: { business_id: businessId } }),
  });
  const [query, setQuery] = useState("");
  const scanInput = useRef<HTMLInputElement>(null);
  const checkoutHeading = useRef<HTMLHeadingElement>(null);
  const locked = useRef(false);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState<PosPaymentMethod>("cash");
  const [account, setAccount] = useState("");
  const [payMode, setPayMode] = useState<"full" | "partial">("full");
  const [partial, setPartial] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [initial] = useState(() => {
    try {
      return { pending: readPendingPos(sessionStorage, userId, businessId), error: false };
    } catch {
      return { pending: null, error: true };
    }
  });
  const [pending, setPending] = useState<PendingPos | null>(initial.pending);
  const [storageError, setStorageError] = useState(initial.error);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [cameraOpen, setCameraOpen] = useState(false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const products = useMemo(() => catalog.data?.products ?? [], [catalog.data?.products]);
  const customers = catalog.data?.customers ?? [];
  const accounts = catalog.data?.accounts ?? [];
  const filtered = useMemo(() => searchPosProducts(products, query), [products, query]);
  const totals = useMemo(() => {
    try {
      return { value: posInvoice(cart, products, allowNegative), error: "" };
    } catch (err) {
      return { value: null, error: cart.length ? (err as Error).message : "" };
    }
  }, [cart, products, allowNegative]);
  const paymentAccounts = accounts.filter((a) => a.account_type === posPaymentAccountType(method));
  let paid = 0;
  let paymentError = "";
  if (method !== "credit") {
    try {
      paid = payMode === "full" ? (totals.value?.totalMinor ?? 0) : parsePosMoney(partial);
    } catch (err) {
      paymentError = (err as Error).message;
    }
  }
  const due = (totals.value?.totalMinor ?? 0) - paid;
  if (!paymentError && totals.value && (paid < 0 || due < 0))
    paymentError = "Payment cannot exceed the total.";
  if (!paymentError && totals.value && due > 0 && !customer)
    paymentError = "Select a customer for the outstanding balance.";
  if (!paymentError && paid > 0 && !paymentAccounts.some((a) => a.id === account))
    paymentError = "Choose a payment account.";

  const blocked = submitting || Boolean(pending) || storageError;
  function changeQuantity(product: PosProduct, quantity: number) {
    if (blocked) return;
    setMessage("");
    setSaved(null);
    if (quantity === 0) {
      setCart((old) => old.filter((line) => line.productId !== product.id));
      return;
    }
    try {
      validatePosQuantity(product, quantity, allowNegative);
      setCart((old) => {
        const exists = old.some((l) => l.productId === product.id);
        if (!exists && old.length >= 250) return old;
        return exists
          ? old.map((l) => (l.productId === product.id ? { ...l, quantity } : l))
          : [...old, { productId: product.id, quantity, pricing: "retail" }];
      });
    } catch (err) {
      setMessage((err as Error).message);
    }
  }
  function add(product: PosProduct) {
    const current = cart.find((l) => l.productId === product.id)?.quantity ?? 0;
    const next = nextPosQuantity(product, current, allowNegative);
    if (next <= current) {
      setMessage(`Not enough stock for ${product.name}.`);
      return;
    }
    changeQuantity(product, next);
  }
  function scan(code = query) {
    if (blocked) return;
    try {
      const product = resolvePosScan(products, code);
      if (!product) {
        setMessage("No exact SKU or barcode match. Select from the catalog.");
        return;
      }
      add(product);
      setQuery("");
    } catch (err) {
      setMessage((err as Error).message);
    }
  }
  async function postPending(entry: PendingPos) {
    if (locked.current || !navigator.onLine) return;
    locked.current = true;
    setSubmitting(true);
    setMessage("");
    setSaved(null);
    try {
      const current = readPendingPos(sessionStorage, userId, businessId);
      if (!current || JSON.stringify(current) !== JSON.stringify(entry))
        throw new Error("Pending sale changed. Reload before syncing.");
      const attempted = { ...entry, attempted: true };
      storePendingPos(sessionStorage, attempted);
      setPending(attempted);
      const key = pendingPosKey(userId, businessId);
      const sent = sessionStorage.getItem(key);
      if (sent === null) throw new Error("Pending sale disappeared.");
      const result = await syncPosSale({
        data: {
          business_id: attempted.business_id,
          user_id: attempted.user_id,
          request_id: attempted.request_id,
          payload: attempted.payload,
        },
      });
      // Do not unlock a new sale until the acknowledged draft is removed.
      acknowledgePending(sessionStorage, key, sent, result);
      setPending(null);
      setCart([]);
      setCustomer("");
      setPartial("");
      setDueDate("");
      setPayMode("full");
      setSaved(result.id);
      setReceiptOpen(true);
      setQuery("");
      void Promise.all(
        [
          "pos_catalog",
          "business_sales",
          "business_dashboard",
          "business_products",
          "business_parties",
          "business_accounts",
          "business_reports",
        ].map((key) => qc.invalidateQueries({ queryKey: [key, businessId] })),
      );
    } catch (err) {
      setMessage(
        "Sale not confirmed. Retry this same pending request after reconnecting. " +
          (err instanceof Error ? err.message : "Check Sales history before discarding."),
      );
    } finally {
      locked.current = false;
      setSubmitting(false);
    }
  }

  async function checkout() {
    if (locked.current || blocked || !totals.value || paymentError || !catalog.data) return;
    try {
      const current = preparePosSale({
        businessId,
        cart,
        products,
        customers,
        accounts,
        allowNegativeStock: allowNegative,
        customerId: customer || null,
        paymentMethod: method,
        accountId: account || null,
        paidMinor: paid,
      });
      const payload = posSyncPayload.parse({
        party_id: current.party_id,
        account_id: current.account_id,
        paid_minor: current.paid_minor,
        payment_method: current.payment_method,
        items: current.items,
        due_date: due > 0 ? dueDate || null : null,
      });
      const entry: PendingPos = {
        business_id: businessId,
        user_id: userId,
        request_id: crypto.randomUUID(),
        queued_at: new Date().toISOString(),
        attempted: false,
        payload,
      };
      // Persist before sending. If local storage is unavailable, fail closed.
      if (readPendingPos(sessionStorage, userId, businessId))
        throw new Error("Sync the existing pending sale first.");
      storePendingPos(sessionStorage, entry);
      setPending(entry);
      setMessage("");
      if (navigator.onLine) await postPending(entry);
      else
        setMessage(
          "Saved in this browser tab. Not posted or stock-reserved. Reconnect and sync explicitly.",
        );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save pending sale.");
    }
  }

  if (catalog.isLoading && !pending && !storageError)
    return (
      <p role="status" className="rounded-xl border bg-card p-6">
        Loading register…
      </p>
    );
  if (catalog.isError && !catalog.data && !pending && !storageError)
    return (
      <EmptyState
        title="Could not load register"
        description="Check your connection and permissions, then retry."
        action={<Button onClick={() => void catalog.refetch()}>Retry</Button>}
      />
    );
  const money = (value: number) => formatNepaliNumber(value, currency);
  return (
    <div className="space-y-4">
      {saved && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"
        >
          <CheckCircle2 className="h-5 w-5 text-primary" /> Sale recorded successfully.{" "}
          <Button variant="outline" size="sm" onClick={() => setReceiptOpen(true)}>
            Print receipt
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link to="/sales">Sales history</Link>
          </Button>
        </div>
      )}
      {saved && receiptOpen && (
        <SaleDocumentDialog
          key={saved}
          businessId={businessId}
          saleId={saved}
          defaultLayout="thermal"
          onClose={() => setReceiptOpen(false)}
        />
      )}
      {message && (
        <div
          role="alert"
          className="flex gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" /> <span>{message}</span>
        </div>
      )}
      {!online && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          Offline. Only a pending sale can be saved; no invoice or payment is posted until you
          reconnect.
        </p>
      )}
      {storageError && (
        <div role="alert" className="rounded-lg border p-3 text-sm space-y-2">
          <p>
            Pending sale storage cannot be read. Check Sales history before clearing this tab's
            pending state.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              if (
                !window.confirm("Clear this unreadable pending sale? Confirm Sales history first.")
              )
                return;
              try {
                removePendingPos(sessionStorage, userId, businessId);
                setStorageError(false);
              } catch {
                setMessage("Browser storage remains unavailable.");
              }
            }}
          >
            Clear unreadable state
          </Button>
        </div>
      )}
      {pending && (
        <section
          aria-label="Pending sale"
          className="rounded-lg border border-primary/30 p-4 space-y-3"
        >
          <h2 className="font-semibold">Pending sale — not confirmed</h2>
          <p className="text-sm">
            Saved at {new Date(pending.queued_at).toLocaleString()} · {pending.payload.items.length}{" "}
            items · received {money(pending.payload.paid_minor)} (recorded only when synced).
          </p>
          <p className="text-sm text-muted-foreground">
            Keep this tab open. Prices, stock and current permissions are checked on the server.
            Retrying this request will not create a second invoice. Closing this tab may lose the
            local request.
          </p>
          <ul className="max-h-36 overflow-y-auto text-sm list-disc pl-5">
            {pending.payload.items.map((item) => (
              <li key={item.product_id}>
                {item.item_name} × {item.quantity} · {money(item.unit_price_minor)} each
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!online || submitting} onClick={() => void postPending(pending)}>
              {submitting ? "Syncing…" : "Sync pending sale"}
            </Button>
            <Button asChild variant="outline">
              <Link to="/sales">Check Sales history</Link>
            </Button>
            <Button
              variant="outline"
              disabled={submitting}
              onClick={() => {
                if (
                  pending.attempted &&
                  !window.confirm(
                    "This sale may already be posted. Confirm Sales history before discarding the local request. Discard?",
                  )
                )
                  return;
                try {
                  removePendingPos(sessionStorage, userId, businessId);
                  setPending(null);
                  setCart([]);
                  setMessage("");
                } catch {
                  setMessage("Could not remove local pending sale.");
                }
              }}
            >
              Discard local request
            </Button>
          </div>
        </section>
      )}
      {cameraOpen && (
        <CameraBarcodeDialog
          onClose={() => setCameraOpen(false)}
          onCode={(code) => {
            setCameraOpen(false);
            scan(code);
          }}
        />
      )}
      {cart.length > 0 && (
        <div className="sticky top-0 z-10 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-card p-3 shadow-sm lg:hidden">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {cart.length} product{cart.length === 1 ? "" : "s"} in cart
            </p>
            <p className="font-semibold tabular-nums [overflow-wrap:anywhere]">
              {totals.value ? money(totals.value.totalMinor) : "Check cart"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="min-h-11 shrink-0"
            onClick={() => {
              checkoutHeading.current?.focus({ preventScroll: true });
              checkoutHeading.current?.scrollIntoView({ block: "start" });
            }}
          >
            <ShoppingCart className="mr-2 h-4 w-4" aria-hidden="true" /> Checkout
          </Button>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <section className="min-w-0 space-y-4" aria-label="Product catalog">
          <div className="rounded-xl border bg-card p-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                scan();
              }}
              className="space-y-2"
            >
              <Label htmlFor="pos-search">Find an item</Label>
              <div className="flex items-center gap-2">
                <Input
                  ref={scanInput}
                  id="pos-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search product, scan barcode or enter SKU"
                  disabled={blocked}
                  autoComplete="off"
                />
                <Button type="submit" variant="secondary" disabled={blocked || !query.trim()}>
                  <ScanBarcode className="mr-1.5 h-4 w-4" /> Add
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                USB barcode scanners can enter a code and press Enter.
              </p>
            </form>
            <Button
              className="mt-2 w-full sm:w-auto"
              type="button"
              variant="outline"
              disabled={blocked}
              onClick={() => setCameraOpen(true)}
            >
              Scan with camera
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Products</h2>
            <span className="text-sm text-muted-foreground">{filtered.length} items</span>
          </div>
          {products.length >= 1000 && (
            <p className="text-sm text-muted-foreground">
              The register loaded the first 1,000 products. Use standard Sales for items outside
              this catalog.
            </p>
          )}
          {!filtered.length ? (
            <EmptyState
              icon={<Package className="h-5 w-5" />}
              title={products.length ? "No products match" : "No products yet"}
              description={
                products.length
                  ? "Try a different product name or code."
                  : "Add inventory items before using the register."
              }
              action={
                !products.length ? (
                  <Button asChild variant="outline">
                    <Link to="/inventory">View inventory</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((p) => {
                const inCart = cart.find((l) => l.productId === p.id)?.quantity ?? 0;
                const unavailable = nextPosQuantity(p, inCart, allowNegative) <= inCart;
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => add(p)}
                    disabled={blocked || unavailable}
                    className="group flex min-h-28 flex-col justify-between gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-medium text-sm break-words">{p.name}</span>
                      <Plus className="h-4 w-4 shrink-0 text-primary" />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {p.sku || p.barcode || p.unit}
                    </span>
                    <span className="flex flex-wrap items-end justify-between gap-1 text-sm">
                      <strong className="tabular-nums">{money(p.selling_price_minor)}</strong>
                      <span className="text-xs text-muted-foreground">
                        {p.track_inventory ? `${p.current_stock} ${p.unit} in stock` : "Untracked"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
        <section
          aria-label="Checkout"
          className="min-w-0 h-fit rounded-xl border bg-card lg:sticky lg:top-4"
        >
          <div className="flex items-center justify-between border-b p-4">
            <h2
              ref={checkoutHeading}
              tabIndex={-1}
              className="flex items-center gap-2 font-semibold scroll-mt-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ShoppingCart className="h-5 w-5 text-primary" /> Current sale
            </h2>
            <Button
              variant="ghost"
              size="sm"
              disabled={!cart.length || blocked}
              onClick={() => {
                setCart([]);
                setMessage("");
              }}
            >
              Clear
            </Button>
          </div>
          <div className="max-h-[42vh] overflow-y-auto divide-y">
            {!cart.length && (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Select a product to start a sale.
              </p>
            )}
            {cart.map((line) => {
              const p = products.find((item) => item.id === line.productId);
              if (!p)
                return (
                  <div
                    key={line.productId}
                    className="flex items-center justify-between p-3 text-sm"
                  >
                    Product no longer available{" "}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={blocked}
                      onClick={() =>
                        setCart((old) => old.filter((l) => l.productId !== line.productId))
                      }
                    >
                      Remove
                    </Button>
                  </div>
                );
              return (
                <div key={p.id} className="space-y-2 p-3">
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 text-sm font-medium break-words">{p.name}</span>
                    <span className="shrink-0 max-w-[50%] text-right text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">
                      {totals.value
                        ? money(
                            totals.value.lines.find((l) => l.productId === p.id)
                              ?.lineSubtotalMinor ?? 0,
                          )
                        : "—"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label={`Decrease ${p.name} quantity`}
                      disabled={blocked}
                      onClick={() => changeQuantity(p, Math.max(0, line.quantity - 1))}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <Input
                      className="w-20 h-11 sm:h-8 text-center"
                      aria-label={`Quantity of ${p.name}`}
                      type="number"
                      min="0.001"
                      step="0.001"
                      key={`${p.id}-${line.quantity}`}
                      defaultValue={line.quantity}
                      disabled={blocked}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        const v = value ? Number(value) : NaN;
                        if (Number.isFinite(v) && v > 0 && v !== line.quantity)
                          changeQuantity(p, v);
                        // Invalid edits restore the last accepted value. A valid edit remounts this input.
                        e.target.value = String(line.quantity);
                      }}
                    />
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label={`Increase ${p.name} quantity`}
                      disabled={blocked}
                      onClick={() => add(p)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                    {p.wholesale_price_minor != null && (
                      <select
                        aria-label={`Pricing for ${p.name}`}
                        value={line.pricing}
                        disabled={blocked}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                        onChange={(e) =>
                          setCart((old) =>
                            old.map((l) =>
                              l.productId === p.id
                                ? {
                                    ...l,
                                    pricing:
                                      e.target.value === "wholesale" ? "wholesale" : "retail",
                                  }
                                : l,
                            ),
                          )
                        }
                      >
                        <option value="retail">Retail</option>
                        <option value="wholesale">Wholesale</option>
                      </select>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="ml-auto h-11 w-11 sm:h-8 sm:w-8 text-destructive"
                      aria-label={`Remove ${p.name}`}
                      disabled={blocked}
                      onClick={() => changeQuantity(p, 0)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="space-y-4 border-t p-4">
            <div className="space-y-1.5">
              <Label htmlFor="pos-customer">Customer</Label>
              <select
                id="pos-customer"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                disabled={blocked}
              >
                <option value="">Walk-in customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pos-method">Payment method</Label>
              <select
                id="pos-method"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value as PosPaymentMethod);
                  setAccount("");
                }}
                disabled={blocked}
              >
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="qr_wallet">QR / Wallet</option>
                <option value="credit">Credit (no payment)</option>
              </select>
            </div>
            {method !== "credit" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="pos-account">Payment account</Label>
                  <select
                    id="pos-account"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    disabled={blocked}
                  >
                    <option value="">Choose account</option>
                    {paymentAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["full", "partial"] as const).map((mode) => (
                    <Button
                      key={mode}
                      type="button"
                      size="sm"
                      variant={payMode === mode ? "default" : "outline"}
                      aria-pressed={payMode === mode}
                      disabled={blocked}
                      onClick={() => setPayMode(mode)}
                    >
                      {mode === "full" ? "Pay in full" : "Partial payment"}
                    </Button>
                  ))}
                </div>
                {payMode === "partial" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="pos-paid">Amount received ({currency})</Label>
                    <Input
                      id="pos-paid"
                      inputMode="decimal"
                      value={partial}
                      onChange={(e) => setPartial(e.target.value)}
                      disabled={blocked}
                    />
                  </div>
                )}
              </>
            )}
            <dl className="space-y-2 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{money(totals.value?.subtotalMinor ?? 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tax</dt>
                <dd>{money(totals.value?.taxMinor ?? 0)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 text-lg font-semibold">
                <dt>Total</dt>
                <dd>{money(totals.value?.totalMinor ?? 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Balance due</dt>
                <dd>{money(Math.max(0, due))}</dd>
              </div>
            </dl>
            {due > 0 && (
              <div className="space-y-1">
                <Label htmlFor="pos-due">Payment due date (optional)</Label>
                <Input
                  id="pos-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  disabled={blocked}
                />
              </div>
            )}
            {(totals.error || (cart.length > 0 && paymentError)) && (
              <p role="status" className="text-xs text-destructive">
                {totals.error || paymentError}
              </p>
            )}
            <Button
              className="w-full h-11"
              disabled={
                blocked || !totals.value || Boolean(paymentError) || (online && catalog.isFetching)
              }
              onClick={() => void checkout()}
            >
              {submitting
                ? "Recording sale…"
                : `${online ? "Record sale" : "Save pending sale"} · ${money(totals.value?.totalMinor ?? 0)}`}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

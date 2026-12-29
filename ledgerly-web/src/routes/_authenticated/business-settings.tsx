import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getBusinessContext,
  listBusinessNotifications,
  markBusinessNotificationRead,
  seedBusinessSampleData,
  updateBusinessSettings,
} from "@/lib/finance.functions";
import { FiscalControlPanel } from "@/components/FiscalControlPanel";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Bell, Building2, FileText, Loader2, Save, ShieldCheck, Sparkles } from "lucide-react";

export const Route = createFileRoute("/_authenticated/business-settings")({
  component: BusinessSettingsRoute,
});

function BusinessSettingsRoute() {
  return (
    <BusinessPageShell
      title="Business Settings"
      subtitle="Manage business profile, currency & tax configuration, invoice defaults, and notifications."
      requiredPermission="settings:manage"
    >
      {({ businessId }) => <BusinessSettingsContent key={businessId} businessId={businessId} />}
    </BusinessPageShell>
  );
}

function BusinessSettingsContent({ businessId }: { businessId: string }) {
  const queryClient = useQueryClient();
  const ctxQuery = useQuery({
    queryKey: ["business_context", businessId],
    queryFn: () => getBusinessContext({ data: { business_id: businessId } }),
  });
  const notifQuery = useQuery({
    queryKey: ["business_notifications", businessId],
    queryFn: () => listBusinessNotifications({ data: { business_id: businessId } }),
  });

  const biz = ctxQuery.data?.business;
  const settings = ctxQuery.data?.settings;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [taxId, setTaxId] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [currency, setCurrency] = useState("NPR");
  const [taxLabel, setTaxLabel] = useState("VAT");
  const [taxPct, setTaxPct] = useState("13");
  const [invPrefix, setInvPrefix] = useState("INV-");
  const [fiscalMonth, setFiscalMonth] = useState("4");
  const [dateFormat, setDateFormat] = useState("YYYY-MM-DD");
  const [allowNegStock, setAllowNegStock] = useState(false);
  const [footerNote, setFooterNote] = useState("");

  useEffect(() => {
    if (biz && settings) {
      setName(biz.name);
      setPhone(biz.phone ?? "");
      setAddress(biz.address ?? "");
      setTaxId(biz.tax_id ?? "");
      setLogoUrl(biz.logo_url ?? "");
      setCurrency(settings.currency);
      setTaxLabel(settings.tax_label);
      setTaxPct((settings.default_tax_rate_bps / 100).toString());
      setInvPrefix(settings.invoice_prefix);
      setFiscalMonth(String(settings.fiscal_year_start_month));
      setDateFormat(settings.date_format);
      setAllowNegStock(settings.allow_negative_stock);
      setFooterNote(settings.invoice_footer_note ?? "");
    }
  }, [biz, settings]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateBusinessSettings({
        data: {
          business_id: businessId,
          name,
          phone: phone || null,
          address: address || null,
          tax_id: taxId || null,
          logo_url: logoUrl || null,
          currency,
          tax_label: taxLabel,
          default_tax_rate_bps: Math.round((Number(taxPct) || 0) * 100),
          invoice_prefix: invPrefix,
          fiscal_year_start_month: Number(fiscalMonth),
          date_format: dateFormat,
          allow_negative_stock: allowNegStock,
          invoice_footer_note: footerNote || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_context", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["my_businesses"] });
      toast.success("Business settings saved.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const seedMutation = useMutation({
    mutationFn: () => seedBusinessSampleData({ data: { business_id: businessId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      toast.success("Sample business data populated.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Seed failed"),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markBusinessNotificationRead({ data: { business_id: businessId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_notifications", businessId] });
      queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      toast.success("All notifications marked as read.");
    },
  });

  const notifications = notifQuery.data ?? [];

  return (
    <Tabs defaultValue="profile" className="space-y-6">
      <TabsList className="w-full sm:w-fit justify-start overflow-x-auto sm:flex-wrap sm:h-auto gap-1">
        <TabsTrigger value="profile" className="text-xs gap-1.5">
          <Building2 className="h-3.5 w-3.5" /> Business Profile
        </TabsTrigger>
        <TabsTrigger value="financial" className="text-xs gap-1.5">
          <FileText className="h-3.5 w-3.5" /> Financial & Invoices
        </TabsTrigger>
        <TabsTrigger value="notifications" className="text-xs gap-1.5">
          <Bell className="h-3.5 w-3.5" /> Notifications
        </TabsTrigger>
        <TabsTrigger value="preferences" className="text-xs gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" /> Preferences & Data
        </TabsTrigger>
      </TabsList>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
      >
        <TabsContent value="profile" className="mt-0">
          <div className="card-elevated p-4 sm:p-6 max-w-2xl space-y-4">
            <h2 className="section-title">Business Profile & Identity</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Business Name</Label>
                <Input required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Address</Label>
                <Input value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>PAN / VAT Registration</Label>
                <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Business Logo URL</Label>
              <Input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save Profile
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="financial" className="mt-0">
          <div className="card-elevated p-4 sm:p-6 max-w-2xl space-y-4">
            <h2 className="section-title">Currency, Tax, Fiscal Year & Invoices</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NPR">NPR (रू)</SelectItem>
                    <SelectItem value="INR">INR (₹)</SelectItem>
                    <SelectItem value="USD">USD ($)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tax Label</Label>
                <Input value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Default Tax %</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Invoice Prefix</Label>
                <Input value={invPrefix} onChange={(e) => setInvPrefix(e.target.value)} />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Financial Year Start Month</Label>
                <Select value={fiscalMonth} onValueChange={setFiscalMonth}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">January (1)</SelectItem>
                    <SelectItem value="4">April (4)</SelectItem>
                    <SelectItem value="7">July / Shrawan (7)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Date Format</Label>
                <Select value={dateFormat} onValueChange={setDateFormat}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                    <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                    <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Invoice Footer Note</Label>
              <Input value={footerNote} onChange={(e) => setFooterNote(e.target.value)} />
            </div>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save Financial Settings
            </Button>
          </div>
          {settings && (
            <div className="mt-4">
              <FiscalControlPanel
                businessId={businessId}
                startMonth={settings.fiscal_year_start_month}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="preferences" className="mt-0">
          <div className="card-elevated p-4 sm:p-6 max-w-2xl space-y-5">
            <h2 className="section-title">Inventory Rules & Sample Data</h2>
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3.5">
              <div>
                <div className="text-sm font-medium">Allow Negative Stock</div>
                <p className="text-xs text-muted-foreground">
                  Allow creating sales invoices even if item quantity drops below zero.
                </p>
              </div>
              <Switch
                className="shrink-0"
                checked={allowNegStock}
                onCheckedChange={setAllowNegStock}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saveMutation.isPending}>
                Save Preferences
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={seedMutation.isPending}
                onClick={() => seedMutation.mutate()}
              >
                <Sparkles className="mr-2 h-4 w-4 text-primary" /> Populate Sample Store Data
              </Button>
            </div>
          </div>
        </TabsContent>
      </form>

      <TabsContent value="notifications" className="mt-0 grid gap-6 lg:grid-cols-2">
        <div className="card-elevated p-4 sm:p-6 space-y-3 min-w-0">
          <h2 className="section-title">Provider Integration Status</h2>
          <p className="text-xs text-muted-foreground">
            External SMS/Email/WhatsApp dispatches require provider keys on the server; unconfigured
            channels never fake delivery.
          </p>
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 border border-border rounded-lg p-3">
              <span>In-App Alerts (Low Stock & Due Reminders)</span>
              <StatusBadge status="active" label="Active" />
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 border border-border rounded-lg p-3">
              <span>Email SMTP Gateway</span>
              <StatusBadge status="not_configured" label="Set SMTP_HOST" />
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 border border-border rounded-lg p-3">
              <span>SMS / WhatsApp API</span>
              <StatusBadge status="not_configured" label="Set API Tokens" />
            </div>
          </div>
        </div>

        <div className="card-elevated p-4 sm:p-6 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title">Notification Log</h2>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => markAllReadMutation.mutate()}
                className="min-h-11 sm:min-h-0 px-2 text-xs font-medium text-primary hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">No alerts logged yet.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {notifications.slice(0, 8).map((n: any) => (
                <div key={n.id} className="rounded-lg border border-border p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{n.title}</span>
                    <StatusBadge status={n.delivery_status} />
                  </div>
                  <p className="mt-1 text-muted-foreground">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}

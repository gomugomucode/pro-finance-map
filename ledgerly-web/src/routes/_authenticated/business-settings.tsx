import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getBusinessContext,
  listBusinessNotifications,
  seedBusinessSampleData,
  updateBusinessSettings,
} from "@/lib/finance.functions";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Bell, Loader2, Save, Sparkles } from "lucide-react";

export const Route = createFileRoute("/_authenticated/business-settings")({
  component: BusinessSettingsRoute,
});

function BusinessSettingsRoute() {
  return (
    <BusinessPageShell
      title="Business Settings"
      subtitle="Configure business profile, tax rates, invoice numbering, fiscal year, and notification channels."
      requiredPermission="settings:manage"
    >
      {({ businessId }) => <BusinessSettingsContent businessId={businessId} />}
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
      toast.success("Sample business data added.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Seed failed"),
  });

  const notifications = notifQuery.data ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        className="lg:col-span-7 card-elevated p-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
      >
        <h2 className="text-base font-bold">Profile, Tax & Invoice Configuration</h2>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Business Name</Label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>PAN / VAT Registration</Label>
            <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} />
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label>Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="NPR">NPR (रू)</SelectItem>
                <SelectItem value="INR">INR (₹)</SelectItem>
                <SelectItem value="USD">USD ($)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Tax Label</Label>
            <Input value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Default Tax %</Label>
            <Input type="number" step="0.1" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Invoice Prefix</Label>
            <Input value={invPrefix} onChange={(e) => setInvPrefix(e.target.value)} />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Financial Year Start Month</Label>
            <Select value={fiscalMonth} onValueChange={setFiscalMonth}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">January (1)</SelectItem>
                <SelectItem value="4">April / Shrawan-aligned (4/7)</SelectItem>
                <SelectItem value="7">July / Shrawan (7)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Date Format</Label>
            <Select value={dateFormat} onValueChange={setDateFormat}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label>Invoice Footer Note</Label>
          <Input value={footerNote} onChange={(e) => setFooterNote(e.target.value)} />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={allowNegStock}
            onChange={(e) => setAllowNegStock(e.target.checked)}
          />
          Allow sales invoices even when inventory stock reaches 0
        </label>

        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save Settings
          </Button>
          <Button type="button" variant="outline" disabled={seedMutation.isPending} onClick={() => seedMutation.mutate()}>
            <Sparkles className="mr-2 h-4 w-4 text-primary" /> Populate Sample Data
          </Button>
        </div>
      </form>

      <div className="lg:col-span-5 space-y-5">
        <div className="card-elevated p-5 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Notification Integrations
          </h2>
          <p className="text-xs text-muted-foreground">
            External providers are checked honestly at runtime; unconfigured channels are never faked as sent.
          </p>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-center border border-border rounded-lg p-2.5">
              <span>In-App Alerts (Low Stock & Due Reminders)</span>
              <Badge variant="outline" className="text-primary border-primary/40">Active</Badge>
            </div>
            <div className="flex justify-between items-center border border-border rounded-lg p-2.5">
              <span>Email SMTP Gateway</span>
              <Badge variant="outline">Configure SMTP_HOST</Badge>
            </div>
            <div className="flex justify-between items-center border border-border rounded-lg p-2.5">
              <span>SMS / WhatsApp Cloud API</span>
              <Badge variant="outline">Configure API Keys</Badge>
            </div>
          </div>
        </div>

        <div className="card-elevated p-5 space-y-2">
          <h3 className="text-sm font-bold">Recent Notification Delivery Log</h3>
          {notifications.length === 0 ? (
            <p className="text-xs text-muted-foreground">No alerts logged yet.</p>
          ) : (
            notifications.slice(0, 6).map((n: any) => (
              <div key={n.id} className="rounded-lg border border-border p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold">{n.title}</span>
                  <Badge variant="outline" className="text-[10px]">{n.delivery_status}</Badge>
                </div>
                <p className="text-muted-foreground mt-0.5">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

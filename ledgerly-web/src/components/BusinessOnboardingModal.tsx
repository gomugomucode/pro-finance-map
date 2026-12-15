import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createBusiness, seedBusinessSampleData } from "@/lib/finance.functions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Building2, Loader2, Sparkles } from "lucide-react";

interface BusinessOnboardingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (businessId: string) => void;
}

export function BusinessOnboardingModal({
  open,
  onOpenChange,
  onCreated,
}: BusinessOnboardingModalProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [businessType, setBusinessType] = useState("retail");
  const [currency, setCurrency] = useState("NPR");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [taxId, setTaxId] = useState("");
  const [withSampleData, setWithSampleData] = useState(true);

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await createBusiness({
        data: {
          name,
          business_type: businessType,
          currency,
          phone: phone || null,
          address: address || null,
          tax_id: taxId || null,
        },
      });
      if (withSampleData && res.id) {
        await seedBusinessSampleData({ data: { business_id: res.id } });
      }
      return res;
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["my_businesses"] });
      await queryClient.invalidateQueries({ queryKey: ["business_context"] });
      toast.success("Business workspace created!");
      onCreated?.(res.id);
      setName("");
      setPhone("");
      setAddress("");
      setTaxId("");
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create business");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" /> Set Up Your Business
          </DialogTitle>
          <DialogDescription>
            Creates isolated accounts, default categories, stock warehouse, and owner permissions.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4 mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="biz-name">Business Name *</Label>
            <Input
              id="biz-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Himalayan Traders Pvt. Ltd."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Business Type</Label>
              <Select value={businessType} onValueChange={setBusinessType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="retail">Retail / Kirana</SelectItem>
                  <SelectItem value="wholesale">Wholesale / Distributor</SelectItem>
                  <SelectItem value="services">Services / Agency</SelectItem>
                  <SelectItem value="electronics">Electronics & Mobile</SelectItem>
                  <SelectItem value="pharmacy">Pharmacy / Healthcare</SelectItem>
                </SelectContent>
              </Select>
            </div>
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="biz-phone">Phone</Label>
              <Input
                id="biz-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-tax">PAN / VAT No.</Label>
              <Input
                id="biz-tax"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="biz-addr">Address</Label>
            <Input
              id="biz-addr"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="City, Street"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/40 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={withSampleData}
              onChange={(e) => setWithSampleData(e.target.checked)}
              className="rounded border-border"
            />
            <Sparkles className="h-4 w-4 text-primary shrink-0" />
            <span>
              Populate sample customer, supplier, products, invoice & expense for quick testing
            </span>
          </label>

          <Button type="submit" disabled={createMutation.isPending} className="w-full">
            {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Create Business Workspace
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

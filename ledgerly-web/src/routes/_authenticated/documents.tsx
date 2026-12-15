import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  createBusinessDocument,
  deleteBusinessDocument,
  listBusinessDocuments,
} from "@/lib/finance.functions";
import {
  deleteNeonDocument,
  getNeonDocumentSignedUrl,
  listNeonDocuments,
  type NeonDocumentRecord,
} from "@/functions/neon";
import { PageHeader } from "@/components/ds";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { ConfirmDialog, EmptyState, StatusBadge } from "@/components/ds";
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
import {
  Eye,
  FileImage,
  FileText,
  FolderOpen,
  Loader2,
  Search,
  Trash2,
  Upload,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/documents")({
  component: DocumentsRoute,
});

function DocumentsRoute() {
  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!supabaseConfigured) {
    return <NeonDocumentsPage />;
  }
  return (
    <BusinessPageShell
      title="Documents & Receipts"
      subtitle="Upload, organize, and securely preview supplier bills, invoices, and expense receipts."
      requiredPermission="documents:manage"
    >
      {({ businessId }) => <DocumentsContent businessId={businessId} />}
    </BusinessPageShell>
  );
}

function NeonDocumentsPage() {
  const queryClient = useQueryClient();
  const [docType, setDocType] = useState<"sale" | "purchase" | "expense" | "payment" | "receipt">(
    "receipt",
  );
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [confirmDoc, setConfirmDoc] = useState<NeonDocumentRecord | null>(null);

  const { data: docs = [] } = useQuery({
    queryKey: ["neon_documents"],
    queryFn: () => listNeonDocuments(),
  });

  const deleteMutation = useMutation({
    mutationFn: (documentId: string) => deleteNeonDocument({ data: { document_id: documentId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["neon_documents"] });
      toast.success("Document deleted from Neon Object Storage.");
      setConfirmDoc(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("File exceeds 15 MB limit.");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("docType", docType);
      const res = await fetch("/api/neon/upload", { method: "POST", body: formData });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || `Upload failed (${res.status})`);
      queryClient.invalidateQueries({ queryKey: ["neon_documents"] });
      toast.success("Uploaded to Neon Object Storage (uploads)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const openPreview = async (docId: string) => {
    try {
      const { signedUrl } = await getNeonDocumentSignedUrl({ data: { document_id: docId } });
      window.open(signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate presigned URL");
    }
  };

  const filtered = docs.filter(
    (d) => !search || d.file_name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PageHeader
        title="Documents & Receipts (Neon Object Storage)"
        subtitle="Stored privately in the branch-scoped uploads S3 bucket with presigned downloads."
      />
      <div className="card-elevated p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 w-full sm:w-64">
          <Label>Document Category</Label>
          <Select value={docType} onValueChange={(v) => setDocType(v as typeof docType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="receipt">Expense Receipt</SelectItem>
              <SelectItem value="sale">Sales Invoice</SelectItem>
              <SelectItem value="purchase">Supplier Bill</SelectItem>
              <SelectItem value="payment">Payment Slip</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label className="inline-flex min-h-11 sm:min-h-0 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground cursor-pointer hover:bg-primary/90">
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          <span>{uploading ? "Uploading..." : "Upload File (max 15 MB)"}</span>
          <input
            type="file"
            className="hidden"
            onChange={handleUpload}
            disabled={uploading}
            accept="image/*,application/pdf,.csv,.txt"
          />
        </label>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search files..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title="No documents stored"
          description="Upload receipts or supplier bills to persist them in Neon Object Storage and Lakebase Postgres."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((d) => (
            <div key={d.id} className="card-elevated p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="rounded-lg bg-muted p-2 shrink-0">
                  {d.content_type.startsWith("image/") ? (
                    <FileImage className="h-5 w-5 text-primary" />
                  ) : (
                    <FileText className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{d.file_name}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status="draft" label={d.doc_type} />
                    <span className="text-[11px] text-muted-foreground">
                      {Math.max(1, Math.round(d.size_bytes / 1024))} KB
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-11 w-11 sm:h-8 sm:w-8"
                  onClick={() => openPreview(d.id)}
                  title="Preview presigned URL"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-11 w-11 sm:h-8 sm:w-8 text-destructive"
                  onClick={() => setConfirmDoc(d)}
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDoc)}
        onOpenChange={(open) => !open && setConfirmDoc(null)}
        title="Delete Document"
        description={`Permanently delete "${confirmDoc?.file_name}" from Neon Object Storage?`}
        confirmLabel="Delete"
        onConfirm={() => {
          if (confirmDoc) deleteMutation.mutate(confirmDoc.id);
        }}
      />
    </div>
  );
}

function DocumentsContent({ businessId }: { businessId: string }) {
  const queryClient = useQueryClient();
  const [entityType, setEntityType] = useState<
    "sale" | "purchase" | "expense" | "payment" | "general"
  >("general");
  const [filterType, setFilterType] = useState("all");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [confirmDoc, setConfirmDoc] = useState<any | null>(null);

  const { data: docs = [] } = useQuery({
    queryKey: ["business_documents", businessId],
    queryFn: () => listBusinessDocuments({ data: { business_id: businessId } }),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: {
      file_name: string;
      storage_path: string;
      mime_type: string;
      size_bytes: number;
    }) =>
      createBusinessDocument({
        data: {
          business_id: businessId,
          entity_type: entityType,
          ...payload,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_documents", businessId] });
      toast.success("Document uploaded & indexed.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to index document"),
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) =>
      deleteBusinessDocument({ data: { business_id: businessId, document_id: docId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_documents", businessId] });
      toast.success("Document removed.");
      setConfirmDoc(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("File exceeds 15 MB limit.");
      return;
    }

    setUploading(true);
    try {
      const storagePath = `business/${businessId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await supabase.storage.from("receipts").upload(storagePath, file, {
        contentType: file.type || "application/octet-stream",
      });
      if (error) throw error;

      await saveMutation.mutateAsync({
        file_name: file.name,
        storage_path: storagePath,
        mime_type: file.type || "application/octet-stream",
        size_bytes: file.size,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const openPreview = async (path: string) => {
    const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not generate signed preview URL");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const filteredDocs = docs.filter((d: any) => {
    const matchType = filterType === "all" || d.entity_type === filterType;
    const matchSearch = !search || d.file_name.toLowerCase().includes(search.toLowerCase());
    return matchType && matchSearch;
  });

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="card-elevated p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 w-full sm:w-64">
          <Label>Document Category</Label>
          <Select value={entityType} onValueChange={(v: typeof entityType) => setEntityType(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="general">General Business Doc</SelectItem>
              <SelectItem value="sale">Sales Invoice</SelectItem>
              <SelectItem value="purchase">Supplier Bill</SelectItem>
              <SelectItem value="expense">Expense Receipt</SelectItem>
              <SelectItem value="payment">Payment Slip</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <label className="inline-flex min-h-11 sm:min-h-0 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground cursor-pointer hover:opacity-95 transition">
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          <span>{uploading ? "Uploading..." : "Upload Bill / Receipt"}</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search file name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 text-sm bg-card"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {["all", "general", "sale", "purchase", "expense", "payment"].map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filterType === f ? "default" : "outline"}
              onClick={() => setFilterType(f)}
              className="capitalize text-xs h-11 sm:h-8"
            >
              {f}
            </Button>
          ))}
        </div>
      </div>

      {/* Document Grid */}
      {filteredDocs.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title="No documents found"
          description="Upload scanned bills, invoices, or expense receipts to keep business records organized."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredDocs.map((d: any) => {
            const isImage = (d.mime_type || "").startsWith("image/");
            return (
              <div key={d.id} className="card-elevated p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-primary">
                    {isImage ? <FileImage className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{d.file_name}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <StatusBadge status="draft" label={d.entity_type} />
                      <span className="text-[11px] text-muted-foreground">
                        {(d.size_bytes / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    onClick={() => openPreview(d.storage_path)}
                    title="Preview"
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    onClick={() => setConfirmDoc(d)}
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDoc)}
        onOpenChange={(o) => !o && setConfirmDoc(null)}
        title="Delete Document?"
        description={`Permanently delete "${confirmDoc?.file_name}" from storage?`}
        confirmLabel="Delete File"
        onConfirm={() => confirmDoc && deleteMutation.mutate(confirmDoc.id)}
      />
    </div>
  );
}

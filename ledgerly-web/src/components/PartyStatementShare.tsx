import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createStatementShare,
  listStatementShares,
  revokeStatementShare,
} from "@/functions/statement-share";
import { createShareToken } from "@/lib/statement-share";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function PartyStatementShare({
  businessId,
  partyId,
}: {
  businessId: string;
  partyId: string;
}) {
  const [days, setDays] = useState<1 | 3 | 7>(3);
  const [link, setLink] = useState("");
  const cache = useQueryClient();
  const scope = { business_id: businessId, party_id: partyId };
  const key = ["party-statement-shares", businessId, partyId];
  const shares = useQuery({ queryKey: key, queryFn: () => listStatementShares({ data: scope }) });
  const create = useMutation({
    mutationFn: async () => {
      const { token, hash } = await createShareToken();
      await createStatementShare({ data: { ...scope, hash, days } });
      setLink(`${window.location.origin}/ledger-share#${token}`);
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: key });
    },
    onError: (error) => toast.error(error.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeStatementShare({ data: { ...scope, id } }),
    onSuccess: () => {
      setLink("");
      void cache.invalidateQueries({ queryKey: key });
      toast.success("Link revoked.");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <section className="no-print rounded-xl border border-border p-4 space-y-3">
      <h3 className="font-semibold text-sm">Share statement privately</h3>
      <p className="text-xs text-muted-foreground">
        Anyone with the link can see this party's financial snapshot until it expires. No contact
        details or private notes are included. The snapshot does not update. Share only with the
        intended recipient.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs" htmlFor="share-expiry">
          Expires in
        </label>
        <select
          id="share-expiry"
          className="rounded-md border bg-background p-2 text-sm"
          value={days}
          onChange={(e) => setDays(Number(e.target.value) as 1 | 3 | 7)}
        >
          <option value={1}>1 day</option>
          <option value={3}>3 days</option>
          <option value={7}>7 days</option>
        </select>
        <Button
          size="sm"
          disabled={create.isPending || shares.isError || shares.isLoading}
          onClick={() => {
            if (
              window.confirm(
                "Create a link that anyone holding it can use to view this party's financial statement?",
              )
            ) {
              setLink("");
              create.mutate();
            }
          }}
        >
          Create link
        </Button>
      </div>
      {link && (
        <div className="space-y-1">
          <div className="flex gap-2">
            <Input
              aria-label="Statement share link"
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  toast.success("Link copied.");
                } catch {
                  toast.error("Select and copy the link manually.");
                }
              }}
            >
              Copy
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Copy now. For security, the link cannot be retrieved later.
          </p>
        </div>
      )}
      {shares.isError ? (
        <p role="alert" className="text-xs text-destructive">
          Unable to load shares. Apply the statement sharing database migration or retry.{" "}
          <button className="underline" onClick={() => shares.refetch()}>
            Retry
          </button>
        </p>
      ) : (
        <ul className="space-y-2">
          {shares.data?.map((share) => (
            <li key={share.id} className="flex items-center justify-between gap-2 text-xs">
              <span>
                Created {new Date(share.created_at).toLocaleString()} · Expires{" "}
                {new Date(share.expires_at).toLocaleString()}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={revoke.isPending}
                onClick={() => {
                  if (window.confirm("Revoke this statement link immediately?"))
                    revoke.mutate(share.id);
                }}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

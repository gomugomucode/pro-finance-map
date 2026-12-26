import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

type Business = { id: string; name: string };
type Row = { id: string; name?: string; invoice_number?: string; bill_number?: string; status?: string; current_stock?: number; unit?: string; current_balance_minor?: number; total_minor?: number };
type Module = "inventory" | "parties" | "sales" | "purchases";
const modules: Record<Module, { title: string; table: string; fields: string; order: string; permission: string }> = {
  inventory: { title: "Inventory · मौज्दात", table: "products", fields: "id,name,current_stock,unit", order: "name", permission: "inventory:read" },
  parties: { title: "Parties · खाता", table: "parties", fields: "id,name,current_balance_minor", order: "name", permission: "parties:read" },
  sales: { title: "Sales · बिक्री", table: "sales", fields: "id,invoice_number,status,total_minor", order: "issued_at", permission: "sales:read" },
  purchases: { title: "Purchases · खरिद", table: "purchases", fields: "id,bill_number,status,total_minor", order: "billed_at", permission: "purchases:read" },
};
// V7 business tables are not present in the generated mobile Database type yet.
// Use the same authenticated client; RLS and the permission RPC enforce access.
const db = supabase as unknown as import("@supabase/supabase-js").SupabaseClient;

export default function BusinessScreen() {
  const [selected, setSelected] = useState("");
  const [module, setModule] = useState<Module>("inventory");
  const session = useQuery({
    queryKey: ["business-session"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user?.id ?? null;
    },
    staleTime: 0,
  });
  const businesses = useQuery({
    queryKey: ["native-businesses", session.data],
    enabled: Boolean(session.data),
    queryFn: async () => {
      const { data, error } = await db.from("businesses").select("id,name").order("name");
      if (error) throw error;
      return (data ?? []) as Business[];
    },
  });
  const active = businesses.data?.find((b) => b.id === selected) ?? businesses.data?.[0];
  const spec = modules[module];
  const listing = useQuery({
    queryKey: ["native-business-module", session.data, active?.id, module],
    enabled: Boolean(session.data && active),
    queryFn: async () => {
      if (!active) throw new Error("Choose a business.");
      const access = await db.rpc("has_business_permission", { _business_id: active.id, _perm: spec.permission });
      if (access.error || !access.data) throw new Error("You do not have access to this module.");
      const settings = await db.from("business_settings").select("currency").eq("business_id", active.id).single();
      if (settings.error) throw settings.error;
      let query = db.from(spec.table).select(spec.fields).eq("business_id", active.id);
      if (module === "inventory" || module === "parties") query = query.eq("is_archived", false);
      const { data, error } = await query.order(spec.order, { ascending: module === "inventory" || module === "parties" }).limit(50);
      if (error) throw error;
      return { rows: (data ?? []) as unknown as Row[], currency: String(settings.data.currency) };
    },
  });
  const money = (minor: number) => new Intl.NumberFormat("en-IN", {
    style: "currency", currency: listing.data?.currency ?? "NPR",
  }).format(minor / 100);
  const refresh = async () => {
    await businesses.refetch();
    if (active) await listing.refetch();
  };

  return <SafeAreaView style={styles.container}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Ledgerly Business</Text>
      <Text style={styles.muted}>Your business records · Read-only</Text>
      {session.isLoading || businesses.isLoading ? <ActivityIndicator color="#60A5FA" /> : null}
      {session.isError || businesses.isError ? <Text style={styles.error}>Unable to load businesses. Check your connection and session.</Text> : null}
      {businesses.isSuccess && !active ? <Text style={styles.muted}>No accessible businesses. Create or join one in Ledgerly Web.</Text> : null}
      <View style={styles.options}>
        {businesses.data?.map((b) => <Pressable key={b.id} onPress={() => setSelected(b.id)}
          accessibilityRole="button" accessibilityState={{ selected: b.id === active?.id }}
          style={[styles.option, b.id === active?.id && styles.active]}><Text style={styles.label}>{b.name}</Text></Pressable>)}
      </View>
      {active ? <>
        <View style={styles.options}>{(Object.keys(modules) as Module[]).map((key) =>
          <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: module === key }}
            style={[styles.option, module === key && styles.active]} onPress={() => setModule(key)}><Text style={styles.label}>{modules[key].title}</Text></Pressable>
        )}</View>
        <View style={styles.header}><Text style={styles.headingSmall}>{spec.title}</Text>
          <Pressable accessibilityRole="button" onPress={refresh}><Text style={styles.link}>Refresh</Text></Pressable></View>
        {listing.isFetching && <ActivityIndicator color="#60A5FA" />}
        {listing.isError ? <Text style={styles.error}>Unable to view records. Check access or connection.</Text> : listing.data?.rows.map((row) =>
          <View key={row.id} style={styles.record}>
            <Text style={styles.label}>{row.name ?? row.invoice_number ?? row.bill_number}</Text>
            <Text style={styles.muted}>{module === "inventory" ? `${row.current_stock} ${row.unit}` :
              module === "parties" ? money(Number(row.current_balance_minor)) : `${money(Number(row.total_minor))} · ${row.status}`}</Text>
          </View>
        )}
        {listing.isSuccess && listing.data.rows.length === 0 && <Text style={styles.muted}>No records yet.</Text>}
        {listing.isSuccess && listing.data.rows.length === 50 && <Text style={styles.muted}>Showing first 50 records. View all records in Ledgerly Web.</Text>}
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B0F14" },
  content: { padding: 18, gap: 14 },
  heading: { color: "#F8FAFC", fontSize: 25, fontWeight: "700" },
  headingSmall: { color: "#F8FAFC", fontSize: 17, fontWeight: "600" },
  muted: { color: "#94A3B8", fontSize: 14 },
  error: { color: "#FCA5A5", fontSize: 14 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { padding: 12, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: "#334155" },
  active: { backgroundColor: "#1E40AF", borderColor: "#60A5FA" },
  label: { color: "#F8FAFC", fontWeight: "600", fontSize: 15 },
  record: { padding: 14, borderRadius: 12, backgroundColor: "#131C29", gap: 6 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { color: "#93C5FD", padding: 10, fontWeight: "600" },
});

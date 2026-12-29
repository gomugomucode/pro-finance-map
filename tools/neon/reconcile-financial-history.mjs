// Read-only comparison of the current legacy financial tables. Do not log fingerprints
// or rows; the caller reports only relation names, row counts and equality.
export const financialRelations = Object.freeze([
 "accounts", "categories", "currencies", "merchants", "profiles", "transactions",
]);

export function financialFingerprintQuery(target = false) {
 return financialRelations.map(name => {
   const mapped = target && name !== "currencies";
   const row = mapped
    ? "case when m.source_user_id is null then jsonb_build_object('__unmapped_user__',true) else jsonb_set(to_jsonb(t),'{user_id}',to_jsonb(m.source_user_id)) end"
    : "to_jsonb(t)";
   const join = mapped
    ? "left join ledgerly_migration_private.user_mapping m on m.neon_user_id::text=t.user_id::text"
    : "";
   return `select '${name}' relation,count(*)::text n,
     encode(sha256(convert_to(coalesce(string_agg(j::text,E'\\n' order by j::text collate "C"),''),'UTF8')),'hex') fingerprint
     from (select ${row} j from public."${name}" t ${join}) records`;
 }).join(" union all ");
}

export function verifyFinancialHistory(source, target, sourceCounts, targetCounts) {
 const valid = row => row && typeof row.n === "string" && /^\d+$/.test(row.n)
  && typeof row.fingerprint === "string" && /^[a-f0-9]{64}$/.test(row.fingerprint);
 const same = (a,b) => valid(a) && valid(b) && a.n === b.n && a.fingerprint === b.fingerprint;
 const checked = financialRelations.map(relation => {
   const a=source.filter(r=>r.relation===relation), b=target.filter(r=>r.relation===relation);
   return {relation, rows:sourceCounts[relation]??null,
    matches:a.length===1 && b.length===1 && same(a[0],b[0]) &&
     a[0].n===sourceCounts[relation] && b[0].n===targetCounts[relation]};
 });
 // Fail closed on a nonempty source relation that the verifier doesn't understand.
 // The dedicated audit history verifier handles audit_logs separately.
 const unsupported = Object.keys(sourceCounts).filter(n=>n!=="audit_logs" &&
  !financialRelations.includes(n) && sourceCounts[n]!=="0").sort();
 return {checked,unsupported,reconciled:checked.every(r=>r.matches)&&unsupported.length===0};
}

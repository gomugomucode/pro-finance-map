// One business per process. Default is inert; requires a dedicated restricted database role.
import pg from "pg";
import { pathToFileURL } from "node:url";

export function config(env) {
  if (env.REMINDER_SEND_ENABLED !== "true") return null;
  const { REMINDER_DATABASE_URL: database, REMINDER_BUSINESS_ID: business,
    TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token,
    TWILIO_SMS_FROM: sms, TWILIO_WHATSAPP_FROM: whatsapp, TWILIO_WHATSAPP_CONTENT_SID: content } = env;
  const phone = /^\+[1-9]\d{7,14}$/;
  if (!database || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(business || "") ||
      !/^AC[0-9a-f]{32}$/i.test(account || "") || !token || (!sms && !whatsapp) ||
      (sms && !phone.test(sms)) || (whatsapp && (!phone.test(whatsapp) || !/^HX[0-9a-f]{32}$/i.test(content || ""))))
    throw new Error("Incomplete reminder configuration");
  if (!["postgres:", "postgresql:"].includes(new URL(database).protocol)) throw new Error("Invalid worker database URL");
  return { database,business,account,token,sms,whatsapp,content,channels:[...(sms ? ["sms"] : []),...(whatsapp ? ["whatsapp"] : [])] };
}
export async function sendReminder(cfg, claim, fetcher = fetch) {
  if (!/^\+[1-9]\d{7,14}$/.test(claim.phone) || !cfg.channels.includes(claim.channel)) return { status:"uncertain", sid:null };
  const business = claim.business_name.replace(/[\r\n\t]/g," ").slice(0,80);
  const fields = new URLSearchParams(claim.channel === "sms" ?
    { To:claim.phone, From:cfg.sms, Body:`Payment reminder from ${business}. Please contact your business directly for details.` } :
    { To:"whatsapp:"+claim.phone, From:"whatsapp:"+cfg.whatsapp, ContentSid:cfg.content, ContentVariables:JSON.stringify({"1":business}) });
  try {
    const response=await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${cfg.account}/Messages.json`,{
      method:"POST", redirect:"error", signal:AbortSignal.timeout(15000),
      headers:{ Authorization:"Basic "+Buffer.from(cfg.account+":"+cfg.token).toString("base64"), "Content-Type":"application/x-www-form-urlencoded" },
      body:fields,
    });
    if (!response.ok) return {status:"uncertain",sid:null};
    const result=await response.json();
    if (!/^(SM|MM)[0-9a-f]{32}$/i.test(result.sid || "")) return {status:"uncertain",sid:null};
    return {status:"accepted",sid:result.sid};
  } catch { return {status:"uncertain",sid:null}; }
}
export async function run(env = process.env) {
  const cfg=config(env);
  if (!cfg) return { enabled:false, claimed:0 };
  const db=new pg.Client({connectionString:cfg.database,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:10000,statement_timeout:15000});
  await db.connect();
  try {
    const {rows}=await db.query("select * from public.claim_external_reminders($1,$2,$3)",[cfg.business,cfg.channels,10]);
    for (const claim of rows) {
      const {rows:current}=await db.query("select * from public.read_external_reminder_claim($1,$2)",[cfg.business,claim.id]);
      const result=current.length===1 ? await sendReminder(cfg,current[0]) : {status:"uncertain",sid:null};
      await db.query("select public.finish_external_reminder($1,$2,$3,$4)",[cfg.business,claim.id,result.status,result.sid]);
    }
    return {enabled:true,claimed:rows.length};
  } finally { await db.end(); }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { console.log(await run()); } catch { console.error("Reminder worker failed; reconcile claim states before retrying."); process.exitCode=1; }
}

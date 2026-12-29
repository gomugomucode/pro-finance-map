import assert from "node:assert/strict";
import { config,sendReminder,run } from "./worker.mjs";
assert.deepEqual(await run({}),{enabled:false,claimed:0});
assert.throws(()=>config({REMINDER_SEND_ENABLED:"true"}));
const cfg=config({REMINDER_SEND_ENABLED:"true", REMINDER_DATABASE_URL:"postgresql://localhost/test", REMINDER_BUSINESS_ID:"00000000-0000-4000-8000-000000000001", TWILIO_ACCOUNT_SID:"AC"+"1".repeat(32), TWILIO_AUTH_TOKEN:"fixture", TWILIO_SMS_FROM:"+15555550123", TWILIO_WHATSAPP_FROM:"+15555550123", TWILIO_WHATSAPP_CONTENT_SID:"HX"+"2".repeat(32)});
for (const channel of ["sms","whatsapp"]) {
 const result=await sendReminder(cfg,{channel,phone:"+9779800000000",business_name:"Fixture"},async (url,opts)=>{
   assert.match(url,/^https:\/\/api\.twilio\.com\//);
   assert.equal(opts.body.get("To"),(channel==="sms"?"":"whatsapp:")+"+9779800000000");
   assert.equal(opts.body.has(channel==="sms"?"Body":"ContentSid"),true);
   return {ok:true,json:async()=>({sid:"SM"+"3".repeat(32)})};
 });
 assert.equal(result.status,"accepted");
}
assert.equal((await sendReminder(cfg,{channel:"sms",phone:"+9779800000000",business_name:"Fixture"},async()=>{throw new Error("timeout")})).status,"uncertain");
console.log("PASS: worker disabled by default, validates config, mock SMS/WhatsApp and uncertain result");

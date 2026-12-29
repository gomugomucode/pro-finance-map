import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const handlers={}, stored=new Map(), fetched=[];
const cache={put:async(k,v)=>stored.set(k,v),match:async k=>stored.get(k)};
let online=true;
const scope={self:{location:{origin:"https://fixture.test"},addEventListener:(k,f)=>handlers[k]=f,clients:{claim:async()=>{}}},
 caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},
 fetch:async (request,opts)=>{fetched.push({request,opts});if(!online)throw Error("offline");return {ok:true,type:"basic",request};},URL};
vm.runInNewContext(readFileSync("ledgerly-web/public/sw.js","utf8"),scope);
let done;handlers.install({waitUntil:p=>done=p});await done;
assert.deepEqual([...stored.keys()].sort(),["/offline.html","/offline.css","/offline.js","/logo.png","/icon-192.png","/icon-512.png","/manifest.webmanifest"].sort());
assert.ok(fetched.every(x=>x.opts.credentials==="omit"&&x.opts.redirect==="error"));
function dispatch(path,method="GET",mode="navigate"){let p;handlers.fetch({request:{method,mode,url:new URL(path,scope.self.location.origin).href},respondWith:v=>p=v});return p;}
assert.ok(await dispatch("/expenses"));
online=false;
assert.equal((await dispatch("/expenses?create=true")).request,"/offline.html");
for(const path of ["/api","/api/auth/token","/auth","/neon-review","/ledger-share?token=secret","/expenses?token=secret","https://another.test/api"])
  assert.equal(dispatch(path),undefined);
assert.equal(dispatch("/expenses","POST"),undefined);
assert.equal(dispatch("/assets/private.js","GET","cors"),undefined);
assert.equal(stored.size,7);
console.log("PASS public-only PWA cache, offline fallback, sensitive URLs and writes bypassed");

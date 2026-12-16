// STORE Managed Payments checkout sandbox. Never deploy with live keys or a master R2 binding.
// Test receipts only; no actual audio delivery, no public endpoint until configured.
// Production requires signed webhook, durable idempotent order ledger, tax/rights review,
// expiring download grants, refunds/revocations, rate limits and approval.
const CATALOG = Object.freeze({
  "amsterdam:mp3": {
    "title": "AMSTERDAM",
    "format": "mp3",
    "cents": 149
  },
  "amsterdam:wav": {
    "title": "AMSTERDAM",
    "format": "wav",
    "cents": 299
  },
  "blasted:mp3": {
    "title": "BLASTED",
    "format": "mp3",
    "cents": 149
  },
  "blasted:wav": {
    "title": "BLASTED",
    "format": "wav",
    "cents": 299
  },
  "inmyveins:mp3": {
    "title": "IN MY VEINS",
    "format": "mp3",
    "cents": 149
  },
  "inmyveins:wav": {
    "title": "IN MY VEINS",
    "format": "wav",
    "cents": 299
  },
  "wideopen:mp3": {
    "title": "WIDE OPEN",
    "format": "mp3",
    "cents": 149
  },
  "wideopen:wav": {
    "title": "WIDE OPEN",
    "format": "wav",
    "cents": 299
  }
});
function validateCart(skus){if(!Array.isArray(skus)||skus.length<1||skus.length>8||new Set(skus).size!==skus.length||skus.some(s=>typeof s!=="string"||!Object.hasOwn(CATALOG,s)))throw Error("Invalid or unavailable product");return {skus:[...skus].sort(),total:skus.reduce((n,s)=>n+CATALOG[s].cents,0)}}
function verifySession(s,cart,owner){return s?.livemode===false&&s.mode==="payment"&&s.status==="complete"&&s.payment_status==="paid"&&s.currency==="eur"&&s.managed_payments?.enabled===true&&s.amount_total===cart.total&&Number.isSafeInteger(s.amount_subtotal)&&s.amount_subtotal>=0&&s.amount_subtotal<=cart.total&&s.metadata?.purpose==="itchy-lemon-store-test"&&s.metadata?.owner===owner&&s.metadata?.skus===cart.skus.join(",")&&Number.isSafeInteger(s.created)&&Date.now()/1000-s.created>=-60&&Date.now()/1000-s.created<=86400}
const enc=new TextEncoder();
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const response=(message,status=200,extra={})=>new Response(message,{status,headers:{...headers,"Content-Type":"text/plain; charset=utf-8",...extra}});
async function stripe(env,path,body,idempotencyKey){
 const h={Authorization:"Bearer "+env.STRIPE_TEST_KEY,"Stripe-Version":"2025-03-31.basil"};
 if(body){h["Content-Type"]="application/x-www-form-urlencoded";h["Idempotency-Key"]=idempotencyKey}
 const r=await fetch("https://api.stripe.com/v1/"+path,{method:body?"POST":"GET",headers:h,body});
 if(!r.ok){
  const payload=await r.json().catch(()=>({})),e=payload?.error||{};
  const safe=(v,pattern)=>typeof v==="string"&&pattern.test(v)?v:"unknown";
  const detail={status:r.status,code:safe(e.code,/^[a-z0-9_]{1,80}$/),param:safe(e.param,/^[a-zA-Z0-9_\[\].]{1,100}$/),request:safe(r.headers.get("request-id"),/^req_[a-zA-Z0-9]{1,80}$/)};
  throw Object.assign(new Error("Stripe request failed"),{stripeDiagnostic:detail});
 }
 return r.json();
}

const escapeHtml=s=>String(s).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const euro=cents=>new Intl.NumberFormat("pt-PT",{style:"currency",currency:"EUR"}).format(cents/100);
function invoiceLinks(invoice,session){
 if(!invoice||invoice.id!==session.invoice||invoice.livemode!==false||invoice.status!=="paid"||invoice.currency!=="eur"||invoice.amount_paid!==session.amount_total)return [];
 const safe=(url,hosts)=>{try{const u=new URL(url);return u.protocol==="https:"&&hosts.includes(u.hostname)&&!u.username&&!u.password?u.href:null}catch{return null}};
 return [["View Stripe receipt",safe(invoice.hosted_invoice_url,["invoice.stripe.com","pay.stripe.com"])],["Download invoice PDF",safe(invoice.invoice_pdf,["pay.stripe.com","invoice.stripe.com"])]].filter(x=>x[1]);
}

// Sandbox delivery: browser ownership + fresh Stripe state + durable order, no master binding.
function chargeAllowsDelivery(pi,session){
 const ch=pi?.latest_charge;
 return pi?.id===session.payment_intent&&pi.livemode===false&&pi.status==="succeeded"&&pi.currency==="eur"&&pi.amount_received===session.amount_total&&ch?.paid===true&&ch.refunded===false&&ch.amount_refunded===0&&ch.disputed===false;
}
function orderAllowsDelivery(row,session,cart,owner,now){
 return row?.mode==="test"&&row.session_id===session.id&&row.owner_hash===owner&&row.skus===cart.skus.join(",")&&row.total_cents===cart.total&&Number.isSafeInteger(row.expires_at)&&row.expires_at>now&&row.paid_at<=now&&row.expires_at-row.paid_at<=86400;
}
async function currentCharge(env,s){
 if(typeof s.payment_intent!=="string"||!/^pi_[A-Za-z0-9]+$/.test(s.payment_intent))return false;
 const pi=await stripe(env,"payment_intents/"+encodeURIComponent(s.payment_intent)+"?expand%5B%5D=latest_charge");
 return chargeAllowsDelivery(pi,s);
}
async function ensureOrder(env,s,cart,owner){
 const now=Math.floor(Date.now()/1000),expiry=s.created+86400;
 if(!env.TEST_ORDERS||env.DELIVERY_SANDBOX_ENABLED!=="true"||expiry<=now||!await currentCharge(env,s))return false;
 await env.TEST_ORDERS.prepare("INSERT OR IGNORE INTO sandbox_orders(session_id,owner_hash,skus,total_cents,paid_at,expires_at,mode) VALUES(?,?,?,?,?,?,'test')").bind(s.id,owner,cart.skus.join(","),cart.total,now,expiry).run();
 const row=await env.TEST_ORDERS.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(s.id).first();
 return orderAllowsDelivery(row,s,cart,owner,now);
}

const WEBHOOK_EVENTS=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed"]);
async function verifyWebhookSignature(raw,signature,secret,now=Math.floor(Date.now()/1000)){
 if(!/^whsec_[A-Za-z0-9]+$/.test(secret||"")||!signature||signature.length>4096)return false;
 const fields=signature.split(",").map(x=>x.trim());
 const stamps=fields.filter(x=>/^t=\d{1,12}$/.test(x));
 if(stamps.length!==1)return false;
 const stamp=stamps[0].slice(2),t=Number(stamp);
 if(!Number.isSafeInteger(t)||Math.abs(now-t)>300)return false;
 const sigs=fields.filter(x=>/^v1=[a-fA-F0-9]{64}$/.test(x)).slice(0,8);
 if(!sigs.length)return false;
 const prefix=enc.encode(stamp+"."),signed=new Uint8Array(prefix.length+raw.byteLength);
 signed.set(prefix);signed.set(new Uint8Array(raw),prefix.length);
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 for(const sig of sigs){const bytes=Uint8Array.from(sig.slice(3).match(/../g),x=>parseInt(x,16));if(await crypto.subtle.verify("HMAC",key,bytes,signed))return true}
 return false;
}
async function handleWebhook(req,env){
 if(env.WEBHOOK_SANDBOX_ENABLED!=="true"||!env.TEST_ORDERS||!env.STRIPE_WEBHOOK_SECRET)return response("Webhook disabled",503);
 if(Number(req.headers.get("Content-Length")||0)>262144)return response("Event too large",413);
 const raw=await req.arrayBuffer();if(raw.byteLength>262144)return response("Event too large",413);
 if(!await verifyWebhookSignature(raw,req.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET))return response("Invalid signature",400);
 let evt;try{evt=JSON.parse(new TextDecoder().decode(raw))}catch{return response("Invalid event",400)}
 if(evt?.livemode!==false||!/^evt_[A-Za-z0-9]+$/.test(evt.id||""))return response("Invalid test event",400);
 if(!WEBHOOK_EVENTS.has(evt.type))return response("Ignored",200);
 const snapshot=evt.data?.object,id=snapshot?.id;
 if(snapshot?.metadata?.purpose!=="itchy-lemon-store-test"||!snapshot?.metadata?.owner)return response("Ignored unrelated checkout",200);
 if(!/^cs_test_[A-Za-z0-9]+$/.test(id||""))return response("Invalid session",400);
 const db=env.TEST_ORDERS,seen=await db.prepare("SELECT event_id FROM sandbox_webhook_events WHERE event_id=?").bind(evt.id).first();
 if(seen)return response("Already processed",200);
 const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(id));
 let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return response("Invalid catalog",400)}
 const owner=s.metadata?.owner;
 if(s.id!==id||s.livemode!==false||s.mode!=="payment"||s.managed_payments?.enabled!==true||s.currency!=="eur"||s.amount_total!==cart.total||s.metadata?.purpose!=="itchy-lemon-store-test"||!/^([a-f0-9]{64})$/.test(owner||"")||s.metadata.skus!==cart.skus.join(","))return response("Session mismatch",400);
 const attempt=await db.prepare("SELECT * FROM sandbox_checkout_attempts WHERE owner_hash=?").bind(owner).first();
 const existing=await db.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(id).first();
 // Permit the already-validated pre-webhook test order only; all future events must match a server-created attempt.
 if(attempt){
  if(attempt.skus!==cart.skus.join(",")||attempt.total_cents!==cart.total||(attempt.session_id&&attempt.session_id!==id))return response("Attempt mismatch",400);
  await db.prepare("UPDATE sandbox_checkout_attempts SET session_id=? WHERE owner_hash=? AND session_id IS NULL").bind(id,owner).run();
  const linked=await db.prepare("SELECT session_id FROM sandbox_checkout_attempts WHERE owner_hash=?").bind(owner).first();
  if(linked?.session_id!==id)return response("Attempt mismatch",400);
 }else if(!existing||existing.owner_hash!==owner||existing.skus!==cart.skus.join(",")||existing.total_cents!==cart.total)return response("Order not ready",503);
 const now=Math.floor(Date.now()/1000);
 let outcome="not_paid";
 if(s.status==="complete"&&s.payment_status==="paid"){
  if(s.created+86400<=now)outcome="expired";
  else{
   if(!verifySession(s,cart,owner))return response("Session mismatch",400);
   if(!await ensureOrder(env,s,cart,owner))return response("Order not ready",503);
   outcome="paid";
   try{await maybeSendOrderEmail(env,s,cart,owner)}catch{/* email failure cannot revoke payment or interrupt order creation */}
  }
 }
 // Order insertion is idempotent and precedes event acknowledgement, so a failed insert or interrupted retry cannot lose fulfillment.
 await db.prepare("INSERT OR IGNORE INTO sandbox_webhook_events(event_id,session_id,event_type,processed_at,outcome) VALUES(?,?,?,?,?)").bind(evt.id,id,evt.type,now,outcome).run();
 return response("Processed",200);
}

/* Transactional recovery, sandbox only. Requires separately provisioned email binding,
   verified test recipient, and random 256-bit recovery secret. Disabled by default. */
const recoveryKey=async secret=>crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const recoveryEnabled=env=>env.EMAIL_SANDBOX_ENABLED==="true"&&/^[a-f0-9]{64}$/.test(env.STORE_RECOVERY_SECRET||"")&&!!env.TEST_ORDERS;
const tokenHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
async function createRecoveryToken(id,expires,secret){
 if(!/^cs_test_[A-Za-z0-9]+$/.test(id)||!Number.isSafeInteger(expires)||!/^[a-f0-9]{64}$/.test(secret||""))throw Error("Invalid recovery input");
 const payload=id+"."+expires;
 return payload+"."+tokenHex(await crypto.subtle.sign("HMAC",await recoveryKey(secret),enc.encode("il-store-recovery-v1:"+payload)));
}
async function verifyRecoveryToken(token,secret,now=Math.floor(Date.now()/1000)){
 if(!/^[a-f0-9]{64}$/.test(secret||"")||typeof token!=="string"||token.length>256)return null;
 const match=token.match(/^(cs_test_[A-Za-z0-9]+)\.([0-9]{1,12})\.([a-f0-9]{64})$/);
 if(!match)return null;
 const [,id,expiry,sig]=match,expires=Number(expiry);
 if(!Number.isSafeInteger(expires)||expires<=now||expires>now+86400)return null;
 const valid=await crypto.subtle.verify("HMAC",await recoveryKey(secret),Uint8Array.from(sig.match(/../g),v=>parseInt(v,16)),enc.encode("il-store-recovery-v1:"+id+"."+expiry));
 return valid?{id,expires}:null;
}
async function recoveredOrder(env,token,id){
 if(!recoveryEnabled(env))return null;
 const verified=await verifyRecoveryToken(token,env.STORE_RECOVERY_SECRET);
 if(!verified||verified.id!==id)return null;
 const row=await env.TEST_ORDERS.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(id).first();
 if(row?.mode!=="test"||row.expires_at!==verified.expires||!/^[a-f0-9]{64}$/.test(row.owner_hash||""))return null;
 return row;
}
function buildOrderEmail(cart,session,link){
 const rows=cart.skus.map(sku=>{const p=CATALOG[sku];return p.title+" — "+p.format.toUpperCase()+" · "+euro(p.cents)});
 const text=["Thank you for supporting Itchy Lemon.","","Your test order is confirmed:",...rows,"","Total: "+euro(cart.total),"","Access your order, Stripe invoice and test downloads: "+link,"","The link expires within 24 hours of checkout. This is a sandbox test; no real charge or commercial audio.","","ITCHY LEMON"].join("\n");
 const html='<div style="background:#101010;color:#f5f5f5;padding:28px;font:16px Arial,sans-serif"><p style="color:#d8ff3e;font-weight:bold">ITCHY LEMON</p><h1>Thank you for supporting Itchy Lemon.</h1><p>Your test order is confirmed.</p><ul>'+rows.map(v=>"<li>"+escapeHtml(v)+"</li>").join("")+'</ul><p><strong>Total: '+escapeHtml(euro(cart.total))+'</strong></p><p><a style="display:inline-block;background:#d8ff3e;color:#101010;padding:12px 20px;text-decoration:none;font-weight:bold" href="'+escapeHtml(link)+'">ACCESS YOUR ORDER</a></p><p>Access your Stripe invoice and test downloads within 24 hours of checkout.</p><p>Sandbox only. No real charge or commercial audio.</p></div>';
 return {subject:"Itchy Lemon | Your order confirmation [TEST]",text,html};
}
function sandboxMailReady(env){
 if((env.STORE_MAIL_TRANSPORT||"cloudflare")==="cloudflare")return !!env.STORE_EMAIL&&!!env.STORE_EMAIL_FROM&&!!env.TEST_EMAIL_RECIPIENT;
 if(env.STORE_MAIL_TRANSPORT!=="gmail"||!/^[a-f0-9]{64}$/.test(env.STORE_MAIL_SECRET||""))return false;
 try{const u=new URL(env.STORE_MAIL_RELAY_URL);return u.origin==="https://script.google.com"&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)}catch{return false}
}
function sandboxRecipientAllowed(env,to){
 if(typeof to!=="string")return false;
 const allowed=[env.TEST_EMAIL_RECIPIENT,...(env.STORE_MAIL_TRANSPORT==="gmail"?[env.TEST_EMAIL_RECIPIENT_EXTRA]:[])].filter(v=>typeof v==="string"&&v.trim()).map(v=>v.trim().toLowerCase());
 return allowed.includes(to.trim().toLowerCase());
}
async function sendSandboxEmail(env,to,message){
 if(!sandboxMailReady(env)||!sandboxRecipientAllowed(env,to))throw Error("Sandbox email unavailable");
 if((env.STORE_MAIL_TRANSPORT||"cloudflare")==="cloudflare")return env.STORE_EMAIL.send({from:env.STORE_EMAIL_FROM,to,...message});
 const id=nonce();
 const payload=JSON.stringify({action:"send",id,created:Math.floor(Date.now()/1000),to,test:true,subject:message.subject,text:message.text,html:message.html});
 const signature=tokenHex(await crypto.subtle.sign("HMAC",await recoveryKey(env.STORE_MAIL_SECRET),enc.encode("il-store-mail-v1:"+payload)));
 const body=JSON.stringify({payload,signature});
 if(body.length>200000)throw Error("Email exceeds relay limit");
 let reply=await fetch(env.STORE_MAIL_RELAY_URL,{method:"POST",headers:{"Content-Type":"application/json"},body,redirect:"manual"});
 if(reply.status===302||reply.status===303){
  const u=new URL(reply.headers.get("Location")||"");
  if(u.origin!=="https://script.googleusercontent.com"||u.username||u.password)throw Error("Unexpected relay redirect");
  reply=await fetch(u.href,{method:"GET",redirect:"manual"});
 }
 if(!reply.ok)throw Error("Relay response unavailable");
 const result=await reply.json();
 if(result?.id!==id||result.status!=="sent")throw Error("Relay did not confirm send");
}
async function maybeSendOrderEmail(env,s,cart,owner){
 if(!recoveryEnabled(env)||!sandboxMailReady(env)||!verifySession(s,cart,owner))return;
 const to=s.customer_details?.email;
 if(!sandboxRecipientAllowed(env,to))return;
 const db=env.TEST_ORDERS,row=await db.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(s.id).first();
 if(!orderAllowsDelivery(row,s,cart,owner,Math.floor(Date.now()/1000))||!await currentCharge(env,s))return;
 const token=await createRecoveryToken(s.id,row.expires_at,env.STORE_RECOVERY_SECRET);
 const link=env.CHECKOUT_ORIGIN+"/recover#"+token;
 const message=buildOrderEmail(cart,s,link);
 // At-most-one send attempt per sandbox order. An ambiguous send outcome requires manual reconciliation, not blind retry.
 const claim=await db.prepare("INSERT OR IGNORE INTO sandbox_email_outbox(session_id,status,updated_at) VALUES(?,'sending',?)").bind(s.id,Math.floor(Date.now()/1000)).run();
 if(claim.meta?.changes!==1)return;
 try{
  await sendSandboxEmail(env,to,message);
 }catch{
  await db.prepare("UPDATE sandbox_email_outbox SET status='failed_or_unknown',updated_at=? WHERE session_id=?").bind(Math.floor(Date.now()/1000),s.id).run();
  return;
 }
 await db.prepare("UPDATE sandbox_email_outbox SET status='sent',updated_at=? WHERE session_id=?").bind(Math.floor(Date.now()/1000),s.id).run();
}
// Read-only preflight: authenticate the signed link before revealing order status.
async function recoveryStatus(env,token){
 const verified=await verifyRecoveryToken(token,env.STORE_RECOVERY_SECRET);
 if(!verified)return {status:"invalid"};
 const row=await recoveredOrder(env,token,verified.id);if(!row)return {status:"invalid"};
 const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(verified.id));
 let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return {status:"invalid"}}
 if(s.id!==verified.id||!verifySession(s,cart,row.owner_hash)||!orderAllowsDelivery(row,s,cart,row.owner_hash,Math.floor(Date.now()/1000)))return {status:"invalid"};
 if(typeof s.payment_intent!=="string"||!/^pi_[A-Za-z0-9]+$/.test(s.payment_intent))return {status:"invalid"};
 const pi=await stripe(env,"payment_intents/"+encodeURIComponent(s.payment_intent)+"?expand%5B%5D=latest_charge");
 if(pi?.id!==s.payment_intent||pi.livemode!==false||pi.currency!=="eur"||pi.amount_received!==s.amount_total)return {status:"invalid"};
 if(pi.latest_charge?.refunded===true&&pi.latest_charge?.amount_refunded===s.amount_total)return {status:"refunded"};
 if(!chargeAllowsDelivery(pi,s)||env.DELIVERY_SANDBOX_ENABLED!=="true")return {status:"unavailable"};
 return {status:"ready",verified,s,cart,row};
}
const RECOVERY_MESSAGES={
 invalid:["LINK UNAVAILABLE","This order link is invalid or has expired."],
 refunded:["ORDER REFUNDED","Your order has been refunded. Downloads are no longer available."],
 unavailable:["ORDER UNAVAILABLE","Your downloads are currently unavailable. Please contact support if you need assistance."]
};
function recoveryNotice(status){
 const [title,message]=RECOVERY_MESSAGES[status]||RECOVERY_MESSAGES.unavailable;
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ITCHY LEMON — Order status</title><body style="background:#101010;color:#f5f5f5;font:16px system-ui;padding:32px"><main style="max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919"><small style="color:#d8ff3e">ITCHY LEMON</small><h1>'+title+'</h1><p>'+message+'</p></main></body></html>',{status:403,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function handleRecovery(req,env){
 if(!recoveryEnabled(env))return response("Recovery sandbox disabled",503);
 const check=new URL(req.url).pathname==="/recover/check";
 if(req.method==="GET"&&!check){
  const scriptNonce=nonce();
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ITCHY LEMON — Open order</title><style>body{background:#101010;color:#f5f5f5;font:16px system-ui;padding:24px}main{max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919}small,h1{color:#d8ff3e}button{background:#d8ff3e;color:#101010;border:0;padding:12px 20px;font-weight:bold;cursor:pointer}[hidden]{display:none!important}</style></head><body><main><small>ITCHY LEMON</small><h1 id="heading">CHECKING YOUR ORDER</h1><p id="message" role="status" aria-live="polite">Please wait while we verify your order.</p><form method="post" action="/recover" hidden id="form"><input type="hidden" name="token" id="token"><button id="open" disabled>OPEN ORDER</button></form><noscript>JavaScript is required to verify this order securely.</noscript></main><script nonce="'+scriptNonce+'">const token=location.hash.slice(1),form=document.getElementById("form"),button=document.getElementById("open"),heading=document.getElementById("heading"),message=document.getElementById("message");const messages='+JSON.stringify(RECOVERY_MESSAGES)+';function show(status){const copy=messages[status]||messages.unavailable;heading.textContent=copy[0];message.textContent=copy[1];form.hidden=true;button.disabled=true;}async function check(){form.hidden=true;button.disabled=true;if(!/^cs_test_[A-Za-z0-9]+\\.[0-9]{1,12}\\.[a-f0-9]{64}$/.test(token)){show("invalid");return;}try{const r=await fetch("/recover/check",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token}),cache:"no-store",credentials:"same-origin"});if(!r.ok){show("unavailable");return;}const result=await r.json();if(result.status!=="ready"){show(result.status);return;}heading.textContent="YOUR ORDER IS READY";message.textContent="Open your test order, invoice and downloads.";document.getElementById("token").value=token;form.hidden=false;button.disabled=false;}catch{show("unavailable");}}form.addEventListener("submit",()=>{button.disabled=true;history.replaceState(null,"",location.pathname)});check();window.addEventListener("pageshow",e=>{if(e.persisted)check()});</script></body></html>';
  return new Response(html,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; script-src 'nonce-"+scriptNonce+"'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 }
 if(req.method!=="POST"||req.headers.get("Origin")!==env.CHECKOUT_ORIGIN||!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return response("Forbidden",403);
 const raw=await req.text();if(raw.length>1024)return response("Invalid recovery",403);
 const token=new URLSearchParams(raw).get("token");
 let result;try{result=await recoveryStatus(env,token)}catch{result={status:"unavailable"}}
 if(check)return new Response(JSON.stringify({status:result.status}),{headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
 if(result.status!=="ready")return recoveryNotice(result.status);
 const {verified,s,cart,row}=result;
 if(!await ensureOrder(env,s,cart,row.owner_hash))return recoveryNotice("unavailable");
 return response("Opening order",303,{Location:"/receipt?session_id="+encodeURIComponent(s.id),"Set-Cookie":"__Host-il_recovery="+token+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age="+Math.max(1,verified.expires-Math.floor(Date.now()/1000))});
}

// Stable server-derived browser authorization for the same checkout attempt.
async function checkoutAttemptIdentity(attempt,secret){
 if(!/^[a-f0-9]{64}$/.test(attempt||"")||!/^[a-f0-9]{64}$/.test(secret||""))return null;
 const browser=tokenHex(await crypto.subtle.sign("HMAC",await recoveryKey(secret),enc.encode("il-store-checkout-attempt-v1:"+attempt)));
 return {browser,owner:await hash(browser)};
}
function attemptMatches(row,cart,now){
 return row&&row.skus===cart.skus.join(",")&&row.total_cents===cart.total&&Number.isSafeInteger(row.created_at)&&row.created_at<=now&&now-row.created_at<86400;
}
function checkoutRedirect(s,cart,owner,browser,origin){
 if(s?.livemode!==false||s.mode!=="payment"||s.managed_payments?.enabled!==true||s.currency!=="eur"||s.amount_total!==cart.total||s.metadata?.purpose!=="itchy-lemon-store-test"||s.metadata?.owner!==owner||s.metadata?.skus!==cart.skus.join(",")||!/^cs_test_[A-Za-z0-9]+$/.test(s.id||""))return response("Invalid test session",502);
 let location;
 if(s.status==="complete"&&s.payment_status==="paid")location=origin+"/receipt?session_id="+encodeURIComponent(s.id);
 else if(s.status==="open"&&typeof s.url==="string"&&new URL(s.url).origin==="https://checkout.stripe.com")location=s.url;
 else return response("Checkout is no longer available. Return to STORE and start a new order.",409);
 return response("Redirecting to existing test checkout",303,{Location:location,"Set-Cookie":"__Host-il_sandbox="+browser+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400"});
}

const MASTER_PILOT_SESSION="cs_test_b0oPmQgrhDVAMfK4Icv7v8djyOc4bHO0GmTonKWo7iSwfKzGGiVOVsykcO";
const COMPLETED_MP3_PILOT="cs_test_a0RCy0SODivJxvY0LKre1KFWlyEW566evjbdKvqc8P3SiC1OraB600deTT";
function masterPilotAllowed(env,s,recovered,cart,owner){
 return env.MASTER_PILOT_ENABLED==="true"&&!!env.MASTER_PILOT&&s?.id===MASTER_PILOT_SESSION&&s.livemode===false&&s.customer_details?.email?.trim().toLowerCase()===env.TEST_EMAIL_RECIPIENT?.trim().toLowerCase()&&!!env.TEST_EMAIL_RECIPIENT&&cart.skus.join(",")==="inmyveins:mp3,wideopen:wav"&&recovered?.owner_hash===owner&&orderAllowsDelivery(recovered,s,cart,owner,Math.floor(Date.now()/1000));
}


async function handleWavPilotEmail(req,env){
 if(env.MASTER_PILOT_ENABLED!=="true"||!recoveryEnabled(env)||!env.STORE_EMAIL)return response("Pilot disabled",503);
 const token=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_recovery=(cs_test_[A-Za-z0-9]+\.[0-9]{1,12}\.[a-f0-9]{64})(?:;|$)/)?.[1];
 const authorized=token?await recoveredOrder(env,token,COMPLETED_MP3_PILOT):null;
 if(!authorized)return response("Open your previous MP3 order from its original email first, then return here.",403);
 if(req.method==="GET"){
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ITCHY LEMON — WAV pilot</title><body style="background:#101010;color:#f5f5f5;font:16px system-ui;padding:32px"><h1 style="color:#d8ff3e">ITCHY LEMON</h1><p>Recover your previously paid WIDE OPEN WAV test order. No new payment.</p><form method="post" action="/wav-pilot"><button style="background:#d8ff3e;color:#101010;padding:12px;border:0;font-weight:bold">SEND EXISTING ORDER EMAIL</button></form></body></html>',{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 }
 if(req.method!=="POST"||req.headers.get("Origin")!==env.CHECKOUT_ORIGIN)return response("Forbidden",403);
 const source=await stripe(env,"checkout/sessions/"+COMPLETED_MP3_PILOT);
 const target=await stripe(env,"checkout/sessions/"+MASTER_PILOT_SESSION);
 const expected=env.TEST_EMAIL_RECIPIENT?.trim().toLowerCase();
 if(!expected||source.id!==COMPLETED_MP3_PILOT||target.id!==MASTER_PILOT_SESSION||source.customer_details?.email?.trim().toLowerCase()!==expected||target.customer_details?.email?.trim().toLowerCase()!==expected)return response("Pilot not authorized",403);
 const sourceCart=validateCart(source.metadata?.skus?.split(",")),cart=validateCart(target.metadata?.skus?.split(","));
 if(!verifySession(source,sourceCart,authorized.owner_hash)||!await currentCharge(env,source)||cart.skus.join(",")!=="inmyveins:mp3,wideopen:wav")return response("Pilot not authorized",403);
 const row=await env.TEST_ORDERS.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(MASTER_PILOT_SESSION).first();
 if(!row||!verifySession(target,cart,row.owner_hash)||!await currentCharge(env,target)||!orderAllowsDelivery(row,target,cart,row.owner_hash,Math.floor(Date.now()/1000)))return response("Pilot not authorized",403);
 await maybeSendOrderEmail(env,target,cart,row.owner_hash);
 const sent=await env.TEST_ORDERS.prepare("SELECT status FROM sandbox_email_outbox WHERE session_id=?").bind(MASTER_PILOT_SESSION).first();
 return response(sent?.status==="sent"?"Existing order email sent. Open it to download WIDE OPEN WAV. No new payment.":"Email delivery not confirmed. No new payment.",sent?.status==="sent"?200:503);
}

function confirmationPage(cart,session,invoice,storeOrigin,deliveryReady=false,pilotReady=false){
 const tax=session.total_details?.amount_tax;
 const taxLine=Number.isSafeInteger(tax)&&tax>=0&&tax<=cart.total?'<p>VAT included: '+escapeHtml(euro(tax))+'</p>':"";
 const items=cart.skus.map(sku=>{const p=CATALOG[sku];return "<li>"+escapeHtml(p.title+" — "+p.format.toUpperCase()+" · "+euro(p.cents))+"</li>"}).join("");
 const links=invoiceLinks(invoice,session).map(([label,url])=>'<p><a rel="noreferrer" href="'+escapeHtml(url)+'">'+escapeHtml(label)+'</a></p>').join("");
 const downloads=deliveryReady?'<h2>Test downloads</h2><p>These are sample text files only, not commercial audio.</p>'+cart.skus.map(sku=>'<p><a href="/download?session_id='+encodeURIComponent(session.id)+'&amp;sku='+encodeURIComponent(sku)+'">Download '+escapeHtml(CATALOG[sku].title+" — "+CATALOG[sku].format.toUpperCase())+' (TEST)</a></p>').join(""):'<p>Test downloads are not available yet. Refresh to check again.</p>';
 const pilot=pilotReady?'<h2>Private master test</h2><p>Artist-only test: original WAV, no real charge.</p><p><a href="/master-test?session_id='+encodeURIComponent(session.id)+'&amp;sku=wideopen%3Awav">Download WIDE OPEN — actual WAV</a></p>':"";
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Itchy Lemon — Order confirmation (test)</title><style>body{background:#101010;color:#f5f5f5;font:16px system-ui,sans-serif;margin:0;padding:24px}main{max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919}h1,a{color:#d8ff3e}li{margin:12px 0}a{display:inline-block;padding:10px 0}small{color:#bbb}</style></head><body><main><small>ITCHY LEMON · SANDBOX</small><h1>Test payment confirmed</h1><p>Your simulated order has been verified by Stripe.</p><ul>'+items+'</ul>'+taxLine+'<h2>Total: '+escapeHtml(euro(cart.total))+'</h2>'+(links||'<p>Your Stripe invoice is not available yet. Refresh this page to check again.</p>')+downloads+pilot+'<p>No real money was charged. Commercial audio delivery to customers is not enabled.</p><p><a href="'+escapeHtml(storeOrigin+'/store/?order=complete')+'">Return to STORE</a></p></main></body></html>';
 return new Response(html,{status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}

export {validateCart,verifySession,invoiceLinks,chargeAllowsDelivery,orderAllowsDelivery,verifyWebhookSignature,createRecoveryToken,verifyRecoveryToken,buildOrderEmail,masterPilotAllowed,checkoutAttemptIdentity,attemptMatches,checkoutRedirect};
export default {async fetch(req,env){
 try{
  const u=new URL(req.url);
  const ready=env.CHECKOUT_SANDBOX_ENABLED==="true"&&/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_KEY||"");
  // Explicit private STORE rehearsal origin; only test-mode sessions are permitted.
  const requestOrigin=req.headers.get("Origin");
  const allowedStoreOrigin=origin=>origin===env.STORE_PREVIEW_ORIGIN||origin==="https://itchylemon.com";
  if(u.pathname==="/status"&&req.method==="GET"&&u.origin===env.CHECKOUT_ORIGIN&&allowedStoreOrigin(requestOrigin)){
   return new Response(JSON.stringify({ready}),{headers:{...headers,"Content-Type":"application/json","Access-Control-Allow-Origin":requestOrigin,"Vary":"Origin"}});
  }
  if(!ready)return response("Checkout sandbox disabled",503);
  // Only an explicitly configured HTTPS sandbox origin can receive requests.
  if(u.origin!==env.CHECKOUT_ORIGIN||!u.origin.startsWith("https://"))return response("Not found",404);
  if(u.pathname==="/webhook"&&req.method==="POST")return await handleWebhook(req,env);
  if(u.pathname==="/recover"||u.pathname==="/recover/check")return await handleRecovery(req,env);
  if(u.pathname==="/wav-pilot")return await handleWavPilotEmail(req,env);
  if(u.pathname==="/checkout"&&req.method==="POST"){
   if(!allowedStoreOrigin(requestOrigin))return response("Forbidden",403);
   if(!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return response("Unsupported content",415);
   const raw=await req.text();if(raw.length>1024)return response("Invalid cart",400);
   const data=new URLSearchParams(raw);
   let cart;try{cart=validateCart(data.getAll("sku"))}catch{return response("Invalid cart",400)}
   const identity=await checkoutAttemptIdentity(data.get("attempt_id"),env.STORE_RECOVERY_SECRET);
   if(!identity)return response("Invalid checkout attempt. Return to STORE and refresh.",400);
   const {browser,owner}=identity;
   if(!env.TEST_ORDERS)return response("Checkout database unavailable",503);
   const now=Math.floor(Date.now()/1000),db=env.TEST_ORDERS;
   await db.prepare("INSERT OR IGNORE INTO sandbox_checkout_attempts(owner_hash,skus,total_cents,created_at) VALUES(?,?,?,?)").bind(owner,cart.skus.join(","),cart.total,now).run();
   const attempt=await db.prepare("SELECT * FROM sandbox_checkout_attempts WHERE owner_hash=?").bind(owner).first();
   if(!attemptMatches(attempt,cart,now))return response("Checkout attempt expired or cart changed. Return to STORE and start a new order.",409);
   if(attempt.session_id){
    const previous=await stripe(env,"checkout/sessions/"+encodeURIComponent(attempt.session_id));
    if(previous.id!==attempt.session_id)return response("Invalid test session",502);
    return checkoutRedirect(previous,cart,owner,browser,u.origin);
   }
   const body=new URLSearchParams({mode:"payment","managed_payments[enabled]":"true",success_url:u.origin+"/receipt?session_id={CHECKOUT_SESSION_ID}",cancel_url:requestOrigin+"/store/","metadata[store_origin]":requestOrigin,"metadata[purpose]":"itchy-lemon-store-test","metadata[owner]":owner,"metadata[skus]":cart.skus.join(",")});
   cart.skus.forEach((sku,i)=>{const p=CATALOG[sku],k="line_items["+i+"]";body.set(k+"[quantity]","1");body.set(k+"[price_data][currency]","eur");body.set(k+"[price_data][unit_amount]",String(p.cents));body.set(k+"[price_data][product_data][name]","ITCHY LEMON – "+p.title+" – "+p.format.toUpperCase());body.set(k+"[price_data][product_data][images][0]","https://itchy-lemon-store-preview.itchylemon-booking.workers.dev/store/"+sku.split(":")[0]+"/cover");body.set(k+"[price_data][product_data][tax_code]","txcd_10401100");body.set(k+"[price_data][tax_behavior]","inclusive")});
   let s;try{s=await stripe(env,"checkout/sessions",body,owner)}catch(e){if(e?.stripeDiagnostic?.status===409)return response("Checkout already being created. Return to STORE and retry the same cart.",409);throw e}
   const redirect=checkoutRedirect(s,cart,owner,browser,u.origin);
   if(redirect.status!==303)return redirect;
   await db.prepare("UPDATE sandbox_checkout_attempts SET session_id=? WHERE owner_hash=? AND (session_id IS NULL OR session_id=?)").bind(s.id,owner,s.id).run();
   const linked=await db.prepare("SELECT session_id FROM sandbox_checkout_attempts WHERE owner_hash=?").bind(owner).first();
   if(linked?.session_id!==s.id)return response("Checkout attempt conflict",409);
   return redirect;
  }
  if((u.pathname==="/receipt"||u.pathname==="/download"||u.pathname==="/master-test")&&req.method==="GET"){
   const id=u.searchParams.get("session_id")||"",browser=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_sandbox=([a-f0-9]{64})(?:;|$)/)?.[1];
   const recovery=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_recovery=(cs_test_[A-Za-z0-9]+\.[0-9]{1,12}\.[a-f0-9]{64})(?:;|$)/)?.[1];
   if((!browser&&!recovery)||!/^cs_test_[A-Za-z0-9]+$/.test(id))return response("Forbidden",403);
   const recovered=recovery?await recoveredOrder(env,recovery,id):null;
   if(!browser&&!recovered)return response("Forbidden",403);
   const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(id));
   let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return response("Forbidden",403)}
   const browserOwner=browser?await hash(browser):null;
   const owner=browserOwner===s.metadata?.owner?browserOwner:recovered?.owner_hash;
   if(!owner||s.id!==id||!verifySession(s,cart,owner))return response("Payment not verified",403);
   if(u.pathname==="/master-test"){
    if(u.searchParams.get("sku")!=="wideopen:wav"||!masterPilotAllowed(env,s,recovered,cart,owner)||!await ensureOrder(env,s,cart,owner))return response("Private test not authorized",403);
    return await env.MASTER_PILOT.fetch("https://private-master.invalid/pilot",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({session_id:id,sku:"wideopen:wav",owner})});
   }
   if(u.pathname==="/download"){
    const sku=u.searchParams.get("sku")||"";
    if(!cart.skus.includes(sku)||!await ensureOrder(env,s,cart,owner))return response("Download not authorized",403);
    await env.TEST_ORDERS.prepare("INSERT OR IGNORE INTO sandbox_downloads(session_id,sku,downloaded_at) VALUES(?,?,?)").bind(id,sku,Math.floor(Date.now()/1000)).run();
    const p=CATALOG[sku];
    return response("ITCHY LEMON STORE — TEST DOWNLOAD ONLY\n"+p.title+" — "+p.format.toUpperCase()+"\nThis is a test fixture, not an audio file.\n",200,{"Content-Disposition":'attachment; filename="'+sku.replace(":","-")+'-TEST.txt"'});
   }
   let deliveryReady=false;try{deliveryReady=await ensureOrder(env,s,cart,owner)}catch{}
   // Authenticated receipt can recover an unsent order; the durable outbox prevents duplicate attempts.
   if(deliveryReady){try{await maybeSendOrderEmail(env,s,cart,owner)}catch{}}
   let invoice=null;
   if(typeof s.invoice==="string"&&/^in_[A-Za-z0-9]+$/.test(s.invoice)){try{invoice=await stripe(env,"invoices/"+encodeURIComponent(s.invoice))}catch{}}
   return confirmationPage(cart,s,invoice,allowedStoreOrigin(s.metadata?.store_origin)?s.metadata.store_origin:env.STORE_PREVIEW_ORIGIN,deliveryReady,deliveryReady&&masterPilotAllowed(env,s,recovered,cart,owner));
  }
  return response("Not found",404);
 }catch(e){if(e?.stripeDiagnostic){const d=e.stripeDiagnostic;return response("Checkout sandbox unavailable — Stripe HTTP "+d.status+"; code: "+d.code+"; param: "+d.param+"; request: "+d.request,502)}return response("Checkout sandbox unavailable — Worker error",503)}
}};

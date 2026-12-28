// LIVE STORE candidate — staged only. Do not enable until release checklist is approved.
const MASTER_OBJECTS=Object.freeze({"chemtrails:mp3":{"key":"mp3/ITCHY LEMON - CHEMTRAILS.mp3","size":9121959,"etag":"316a62780b2d79aea256d1e1c48ad63f"},"chemtrails:wav":{"key":"wav/ITCHY LEMON - CHEMTRAILS.wav","size":60329530,"etag":"671e622b059d25f7c530bf7048dca735"},"amsterdam:mp3":{"key":"mp3/ITCHY LEMON - AMSTERDAM (Original Mix).mp3","size":15886755,"etag":"dd0f03d8e0b1577f5fde519067c5cb53"},"blasted:mp3":{"key":"mp3/ITCHY LEMON - BLASTED (Original Mix).mp3","size":13598036,"etag":"ce400ebf200d587b9d59044124243946"},"inmyveins:mp3":{"key":"mp3/ITCHY LEMON - IN MY VEINS (Original Mix).mp3","size":17450866,"etag":"513b09a5b57520adda39f16b359d2ab1"},"wideopen:mp3":{"key":"mp3/ITCHY LEMON - WIDE OPEN (Original Mix).mp3","size":18946963,"etag":"00a92f668d6d9694fba99decae0a0142"},"amsterdam:wav":{"key":"wav/ITCHY LEMON - AMSTERDAM (Original Mix).wav","size":103570666,"etag":"8c2731cdb14d66e35ac732022061aee3"},"blasted:wav":{"key":"wav/ITCHY LEMON - BLASTED (Original Mix).wav","size":88021032,"etag":"94de715f10fca7c71c2bb2e5ffcc5d5b"},"inmyveins:wav":{"key":"wav/ITCHY LEMON - IN MY VEINS (Original Mix).wav","size":112509274,"etag":"dbb11d1bef4e2b65d9b5ad3ce462339e"},"wideopen:wav":{"key":"wav/ITCHY LEMON - WIDE OPEN (Original Mix).wav","size":121601636,"etag":"b167ea1e9b023713371d881c8b943e4e"}});
// Optional free Gmail transport. Never silently fall back to another sender.
function mailTransportReady(env){
 const transport=env.STORE_MAIL_TRANSPORT||"cloudflare";
 if(transport==="cloudflare")return typeof env.STORE_EMAIL?.send==="function";
 if(transport!=="gmail"||!/^[a-f0-9]{64}$/.test(env.STORE_MAIL_SECRET||""))return false;
 try{const u=new URL(env.STORE_MAIL_RELAY_URL);return u.origin==="https://script.google.com"&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)}catch{return false}
}
async function sendStoreEmail(env,to,message){
 if(!mailTransportReady(env))throw Error("Email transport unavailable");
 if((env.STORE_MAIL_TRANSPORT||"cloudflare")==="cloudflare")return env.STORE_EMAIL.send({from:env.STORE_EMAIL_FROM,to,...message});
 const id=nonce();
 const payload=JSON.stringify({action:"send",id,created:Math.floor(Date.now()/1000),to,subject:message.subject,text:message.text,html:message.html});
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

// Private checkout is separately authorised, never a public legal/fiscal approval.
function privateLiveMode(env){return env.PRIVATE_CHECKOUT_MODE==="true"&&env.TERMS_VERSION==="0.3-private-20261216"&&/^[a-f0-9]{64}$/.test(env.STORE_PRIVATE_CHECKOUT_SECRET||"")}
function publicReleaseReady(env){return env.PRIVATE_CHECKOUT_MODE!=="true"&&!String(env.TERMS_VERSION||"").startsWith("0.3-private")&&env.RELEASE_APPROVED==="true"&&env.LEGAL_APPROVED==="true"&&env.TAX_SCOPE_APPROVED==="true"&&env.RATE_LIMITS_APPROVED==="true"}
async function verifyPrivateCheckoutProof(proof,secret,now=Math.floor(Date.now()/1000)){
 if(!/^[a-f0-9]{64}$/.test(secret||"")||typeof proof!=="string")return false;
 const m=proof.match(/^([0-9]{10})\.([a-f0-9]{64})\.([a-f0-9]{64})$/);
 if(!m)return false;
 const t=Number(m[1]);if(t>now+30||now-t>1800)return false;
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const sig=Uint8Array.from(m[3].match(/../g),v=>parseInt(v,16));
 return crypto.subtle.verify("HMAC",key,sig,enc.encode("il-private-checkout-v1:"+m[1]+"."+m[2]));
}
function liveServiceReady(env){
 return env.LIVE_DELIVERY_ENABLED==="true"&&env.LIVE_WEBHOOK_ENABLED==="true"&&env.LIVE_EMAIL_ENABLED==="true"&&(publicReleaseReady(env)||privateLiveMode(env))&&env.RIGHTS_APPROVED==="true"&&env.LIVE_STORE_ORIGIN==="https://itchylemon.com"&&/^https:\/\/[a-z0-9.-]+$/.test(env.CHECKOUT_ORIGIN||"")&&/^(?:sk|rk)_live_[A-Za-z0-9]+$/.test(env.STRIPE_LIVE_KEY||"")&&/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET||"")&&/^[a-f0-9]{64}$/.test(env.STORE_RECOVERY_SECRET||"")&&/^[A-Za-z0-9._-]{1,64}$/.test(env.TERMS_VERSION||"")&&env.STORE_EMAIL_FROM==="orders@mail.itchylemon.com"&&!!env.LIVE_ORDERS&&!!env.LIVE_MASTERS&&mailTransportReady(env)&&typeof env.LIVE_CHECKOUT_LIMIT?.limit==="function"&&typeof env.LIVE_ACCESS_LIMIT?.limit==="function";
}

function liveReady(env){return env.LIVE_CHECKOUT_ENABLED==="true"&&liveServiceReady(env)}

// Approximate per-location limits, before Stripe or D1 calls. No raw IPs in the order ledger.
async function limitCustomerRequest(req,env,path){
 const limiter=path==="/checkout"?env.LIVE_CHECKOUT_LIMIT:env.LIVE_ACCESS_LIMIT;
 if(!limiter||typeof limiter.limit!=="function")return response("Store temporarily unavailable",503);
 const ip=req.headers.get("CF-Connecting-IP");
 if(!ip||ip.length>64)return response("Store temporarily unavailable",503);
 const key=await hash("il-store-rate-v1:"+env.STORE_RECOVERY_SECRET+":"+path+":"+ip);
 const result=await limiter.limit({key});
 return result?.success===true?null:response("Too many requests. Please try again in a minute.",429,{"Retry-After":"60"});
}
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
  },
  "amsterdam:dual": {"title":"AMSTERDAM","format":"WAV + MP3","cents":199},
  "blasted:dual": {"title":"BLASTED","format":"WAV + MP3","cents":199},
  "inmyveins:dual": {"title":"IN MY VEINS","format":"WAV + MP3","cents":199},
  "wideopen:dual": {"title":"WIDE OPEN","format":"WAV + MP3","cents":199},
  "chemtrails:mp3": {"title":"CHEMTRAILS","format":"mp3","cents":149},
  "chemtrails:wav": {"title":"CHEMTRAILS","format":"wav","cents":299},
  "chemtrails:dual": {"title":"CHEMTRAILS","format":"WAV + MP3","cents":199},
  "collection:2026": {"title":"2026 Collection","format":"WAV + MP3","cents":599},
  "collection:2026-v2": {"title":"2026 Collection","format":"WAV + MP3","cents":599}
});
const PREVIOUS_BUNDLE_TERMS_VERSION = "1.1-public-20261222";
const BUNDLE_TERMS_VERSION = "1.2-public-20261228";
const BUNDLE_TERMS_VERSIONS = new Set([PREVIOUS_BUNDLE_TERMS_VERSION,BUNDLE_TERMS_VERSION]);
const OLD_TRACKS = ["amsterdam","blasted","inmyveins","wideopen"];
const NEW_TRACKS = [...OLD_TRACKS,"chemtrails"];
const OLD_BUNDLE_SKUS = new Set([...OLD_TRACKS.map(s=>s+":dual"),"collection:2026"]);
const NEW_BUNDLE_SKUS = new Set([...NEW_TRACKS.map(s=>s+":dual"),"collection:2026-v2"]);
const BUNDLE_SKUS = new Set([...OLD_BUNDLE_SKUS,...NEW_BUNDLE_SKUS]);
function entitledMasterSkus(cart){
 const skus=cart.skus.flatMap(sku=>{
  if(sku==="collection:2026")return OLD_TRACKS.flatMap(s=>[s+":mp3",s+":wav"]);
  if(sku==="collection:2026-v2")return NEW_TRACKS.flatMap(s=>[s+":mp3",s+":wav"]);
  if(BUNDLE_SKUS.has(sku)){const slug=sku.split(":")[0];return [slug+":mp3",slug+":wav"];}
  return [sku];
 });
 return [...new Set(skus)].sort();
}
function validateNewCart(skus,version){
 const cart=validateCart(skus);
 const allowed=version===BUNDLE_TERMS_VERSION?NEW_BUNDLE_SKUS:version===PREVIOUS_BUNDLE_TERMS_VERSION?OLD_BUNDLE_SKUS:null;
 const collection=version===BUNDLE_TERMS_VERSION?"collection:2026-v2":"collection:2026";
 if(allowed){
  if(cart.skus.some(s=>!allowed.has(s))||(cart.skus.includes(collection)&&cart.skus.length!==1))throw Error("Invalid or overlapping products");
 }else if(cart.skus.some(s=>BUNDLE_SKUS.has(s)||s.startsWith("chemtrails:")))throw Error("Bundle checkout unavailable");
 return cart;
}
function validateCart(skus){if(!Array.isArray(skus)||skus.length<1||skus.length>8||new Set(skus).size!==skus.length||skus.some(s=>typeof s!=="string"||!Object.hasOwn(CATALOG,s)))throw Error("Invalid or unavailable product");return {skus:[...skus].sort(),total:skus.reduce((n,s)=>n+CATALOG[s].cents,0)}}
function verifySession(s,cart,owner){return s?.livemode===true&&s.mode==="payment"&&s.status==="complete"&&s.payment_status==="paid"&&s.currency==="eur"&&s.managed_payments?.enabled===true&&s.amount_total===cart.total&&Number.isSafeInteger(s.amount_subtotal)&&s.amount_subtotal>=0&&s.amount_subtotal<=cart.total&&s.metadata?.purpose==="itchy-lemon-store-live"&&s.metadata?.owner===owner&&s.metadata?.skus===cart.skus.join(",")&&Number.isSafeInteger(s.created)&&Date.now()/1000-s.created>=-60}
const enc=new TextEncoder();
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const response=(message,status=200,extra={})=>new Response(message,{status,headers:{...headers,"Content-Type":"text/plain; charset=utf-8",...extra}});
async function stripe(env,path,body,idempotencyKey){
 const h={Authorization:"Bearer "+env.STRIPE_LIVE_KEY,"Stripe-Version":"2025-03-31.basil"};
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
 if(!invoice||invoice.id!==session.invoice||invoice.livemode!==true||invoice.status!=="paid"||invoice.currency!=="eur"||invoice.amount_paid!==session.amount_total)return [];
 const safe=(url,hosts)=>{try{const u=new URL(url);return u.protocol==="https:"&&hosts.includes(u.hostname)&&!u.username&&!u.password?u.href:null}catch{return null}};
 return [["View Stripe receipt",safe(invoice.hosted_invoice_url,["invoice.stripe.com","pay.stripe.com"])],["Download invoice PDF",safe(invoice.invoice_pdf,["pay.stripe.com","invoice.stripe.com"])]].filter(x=>x[1]);
}

// Sandbox delivery: browser ownership + fresh Stripe state + durable order, no master binding.
function chargeAllowsDelivery(pi,session){
 const ch=pi?.latest_charge;
 return pi?.id===session.payment_intent&&pi.livemode===true&&pi.status==="succeeded"&&pi.currency==="eur"&&pi.amount_received===session.amount_total&&ch?.paid===true&&ch.refunded===false&&ch.amount_refunded===0&&ch.disputed===false;
}
function orderIdentityMatches(row,session,cart,owner,now){
 return row?.mode==="live"&&row.status==="paid"&&row.currency==="eur"&&row.payment_intent_id===session.payment_intent&&row.session_id===session.id&&row.owner_hash===owner&&row.skus===cart.skus.join(",")&&row.total_cents===cart.total&&Number.isSafeInteger(row.expires_at)&&Number.isSafeInteger(row.paid_at)&&row.paid_at<=now&&row.expires_at>row.paid_at&&row.expires_at-row.paid_at<=86400;
}
function validReissueGrant(grant,row,now){
 return !!grant&&grant.session_id===row?.session_id&&["sending","sent","failed_or_unknown"].includes(grant.status)&&Number.isSafeInteger(grant.approved_at)&&Number.isSafeInteger(grant.issued_at)&&Number.isSafeInteger(grant.expires_at)&&grant.approved_at<=grant.issued_at&&grant.issued_at>=row.expires_at&&grant.issued_at<=now&&grant.expires_at===grant.issued_at+86400&&grant.expires_at>now;
}
function orderAllowsDelivery(row,session,cart,owner,now,grant=null){
 return orderIdentityMatches(row,session,cart,owner,now)&&(row.expires_at>now||validReissueGrant(grant,row,now));
}
async function reissueGrant(db,row,expires,now){
 if(!db||!row||!Number.isSafeInteger(expires)||expires<=now)return null;
 const grant=await db.prepare("SELECT * FROM live_reissue_grants WHERE session_id=? AND expires_at=?").bind(row.session_id,expires).first();
 return validReissueGrant(grant,row,now)?grant:null;
}
function chargeRestriction(pi,s){
 if(pi?.id!==s.payment_intent||pi.livemode!==true||pi.currency!=="eur"||pi.amount_received!==s.amount_total)return null;
 const ch=pi.latest_charge;
 if(ch?.refunded===true&&ch.amount_refunded===s.amount_total)return "refunded";
 if(ch?.disputed===true)return "disputed";
 if(Number.isSafeInteger(ch?.amount_refunded)&&ch.amount_refunded>0)return "revoked";
 return null;
}
async function persistRestriction(db,piId,status){
 if(!["refunded","disputed","revoked"].includes(status))return;
 // Never restore access automatically; full refunds supersede lesser restrictions.
 await db.prepare("UPDATE live_orders SET status=?,updated_at=? WHERE payment_intent_id=? AND (status='paid' OR (status IN ('disputed','revoked') AND ?='refunded'))").bind(status,Math.floor(Date.now()/1000),piId,status).run();
}
async function currentCharge(env,s){
 if(typeof s.payment_intent!=="string"||!/^pi_[A-Za-z0-9]+$/.test(s.payment_intent))return false;
 const pi=await stripe(env,"payment_intents/"+encodeURIComponent(s.payment_intent)+"?expand%5B%5D=latest_charge");
 const restriction=chargeRestriction(pi,s);
 if(restriction)await persistRestriction(env.LIVE_ORDERS,s.payment_intent,restriction);
 return chargeAllowsDelivery(pi,s);
}
// Validate the full Stripe product list, not just totals or client-controlled fields.
function verifyLineItems(list,cart){
 if(!list||list.has_more!==false||!Array.isArray(list.data)||list.data.length!==cart.skus.length)return false;
 const seen=new Set();
 for(const x of list.data){
  const sku=cart.skus.find(k=>{const p=CATALOG[k];return x.price?.product?.metadata?.store_sku===k&&x.price?.product?.name==="ITCHY LEMON – "+p.title+" – "+p.format.toUpperCase()&&x.price?.unit_amount===p.cents&&x.amount_total===p.cents});
  if(!sku||seen.has(sku)||x.quantity!==1||x.currency!=="eur"||x.price.currency!=="eur"||x.price.tax_behavior!=="inclusive"||x.price.product.tax_code!=="txcd_10401100")return false;
  seen.add(sku);
 }
 return seen.size===cart.skus.length;
}
// The archive is independent of the current configured version: paid orders retain the exact terms accepted.
async function archivedTerms(db,version){
 if(typeof version!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(version)||!db)return null;
 const row=await db.prepare("SELECT version,content,content_sha256,approved_at FROM live_terms_versions WHERE version=?").bind(version).first();
 if(row?.version!==version||typeof row.content!=="string"||!row.content.trim()||row.content.length>50000||!Number.isSafeInteger(row.approved_at)||row.approved_at<=0||row.approved_at>Math.floor(Date.now()/1000)||!(/^[a-f0-9]{64}$/.test(row.content_sha256||""))||await hash(row.content)!==row.content_sha256)return null;
 return row;
}
async function ensureOrder(env,s,cart,owner,grant=null){
 const now=Math.floor(Date.now()/1000),db=env.LIVE_ORDERS;
 if(!db||env.LIVE_DELIVERY_ENABLED!=="true"||!verifySession(s,cart,owner)||!await currentCharge(env,s))return false;
 const attempt=await db.prepare("SELECT * FROM live_checkout_attempts WHERE owner_hash=?").bind(owner).first();
 if(!attempt||attempt.skus!==cart.skus.join(",")||attempt.total_cents!==cart.total||attempt.session_id!==s.id)return false;
 const consent=await db.prepare("SELECT * FROM live_checkout_consents WHERE owner_hash=?").bind(owner).first();
 if(!consent||consent.terms_version!==s.metadata?.terms_version||consent.immediate_delivery!==1||consent.withdrawal_ack!==1)return false;
 const items=await stripe(env,"checkout/sessions/"+encodeURIComponent(s.id)+"/line_items?limit=100&expand%5B%5D=data.price.product");
 if(!verifyLineItems(items,cart))return false;
 // Access starts when payment is first verified, including asynchronous payment methods.
 await db.prepare("INSERT OR IGNORE INTO live_orders(session_id,owner_hash,skus,total_cents,currency,paid_at,expires_at,mode,payment_intent_id,status,updated_at) VALUES(?,?,?,?,'eur',?,?,'live',?,'paid',?)").bind(s.id,owner,cart.skus.join(","),cart.total,now,now+86400,s.payment_intent,now).run();
 const row=await db.prepare("SELECT * FROM live_orders WHERE session_id=?").bind(s.id).first();
 const verifiedGrant=grant&&env.LIVE_REISSUE_ENABLED==="true"?await reissueGrant(db,row,grant.expires_at,now):null;
 return orderAllowsDelivery(row,s,cart,owner,now,verifiedGrant);
}

const WEBHOOK_EVENTS=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed"]);
const RISK_EVENTS=new Set(["charge.refunded","charge.dispute.created","charge.dispute.updated","charge.dispute.closed","charge.dispute.funds_withdrawn","charge.dispute.funds_reinstated"]);
async function reconcileRiskEvent(env,evt){
 const db=env.LIVE_ORDERS,snapshot=evt.data?.object;
 let piId=snapshot?.payment_intent;
 if(!piId&&/^ch_[A-Za-z0-9]+$/.test(snapshot?.charge||"")){
  const charge=await stripe(env,"charges/"+encodeURIComponent(snapshot.charge));
  if(charge?.livemode!==true||charge.id!==snapshot.charge)return response("Invalid charge",400);
  piId=charge.payment_intent;
 }
 if(typeof piId!=="string"||!/^pi_[A-Za-z0-9]+$/.test(piId))return response("Ignored unrelated payment",200);
 const row=await db.prepare("SELECT * FROM live_orders WHERE payment_intent_id=?").bind(piId).first();
 if(!row)return response("Ignored unknown order; current charge checked at fulfillment",200);
 if(row.mode!=="live"||row.currency!=="eur")return response("Order mismatch",400);
 const seen=await db.prepare("SELECT event_id FROM live_webhook_events WHERE event_id=?").bind(evt.id).first();
 if(seen)return response("Already processed",200);
 const pi=await stripe(env,"payment_intents/"+encodeURIComponent(piId)+"?expand%5B%5D=latest_charge");
 const expected={payment_intent:piId,amount_total:row.total_cents};
 if(pi?.id!==piId||pi.livemode!==true||pi.currency!=="eur"||pi.amount_received!==row.total_cents)return response("Payment mismatch",400);
 const status=chargeRestriction(pi,expected);
 if(status)await persistRestriction(db,piId,status);
 // A resolved dispute or changed charge never silently reopens a previously restricted order.
 const updated=await db.prepare("SELECT * FROM live_orders WHERE payment_intent_id=?").bind(piId).first();
 await db.prepare("INSERT OR IGNORE INTO live_webhook_events(event_id,session_id,event_type,processed_at,outcome) VALUES(?,?,?,?,?)").bind(evt.id,row.session_id,evt.type,Math.floor(Date.now()/1000),updated?.status||"unavailable").run();
 return response("Processed",200);
}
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
 if(env.LIVE_WEBHOOK_ENABLED!=="true"||!env.LIVE_ORDERS||!env.STRIPE_WEBHOOK_SECRET)return response("Webhook disabled",503);
 if(Number(req.headers.get("Content-Length")||0)>262144)return response("Event too large",413);
 const raw=await req.arrayBuffer();if(raw.byteLength>262144)return response("Event too large",413);
 if(!await verifyWebhookSignature(raw,req.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET))return response("Invalid signature",400);
 let evt;try{evt=JSON.parse(new TextDecoder().decode(raw))}catch{return response("Invalid event",400)}
 if(evt?.livemode!==true||!/^evt_[A-Za-z0-9]+$/.test(evt.id||""))return response("Invalid event mode",400);
 if(RISK_EVENTS.has(evt.type))return await reconcileRiskEvent(env,evt);
 if(!WEBHOOK_EVENTS.has(evt.type))return response("Ignored",200);
 const snapshot=evt.data?.object,id=snapshot?.id;
 if(snapshot?.metadata?.purpose!=="itchy-lemon-store-live"||!snapshot?.metadata?.owner)return response("Ignored unrelated checkout",200);
 if(!/^cs_live_[A-Za-z0-9]+$/.test(id||""))return response("Invalid session",400);
 if(!liveServiceReady(env))return response("STORE fulfillment not yet available",503);
 const db=env.LIVE_ORDERS,seen=await db.prepare("SELECT event_id FROM live_webhook_events WHERE event_id=?").bind(evt.id).first();
 if(seen)return response("Already processed",200);
 const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(id));
 let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return response("Invalid catalog",400)}
 const owner=s.metadata?.owner;
 if(s.id!==id||s.livemode!==true||s.mode!=="payment"||s.managed_payments?.enabled!==true||s.currency!=="eur"||s.amount_total!==cart.total||s.metadata?.purpose!=="itchy-lemon-store-live"||!/^([a-f0-9]{64})$/.test(owner||"")||s.metadata.skus!==cart.skus.join(","))return response("Session mismatch",400);
 const attempt=await db.prepare("SELECT * FROM live_checkout_attempts WHERE owner_hash=?").bind(owner).first();
 if(attempt){
  if(attempt.skus!==cart.skus.join(",")||attempt.total_cents!==cart.total||(attempt.session_id&&attempt.session_id!==id))return response("Attempt mismatch",400);
  await db.prepare("UPDATE live_checkout_attempts SET session_id=? WHERE owner_hash=? AND session_id IS NULL").bind(id,owner).run();
  const linked=await db.prepare("SELECT session_id FROM live_checkout_attempts WHERE owner_hash=?").bind(owner).first();
  if(linked?.session_id!==id)return response("Attempt mismatch",400);
 }else return response("Order not ready",503);
 const now=Math.floor(Date.now()/1000);
 let outcome="not_paid";
 if(s.status==="complete"&&s.payment_status==="paid"){
  {
   if(!verifySession(s,cart,owner))return response("Session mismatch",400);
   if(!await ensureOrder(env,s,cart,owner))return response("Order not ready",503);
   outcome="paid";
   try{await maybeSendOrderEmail(env,s,cart,owner)}catch{/* email failure cannot revoke payment or interrupt order creation */}
  }
 }
 // Order insertion is idempotent and precedes event acknowledgement, so a failed insert or interrupted retry cannot lose fulfillment.
 await db.prepare("INSERT OR IGNORE INTO live_webhook_events(event_id,session_id,event_type,processed_at,outcome) VALUES(?,?,?,?,?)").bind(evt.id,id,evt.type,now,outcome).run();
 return response("Processed",200);
}

/* Transactional recovery for live orders only. Uses separately provisioned bindings and a dedicated random recovery secret. */
const recoveryKey=async secret=>crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const recoveryEnabled=env=>env.LIVE_EMAIL_ENABLED==="true"&&/^[a-f0-9]{64}$/.test(env.STORE_RECOVERY_SECRET||"")&&!!env.LIVE_ORDERS;
const tokenHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
async function createRecoveryToken(id,expires,secret){
 if(!/^cs_live_[A-Za-z0-9]+$/.test(id)||!Number.isSafeInteger(expires)||!/^[a-f0-9]{64}$/.test(secret||""))throw Error("Invalid recovery input");
 const payload=id+"."+expires;
 return payload+"."+tokenHex(await crypto.subtle.sign("HMAC",await recoveryKey(secret),enc.encode("il-store-live-recovery-v1:"+payload)));
}
async function verifyRecoveryToken(token,secret,now=Math.floor(Date.now()/1000)){
 if(!/^[a-f0-9]{64}$/.test(secret||"")||typeof token!=="string"||token.length>256)return null;
 const match=token.match(/^(cs_live_[A-Za-z0-9]+)\.([0-9]{1,12})\.([a-f0-9]{64})$/);
 if(!match)return null;
 const [,id,expiry,sig]=match,expires=Number(expiry);
 if(!Number.isSafeInteger(expires)||expires<=now||expires>now+86400)return null;
 const valid=await crypto.subtle.verify("HMAC",await recoveryKey(secret),Uint8Array.from(sig.match(/../g),v=>parseInt(v,16)),enc.encode("il-store-live-recovery-v1:"+id+"."+expiry));
 return valid?{id,expires}:null;
}
async function recoveredOrder(env,token,id){
 if(!recoveryEnabled(env))return null;
 const verified=await verifyRecoveryToken(token,env.STORE_RECOVERY_SECRET);
 if(!verified||verified.id!==id)return null;
 const row=await env.LIVE_ORDERS.prepare("SELECT * FROM live_orders WHERE session_id=?").bind(id).first();
 if(row?.mode!=="live"||!/^[a-f0-9]{64}$/.test(row.owner_hash||""))return null;
 if(row.expires_at===verified.expires)return row;
 if(env.LIVE_REISSUE_ENABLED!=="true")return null;
 const grant=await reissueGrant(env.LIVE_ORDERS,row,verified.expires,Math.floor(Date.now()/1000));
 return grant?{...row,reissue:grant}:null;
}
function buildOrderEmail(cart,session,link,terms,consent){
 if(!terms?.content||terms.version!==session.metadata?.terms_version||consent?.terms_version!==terms.version||consent.immediate_delivery!==1||consent.withdrawal_ack!==1||!Number.isSafeInteger(consent.accepted_at)||consent.accepted_at<terms.approved_at)throw Error("Missing durable terms or consent");
 const accepted=new Date(consent.accepted_at*1000).toISOString();
 const rows=cart.skus.map(sku=>{const p=CATALOG[sku];return p.title+" — "+p.format.toUpperCase()+" · "+euro(p.cents)});
 const text=["Thank you for supporting Itchy Lemon.","","Your order is confirmed:",...rows,"","Total: "+euro(cart.total),"","Access your order, Stripe invoice and downloads: "+link,"","The link expires 24 hours after order confirmation. Keep a local copy of the files.","","You requested immediate supply of the digital content and acknowledged that the right of withdrawal is lost once supply begins. This does not affect your statutory rights in case of non-conformity. Terms version: "+session.metadata?.terms_version,"","Consent recorded (UTC): "+accepted,"","Sales and licence terms accepted ("+terms.version+"):",terms.content,"","Product support: https://itchylemon.com/connect/","","ITCHY LEMON"].join("\n");
 const html='<div style="background:#101010;color:#f5f5f5;padding:28px;font:16px Arial,sans-serif"><p style="color:#d8ff3e;font-weight:bold">ITCHY LEMON</p><h1>Thank you for supporting Itchy Lemon.</h1><p>Your order is confirmed.</p><ul>'+rows.map(v=>"<li>"+escapeHtml(v)+"</li>").join("")+'</ul><p><strong>Total: '+escapeHtml(euro(cart.total))+'</strong></p><p><a style="display:inline-block;background:#d8ff3e;color:#101010;padding:12px 20px;text-decoration:none;font-weight:bold" href="'+escapeHtml(link)+'">ACCESS YOUR ORDER</a></p><p>Access your Stripe invoice and downloads within 24 hours of order confirmation.</p><p>Keep a local copy of your purchased files.</p><p>You requested immediate supply of the digital content and acknowledged that the right of withdrawal is lost once supply begins. This does not affect your statutory rights in case of non-conformity. Terms version: '+escapeHtml(session.metadata?.terms_version||"")+'</p><p>Consent recorded (UTC): '+escapeHtml(accepted)+'</p><h2>Sales and licence terms accepted</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapeHtml(terms.content)+'</p><p><a style="color:#d8ff3e" href="https://itchylemon.com/connect/">Product support</a></p></div>';
 return {subject:"Itchy Lemon | Your order confirmation",text,html};
}
async function maybeSendOrderEmail(env,s,cart,owner){
 if(!recoveryEnabled(env)||!mailTransportReady(env)||env.STORE_EMAIL_FROM!=="orders@mail.itchylemon.com")return;
 const to=s.customer_details?.email;
 if(typeof to!=="string"||to.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))return;
 const db=env.LIVE_ORDERS,row=await db.prepare("SELECT * FROM live_orders WHERE session_id=?").bind(s.id).first();
 if(!orderAllowsDelivery(row,s,cart,owner,Math.floor(Date.now()/1000))||!await currentCharge(env,s))return;
 const token=await createRecoveryToken(s.id,row.expires_at,env.STORE_RECOVERY_SECRET);
 const link=env.CHECKOUT_ORIGIN+"/recover#"+token;
 const terms=await archivedTerms(db,s.metadata?.terms_version);
 const consent=await db.prepare("SELECT * FROM live_checkout_consents WHERE owner_hash=?").bind(owner).first();
 if(!terms||!consent)return;
 const message=buildOrderEmail(cart,s,link,terms,consent);
 // At-most-one send attempt per live order. An ambiguous send outcome requires manual reconciliation, not blind retry.
 const claim=await db.prepare("INSERT OR IGNORE INTO live_email_outbox(session_id,status,updated_at) VALUES(?,'sending',?)").bind(s.id,Math.floor(Date.now()/1000)).run();
 if(claim.meta?.changes!==1)return;
 try{
  await sendStoreEmail(env,to,message);
 }catch{
  await db.prepare("UPDATE live_email_outbox SET status='failed_or_unknown',updated_at=? WHERE session_id=?").bind(Math.floor(Date.now()/1000),s.id).run();
  return;
 }
 await db.prepare("UPDATE live_email_outbox SET status='sent',updated_at=? WHERE session_id=?").bind(Math.floor(Date.now()/1000),s.id).run();
}
// Only a trusted, audited D1 queue can initiate support reissues; no public admin route.
function buildReissueEmail(link,expires,session,terms,consent){
 if(!terms?.content||terms.version!==session?.metadata?.terms_version||consent?.terms_version!==terms.version||consent.immediate_delivery!==1||consent.withdrawal_ack!==1||!Number.isSafeInteger(consent.accepted_at)||consent.accepted_at<terms.approved_at)throw Error("Missing durable terms or consent");
 const deadline=new Date(expires*1000).toISOString(),accepted=new Date(consent.accepted_at*1000).toISOString();
 const acknowledgement="You requested immediate supply of the digital content and acknowledged that the right of withdrawal is lost once supply begins. This does not affect your statutory rights in case of non-conformity.";
 const text=["Your existing order access has been renewed. No new purchase was made.","",link,"Access expires: "+deadline+" (UTC).","",acknowledgement,"Terms version: "+terms.version,"Consent recorded (UTC): "+accepted,"","Sales and licence terms accepted ("+terms.version+"):",terms.content,"","Product support: https://itchylemon.com/connect/"].join("\n");
 const html='<div style="background:#101010;color:#f5f5f5;padding:28px;font:16px Arial,sans-serif"><p style="color:#d8ff3e;font-weight:bold">ITCHY LEMON</p><h1>Your renewed order access</h1><p>No new purchase was made.</p><p><a style="color:#d8ff3e" href="'+escapeHtml(link)+'">ACCESS YOUR ORDER</a></p><p>Access expires: '+escapeHtml(deadline)+' (UTC).</p><p>'+escapeHtml(acknowledgement)+'</p><p>Terms version: '+escapeHtml(terms.version)+'</p><p>Consent recorded (UTC): '+escapeHtml(accepted)+'</p><h2>Sales and licence terms accepted</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapeHtml(terms.content)+'</p><p><a style="color:#d8ff3e" href="https://itchylemon.com/connect/">Product support</a></p></div>';
 return {subject:"Itchy Lemon | Your renewed order access",text,html};
}
async function processReissue(env){
 if(env.LIVE_REISSUE_ENABLED!=="true"||!liveServiceReady(env))return;
 const db=env.LIVE_ORDERS,now=Math.floor(Date.now()/1000);
 // One approved case per invocation. A send with unknown outcome is never automatically retried.
 const q=await db.prepare("SELECT * FROM live_reissue_grants WHERE status='queued' ORDER BY approved_at,request_id LIMIT 1").first();
 if(!q)return;
 const reject=async()=>db.prepare("UPDATE live_reissue_grants SET status='rejected',updated_at=? WHERE request_id=? AND status='queued'").bind(now,q.request_id).run();
 if(!Number.isSafeInteger(q.approved_at)||q.approved_at>now||now-q.approved_at>=86400||!q.approved_by||!q.reason){await reject();return}
 const active=await db.prepare("SELECT request_id FROM live_reissue_grants WHERE session_id=? AND status IN ('sending','sent','failed_or_unknown') AND expires_at>? LIMIT 1").bind(q.session_id,now).first();
 if(active){await reject();return}
 const row=await db.prepare("SELECT * FROM live_orders WHERE session_id=?").bind(q.session_id).first();
 if(!row||row.status!=="paid"||row.expires_at>now){await reject();return}
 const session=await stripe(env,"checkout/sessions/"+encodeURIComponent(q.session_id));
 let cart;try{cart=validateCart(session.metadata?.skus?.split(","))}catch{await reject();return}
 const recipient=session.customer_details?.email;
 if(!verifySession(session,cart,row.owner_hash)||!orderIdentityMatches(row,session,cart,row.owner_hash,now)||typeof recipient!=="string"||recipient.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)){await reject();return}
 const attempt=await db.prepare("SELECT * FROM live_checkout_attempts WHERE owner_hash=?").bind(row.owner_hash).first();
 const consent=await db.prepare("SELECT * FROM live_checkout_consents WHERE owner_hash=?").bind(row.owner_hash).first();
 const terms=consent?await archivedTerms(db,consent.terms_version):null;
 if(!attempt||attempt.session_id!==session.id||attempt.skus!==row.skus||attempt.total_cents!==row.total_cents||!consent||consent.terms_version!==session.metadata?.terms_version||consent.immediate_delivery!==1||consent.withdrawal_ack!==1||!terms||!Number.isSafeInteger(consent.accepted_at)||consent.accepted_at<terms.approved_at||consent.accepted_at>now){await reject();return}
 const items=await stripe(env,"checkout/sessions/"+encodeURIComponent(session.id)+"/line_items?limit=100&expand%5B%5D=data.price.product");
 if(!verifyLineItems(items,cart)||!await currentCharge(env,session)){await reject();return}
 const issued=Math.floor(Date.now()/1000),expires=issued+86400;
 // Atomic claim: current ledger still paid, no existing unexpired reissue, no duplicate attempt.
 const claim=await db.prepare("UPDATE live_reissue_grants SET status='sending',issued_at=?,expires_at=?,updated_at=? WHERE request_id=? AND status='queued' AND EXISTS (SELECT 1 FROM live_orders o WHERE o.session_id=live_reissue_grants.session_id AND o.status='paid' AND o.expires_at<=?) AND NOT EXISTS (SELECT 1 FROM live_reissue_grants g WHERE g.session_id=live_reissue_grants.session_id AND g.status IN ('sending','sent','failed_or_unknown') AND g.expires_at>?)").bind(issued,expires,issued,q.request_id,issued,issued).run();
 if(claim.meta?.changes!==1)return;
 try{
  const token=await createRecoveryToken(session.id,expires,env.STORE_RECOVERY_SECRET);
  const message=buildReissueEmail(env.CHECKOUT_ORIGIN+"/recover#"+token,expires,session,terms,consent);
  await sendStoreEmail(env,recipient,message);
 }catch{await db.prepare("UPDATE live_reissue_grants SET status='failed_or_unknown',updated_at=? WHERE request_id=? AND status='sending'").bind(Math.floor(Date.now()/1000),q.request_id).run();return}
 await db.prepare("UPDATE live_reissue_grants SET status='sent',updated_at=? WHERE request_id=? AND status='sending'").bind(Math.floor(Date.now()/1000),q.request_id).run();
}
// Read-only preflight: authenticate the signed link before revealing order status.
async function recoveryStatus(env,token){
 const verified=await verifyRecoveryToken(token,env.STORE_RECOVERY_SECRET);
 if(!verified)return {status:"invalid"};
 const row=await recoveredOrder(env,token,verified.id);if(!row)return {status:"invalid"};
 const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(verified.id));
 let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return {status:"invalid"}}
 if(s.id!==verified.id||!verifySession(s,cart,row.owner_hash)||!orderAllowsDelivery({...row,status:"paid"},s,cart,row.owner_hash,Math.floor(Date.now()/1000),row.reissue))return {status:"invalid"};
 if(typeof s.payment_intent!=="string"||!/^pi_[A-Za-z0-9]+$/.test(s.payment_intent))return {status:"invalid"};
 const pi=await stripe(env,"payment_intents/"+encodeURIComponent(s.payment_intent)+"?expand%5B%5D=latest_charge");
 if(pi?.id!==s.payment_intent||pi.livemode!==true||pi.currency!=="eur"||pi.amount_received!==s.amount_total)return {status:"invalid"};
 const restriction=chargeRestriction(pi,s);
 if(restriction)await persistRestriction(env.LIVE_ORDERS,s.payment_intent,restriction);
 if(restriction==="refunded"||row.status==="refunded")return {status:"refunded"};
 if(restriction||row.status!=="paid"||!chargeAllowsDelivery(pi,s)||env.LIVE_DELIVERY_ENABLED!=="true")return {status:"unavailable"};
 return {status:"ready",verified,s,cart,row};
}
const RECOVERY_MESSAGES={
 invalid:["LINK UNAVAILABLE","This order link is invalid or has expired. Contact product support for help; you do not need to purchase again for a delivery problem."],
 refunded:["ORDER REFUNDED","Your order has been refunded. Downloads are no longer available."],
 unavailable:["ORDER UNAVAILABLE","Your downloads are currently unavailable. Please contact support if you need assistance."]
};
function recoveryNotice(status){
 const [title,message]=RECOVERY_MESSAGES[status]||RECOVERY_MESSAGES.unavailable;
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ITCHY LEMON — Order status</title><body style="background:#101010;color:#f5f5f5;font:16px system-ui;padding:32px"><main style="max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919"><small style="color:#d8ff3e">ITCHY LEMON</small><h1>'+title+'</h1><p>'+message+'</p><p><a href="https://itchylemon.com/connect/" style="color:#d8ff3e" rel="noreferrer">Product support</a></p></main></body></html>',{status:403,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function handleRecovery(req,env){
 if(!recoveryEnabled(env))return response("Recovery unavailable",503);
 const check=new URL(req.url).pathname==="/recover/check";
 if(req.method==="GET"&&!check){
  const scriptNonce=nonce();
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ITCHY LEMON — Open order</title><style>body{background:#101010;color:#f5f5f5;font:16px system-ui;padding:24px}main{max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919}small,h1{color:#d8ff3e}button{background:#d8ff3e;color:#101010;border:0;padding:12px 20px;font-weight:bold;cursor:pointer}[hidden]{display:none!important}</style></head><body><main><small>ITCHY LEMON</small><h1 id="heading">CHECKING YOUR ORDER</h1><p id="message" role="status" aria-live="polite">Please wait while we verify your order.</p><form method="post" action="/recover" hidden id="form"><input type="hidden" name="token" id="token"><button id="open" disabled>OPEN ORDER</button></form><p><a href="https://itchylemon.com/connect/" style="color:#d8ff3e" rel="noreferrer">Product support</a></p><noscript>JavaScript is required to verify this order securely.</noscript></main><script nonce="'+scriptNonce+'">const token=location.hash.slice(1),form=document.getElementById("form"),button=document.getElementById("open"),heading=document.getElementById("heading"),message=document.getElementById("message");const messages='+JSON.stringify(RECOVERY_MESSAGES)+';function show(status){const copy=messages[status]||messages.unavailable;heading.textContent=copy[0];message.textContent=copy[1];form.hidden=true;button.disabled=true;}async function check(){form.hidden=true;button.disabled=true;if(!/^cs_live_[A-Za-z0-9]+\\.[0-9]{1,12}\\.[a-f0-9]{64}$/.test(token)){show("invalid");return;}try{const r=await fetch("/recover/check",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token}),cache:"no-store",credentials:"same-origin"});if(!r.ok){show("unavailable");return;}const result=await r.json();if(result.status!=="ready"){show(result.status);return;}heading.textContent="YOUR ORDER IS READY";message.textContent="Open your order, invoice and downloads.";document.getElementById("token").value=token;form.hidden=false;button.disabled=false;}catch{show("unavailable");}}form.addEventListener("submit",()=>{button.disabled=true;history.replaceState(null,"",location.pathname)});check();window.addEventListener("pageshow",e=>{if(e.persisted)check()});</script></body></html>';
  return new Response(html,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; script-src 'nonce-"+scriptNonce+"'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 }
 if(req.method!=="POST"||req.headers.get("Origin")!==env.CHECKOUT_ORIGIN||!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return response("Forbidden",403);
 const raw=await req.text();if(raw.length>1024)return response("Invalid recovery",403);
 const token=new URLSearchParams(raw).get("token");
 let result;try{result=await recoveryStatus(env,token)}catch{result={status:"unavailable"}}
 if(check)return new Response(JSON.stringify({status:result.status}),{headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
 if(result.status!=="ready")return recoveryNotice(result.status);
 const {verified,s,cart,row}=result;
 if(!await ensureOrder(env,s,cart,row.owner_hash,row.reissue))return recoveryNotice("unavailable");
 return response("Opening order",303,{Location:"/receipt?session_id="+encodeURIComponent(s.id),"Set-Cookie":"__Host-il_live_recovery="+token+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age="+Math.max(1,verified.expires-Math.floor(Date.now()/1000))});
}

// Stable server-derived browser authorization for the same checkout attempt.
async function checkoutAttemptIdentity(attempt,secret){
 if(!/^[a-f0-9]{64}$/.test(attempt||"")||!/^[a-f0-9]{64}$/.test(secret||""))return null;
 const browser=tokenHex(await crypto.subtle.sign("HMAC",await recoveryKey(secret),enc.encode("il-store-live-checkout-attempt-v1:"+attempt)));
 return {browser,owner:await hash(browser)};
}
function attemptMatches(row,cart,now){
 return row&&row.skus===cart.skus.join(",")&&row.total_cents===cart.total&&Number.isSafeInteger(row.created_at)&&row.created_at<=now&&now-row.created_at<86400;
}
function checkoutRedirect(s,cart,owner,browser,origin){
 if(s?.livemode!==true||s.mode!=="payment"||s.managed_payments?.enabled!==true||s.currency!=="eur"||s.amount_total!==cart.total||s.metadata?.purpose!=="itchy-lemon-store-live"||s.metadata?.owner!==owner||s.metadata?.skus!==cart.skus.join(",")||!/^cs_live_[A-Za-z0-9]+$/.test(s.id||""))return response("Invalid checkout session",502);
 let location;
 if(s.status==="complete"&&s.payment_status==="paid")location=origin+"/receipt?session_id="+encodeURIComponent(s.id);
 else if(s.status==="open"&&typeof s.url==="string"&&new URL(s.url).origin==="https://checkout.stripe.com")location=s.url;
 else return response("Checkout is no longer available. Return to STORE and start a new order.",409);
 return response("Redirecting to existing checkout",303,{Location:location,"Set-Cookie":"__Host-il_live="+browser+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400"});
}

function confirmationPage(cart,session,invoice,storeOrigin,deliveryReady=false){
 const tax=session.total_details?.amount_tax;
 const taxLine=Number.isSafeInteger(tax)&&tax>=0&&tax<=cart.total?'<p>VAT included: '+escapeHtml(euro(tax))+'</p>':"";
 const items=cart.skus.map(sku=>{const p=CATALOG[sku];return "<li>"+escapeHtml(p.title+" — "+p.format.toUpperCase()+" · "+euro(p.cents))+"</li>"}).join("");
 const links=invoiceLinks(invoice,session).map(([label,url])=>'<p><a rel="noreferrer" href="'+escapeHtml(url)+'">'+escapeHtml(label)+'</a></p>').join("");
 const downloads=deliveryReady?'<h2>Your downloads</h2>'+entitledMasterSkus(cart).map(sku=>'<p><a href="/download?session_id='+encodeURIComponent(session.id)+'&amp;sku='+encodeURIComponent(sku)+'">Download '+escapeHtml(CATALOG[sku].title+" — "+CATALOG[sku].format.toUpperCase())+'</a></p>').join(""):'<p>Your downloads are not available yet. Refresh to check again.</p>';
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Itchy Lemon — Order confirmation</title><style>body{background:#101010;color:#f5f5f5;font:16px system-ui,sans-serif;margin:0;padding:24px}main{max-width:560px;margin:6vh auto;padding:24px;border:1px solid #444;border-radius:12px;background:#191919}h1,a{color:#d8ff3e}li{margin:12px 0}a{display:inline-block;padding:10px 0}small{color:#bbb}</style></head><body><main><small>ITCHY LEMON · STORE</small><h1>Payment confirmed</h1><p>Your order has been verified by Stripe.</p><ul>'+items+'</ul>'+taxLine+'<h2>Total: '+escapeHtml(euro(cart.total))+'</h2>'+(links||'<p>Your Stripe invoice is not available yet. Refresh this page to check again.</p>')+downloads+'<p>Keep a local copy of your purchased files.</p><p><a href="'+escapeHtml(storeOrigin+'/store/?order=complete')+'">Return to STORE</a></p></main></body></html>';
 return new Response(html,{status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}

export {validateCart,validateNewCart,entitledMasterSkus,verifyPrivateCheckoutProof,verifySession,invoiceLinks,chargeAllowsDelivery,orderAllowsDelivery,verifyWebhookSignature,createRecoveryToken,verifyRecoveryToken,buildOrderEmail,checkoutAttemptIdentity,attemptMatches,checkoutRedirect,liveReady,liveServiceReady,verifyLineItems,limitCustomerRequest,chargeRestriction,persistRestriction,reconcileRiskEvent,archivedTerms,orderIdentityMatches,validReissueGrant,reissueGrant,buildReissueEmail,processReissue};
export default {async scheduled(_event,env){await processReissue(env)},async fetch(req,env){
 try{
  const u=new URL(req.url);
  const ready=liveReady(env);
  if(u.pathname==="/status"&&req.method==="GET"&&u.origin===env.CHECKOUT_ORIGIN&&req.headers.get("Origin")===env.LIVE_STORE_ORIGIN){
   const requested=u.searchParams.get("terms_version");
   const versionReady=ready&&(!requested||requested===env.TERMS_VERSION)&&(!BUNDLE_TERMS_VERSIONS.has(env.TERMS_VERSION)||(/^[a-f0-9]{64}$/.test(env.STORE_PRIVATE_CHECKOUT_SECRET||"")&&!!await archivedTerms(env.LIVE_ORDERS,env.TERMS_VERSION)));
   return new Response(JSON.stringify({ready:versionReady}),{headers:{...headers,"Content-Type":"application/json","Access-Control-Allow-Origin":env.LIVE_STORE_ORIGIN,"Vary":"Origin"}});
  }
  // Receive authenticated Stripe notifications independently of the new-sales gate.
  // Never process STORE fulfillment before all fulfillment prerequisites are ready.
  if(u.origin!==env.CHECKOUT_ORIGIN||!u.origin.startsWith("https://"))return response("Not found",404);
  if(u.pathname==="/webhook"&&req.method==="POST")return await handleWebhook(req,env);
  if(!liveServiceReady(env))return response("Store unavailable",503);
  if(["/checkout","/recover","/recover/check","/receipt","/download"].includes(u.pathname)){
   const limited=await limitCustomerRequest(req,env,u.pathname);if(limited)return limited;
  }
  if(u.pathname==="/recover"||u.pathname==="/recover/check")return await handleRecovery(req,env);
  if(u.pathname==="/checkout"&&req.method==="POST"){
   if(!ready)return response("New orders are temporarily unavailable",503);
   if(req.headers.get("Origin")!==env.LIVE_STORE_ORIGIN)return response("Forbidden",403);
   if(!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return response("Unsupported content",415);
   const raw=await req.text();if(raw.length>1024)return response("Invalid cart",400);
   const data=new URLSearchParams(raw);
   if((privateLiveMode(env)||BUNDLE_TERMS_VERSIONS.has(env.TERMS_VERSION))&&!await verifyPrivateCheckoutProof(data.get("private_checkout_proof"),env.STORE_PRIVATE_CHECKOUT_SECRET))return response("Private checkout session expired or unauthorized. Return to STORE and refresh.",403);
   if(data.get("terms_version")!==env.TERMS_VERSION||data.get("immediate_delivery")!=="yes"||data.get("withdrawal_ack")!=="yes")return response("Digital delivery consent required",400);
   if(!await archivedTerms(env.LIVE_ORDERS,env.TERMS_VERSION))return response("Sales terms temporarily unavailable",503);
   let cart;try{cart=validateNewCart(data.getAll("sku"),env.TERMS_VERSION)}catch{return response("Invalid or overlapping cart",400)}
   const identity=await checkoutAttemptIdentity(data.get("attempt_id"),env.STORE_RECOVERY_SECRET);
   if(!identity)return response("Invalid checkout attempt. Return to STORE and refresh.",400);
   const {browser,owner}=identity;
   if(!env.LIVE_ORDERS)return response("Checkout database unavailable",503);
   const now=Math.floor(Date.now()/1000),db=env.LIVE_ORDERS;
   await db.prepare("INSERT OR IGNORE INTO live_checkout_attempts(owner_hash,skus,total_cents,created_at) VALUES(?,?,?,?)").bind(owner,cart.skus.join(","),cart.total,now).run();
   const attempt=await db.prepare("SELECT * FROM live_checkout_attempts WHERE owner_hash=?").bind(owner).first();
   if(!attemptMatches(attempt,cart,now))return response("Checkout attempt expired or cart changed. Return to STORE and start a new order.",409);
   await db.prepare("INSERT OR IGNORE INTO live_checkout_consents(owner_hash,terms_version,immediate_delivery,withdrawal_ack,accepted_at) VALUES(?,?,1,1,?)").bind(owner,env.TERMS_VERSION,now).run();
   const consent=await db.prepare("SELECT * FROM live_checkout_consents WHERE owner_hash=?").bind(owner).first();
   if(!consent||consent.terms_version!==env.TERMS_VERSION||consent.immediate_delivery!==1||consent.withdrawal_ack!==1)return response("Consent changed. Start a new order.",409);
   if(attempt.session_id){
    const previous=await stripe(env,"checkout/sessions/"+encodeURIComponent(attempt.session_id));
    if(previous.id!==attempt.session_id)return response("Invalid checkout session",502);
    return checkoutRedirect(previous,cart,owner,browser,u.origin);
   }
   const body=new URLSearchParams({mode:"payment","managed_payments[enabled]":"true",success_url:u.origin+"/receipt?session_id={CHECKOUT_SESSION_ID}",cancel_url:env.LIVE_STORE_ORIGIN+"/store/","metadata[purpose]":"itchy-lemon-store-live","metadata[owner]":owner,"metadata[skus]":cart.skus.join(","),"metadata[terms_version]":env.TERMS_VERSION});
   cart.skus.forEach((sku,i)=>{const p=CATALOG[sku],k="line_items["+i+"]";body.set(k+"[quantity]","1");body.set(k+"[price_data][currency]","eur");body.set(k+"[price_data][unit_amount]",String(p.cents));body.set(k+"[price_data][product_data][name]","ITCHY LEMON – "+p.title+" – "+p.format.toUpperCase());if(!sku.startsWith("collection:"))body.set(k+"[price_data][product_data][images][0]","https://itchy-lemon-store-preview.itchylemon-booking.workers.dev/store/"+sku.split(":")[0]+"/cover");body.set(k+"[price_data][product_data][metadata][store_sku]",sku);body.set(k+"[price_data][product_data][tax_code]","txcd_10401100");body.set(k+"[price_data][tax_behavior]","inclusive")});
   let s;try{s=await stripe(env,"checkout/sessions",body,owner)}catch(e){if(e?.stripeDiagnostic?.status===409)return response("Checkout already being created. Return to STORE and retry the same cart.",409);throw e}
   const redirect=checkoutRedirect(s,cart,owner,browser,u.origin);
   if(redirect.status!==303)return redirect;
   await db.prepare("UPDATE live_checkout_attempts SET session_id=? WHERE owner_hash=? AND (session_id IS NULL OR session_id=?)").bind(s.id,owner,s.id).run();
   const linked=await db.prepare("SELECT session_id FROM live_checkout_attempts WHERE owner_hash=?").bind(owner).first();
   if(linked?.session_id!==s.id)return response("Checkout attempt conflict",409);
   return redirect;
  }
  if((u.pathname==="/receipt"||u.pathname==="/download")&&req.method==="GET"){
   const id=u.searchParams.get("session_id")||"",browser=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_live=([a-f0-9]{64})(?:;|$)/)?.[1];
   const recovery=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_live_recovery=(cs_live_[A-Za-z0-9]+\.[0-9]{1,12}\.[a-f0-9]{64})(?:;|$)/)?.[1];
   if((!browser&&!recovery)||!/^cs_live_[A-Za-z0-9]+$/.test(id))return response("Forbidden",403);
   const recovered=recovery?await recoveredOrder(env,recovery,id):null;
   if(!browser&&!recovered)return response("Forbidden",403);
   const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(id));
   let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return response("Forbidden",403)}
   const browserOwner=browser?await hash(browser):null;
   const owner=browserOwner===s.metadata?.owner?browserOwner:recovered?.owner_hash;
   if(!owner||s.id!==id||!verifySession(s,cart,owner))return response("Payment not verified",403);
   if(u.pathname==="/download"){
    const sku=u.searchParams.get("sku")||"";
    if(!entitledMasterSkus(cart).includes(sku)||!await ensureOrder(env,s,cart,owner,recovered?.owner_hash===owner?recovered.reissue:null))return response("Download not authorized",403);
    const master=MASTER_OBJECTS[sku],p=CATALOG[sku];
    if(!master||!p||!env.LIVE_MASTERS)return response("File unavailable",503);
    const object=await env.LIVE_MASTERS.get(master.key);
    if(!object||object.size!==master.size||object.etag!==master.etag)return response("File unavailable",503);
    await env.LIVE_ORDERS.prepare("INSERT OR IGNORE INTO live_downloads(session_id,sku,downloaded_at) VALUES(?,?,?)").bind(id,sku,Math.floor(Date.now()/1000)).run();
    return new Response(object.body,{headers:{...headers,"Cache-Control":"private, no-store","Content-Type":p.format==="wav"?"audio/wav":"audio/mpeg","Content-Disposition":'attachment; filename="ITCHY LEMON - '+p.title+'.'+p.format+'"',"Content-Length":String(object.size)}});

   }
   let deliveryReady=false;try{deliveryReady=await ensureOrder(env,s,cart,owner,recovered?.owner_hash===owner?recovered.reissue:null)}catch{}
   let invoice=null;
   if(typeof s.invoice==="string"&&/^in_[A-Za-z0-9]+$/.test(s.invoice)){try{invoice=await stripe(env,"invoices/"+encodeURIComponent(s.invoice))}catch{}}
   return confirmationPage(cart,s,invoice,env.LIVE_STORE_ORIGIN,deliveryReady);
  }
  return response("Not found",404);
 }catch(e){if(e?.stripeDiagnostic){const d=e.stripeDiagnostic;return response("Store temporarily unavailable — Stripe HTTP "+d.status+"; code: "+d.code+"; param: "+d.param+"; request: "+d.request,502)}return response("Store temporarily unavailable — Worker error",503)}
}};

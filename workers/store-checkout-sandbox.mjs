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
 if(!r.ok)throw Error("Stripe request failed");
 return r.json();
}
export {validateCart,verifySession};
export default {async fetch(req,env){
 try{
  if(env.CHECKOUT_SANDBOX_ENABLED!=="true"||!/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_KEY||""))return response("Checkout sandbox disabled",503);
  const u=new URL(req.url);
  // Only an explicitly configured HTTPS sandbox origin can receive requests.
  if(u.origin!==env.CHECKOUT_ORIGIN||!u.origin.startsWith("https://"))return response("Not found",404);
  if(u.pathname==="/checkout"&&req.method==="POST"){
   if(req.headers.get("Origin")!==env.STORE_PREVIEW_ORIGIN)return response("Forbidden",403);
   if(!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return response("Unsupported content",415);
   const raw=await req.text();if(raw.length>1024)return response("Invalid cart",400);
   const data=new URLSearchParams(raw);
   let cart;try{cart=validateCart(data.getAll("sku"))}catch{return response("Invalid cart",400)}
   const browser=nonce(),owner=await hash(browser);
   const body=new URLSearchParams({mode:"payment",ui_mode:"hosted_page",origin_context:"web","managed_payments[enabled]":"true",success_url:u.origin+"/receipt?session_id={CHECKOUT_SESSION_ID}",cancel_url:env.STORE_PREVIEW_ORIGIN+"/store/","metadata[purpose]":"itchy-lemon-store-test","metadata[owner]":owner,"metadata[skus]":cart.skus.join(",")});
   cart.skus.forEach((sku,i)=>{const p=CATALOG[sku],k="line_items["+i+"]";body.set(k+"[quantity]","1");body.set(k+"[price_data][currency]","eur");body.set(k+"[price_data][unit_amount]",String(p.cents));body.set(k+"[price_data][product_data][name]","ITCHY LEMON – "+p.title+" – "+p.format.toUpperCase());body.set(k+"[price_data][product_data][images][0]","https://itchy-lemon-store-preview.itchylemon-booking.workers.dev/store/"+sku.split(":")[0]+"/cover");body.set(k+"[price_data][product_data][tax_code]","txcd_10401100");body.set(k+"[price_data][tax_behavior]","inclusive")});
   const s=await stripe(env,"checkout/sessions",body,owner);
   if(s.livemode!==false||s.managed_payments?.enabled!==true||!/^cs_test_[A-Za-z0-9]+$/.test(s.id||"")||new URL(s.url).origin!=="https://checkout.stripe.com")return response("Invalid test session",502);
   return response("Redirecting to Stripe test checkout",303,{Location:s.url,"Set-Cookie":"__Host-il_sandbox="+browser+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400"});
  }
  if(u.pathname==="/receipt"&&req.method==="GET"){
   const id=u.searchParams.get("session_id")||"",browser=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-il_sandbox=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(!browser||!/^cs_test_[A-Za-z0-9]+$/.test(id))return response("Forbidden",403);
   const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(id));
   let cart;try{cart=validateCart(s.metadata?.skus?.split(","))}catch{return response("Forbidden",403)}
   if(s.id!==id||!verifySession(s,cart,await hash(browser)))return response("Payment not verified",403);
   return response("ITCHY LEMON STORE — TEST RECEIPT ONLY\n"+cart.skus.join("\n")+"\nEUR "+(cart.total/100).toFixed(2)+"\nNo actual payment or commercial audio download.",200,{"Content-Disposition":'attachment; filename="ITCHY-LEMON-TEST-RECEIPT.txt"'});
  }
  return response("Not found",404);
 }catch{return response("Checkout sandbox unavailable",503)}
}};

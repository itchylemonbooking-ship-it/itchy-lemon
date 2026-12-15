import {test} from "node:test";
import assert from "node:assert/strict";
import worker,{validateCart,verifySession,invoiceLinks,chargeAllowsDelivery,orderAllowsDelivery,verifyWebhookSignature,createRecoveryToken,verifyRecoveryToken,buildOrderEmail,checkoutAttemptIdentity,attemptMatches,checkoutRedirect} from "./store-checkout-sandbox.mjs";
test("catalog prices",()=>assert.equal(validateCart(["amsterdam:mp3","wideopen:wav"]).total,448));
for(const [i,cart] of [[],["amsterdam:stem"],["amsterdam:mp3","amsterdam:mp3"],["__proto__"],["blasted:mp3:1"],null].entries())test("reject invalid cart "+i,()=>assert.throws(()=>validateCart(cart)));
const cart=validateCart(["blasted:wav"]),owner="test-owner",session={livemode:false,mode:"payment",managed_payments:{enabled:true},status:"complete",payment_status:"paid",currency:"eur",amount_total:299,amount_subtotal:299,created:Math.floor(Date.now()/1000),metadata:{purpose:"itchy-lemon-store-test",owner,skus:"blasted:wav"}};
test("verified paid test session",()=>assert.equal(verifySession(session,cart,owner),true));
for(const [i,change] of [{livemode:true},{payment_status:"unpaid"},{status:"open"},{amount_total:1},{currency:"usd"},{amount_subtotal:300},{managed_payments:{enabled:false}},{managed_payments:null},{created:0},{metadata:{...session.metadata,owner:"other"}},{metadata:{...session.metadata,skus:"amsterdam:wav"}},{metadata:{...session.metadata,purpose:"other"}}].entries())test("reject invalid session "+i,()=>assert.equal(verifySession({...session,...change},cart,owner),false));
test("disabled by default",async()=>assert.equal((await worker.fetch(new Request("https://checkout.example/receipt"),{})).status,503));
test("reject live key",async()=>assert.equal((await worker.fetch(new Request("https://checkout.example/receipt"),{CHECKOUT_SANDBOX_ENABLED:"true",STRIPE_TEST_KEY:"sk_live_example",CHECKOUT_ORIGIN:"https://checkout.example"})).status,503));
test("reject missing browser owner",async()=>assert.equal((await worker.fetch(new Request("https://checkout.example/receipt?session_id=cs_test_example"),{CHECKOUT_SANDBOX_ENABLED:"true",STRIPE_TEST_KEY:"sk_test_example",CHECKOUT_ORIGIN:"https://checkout.example"})).status,403));

test("inclusive tax may reduce subtotal without changing final price",()=>assert.equal(verifySession({...session,amount_subtotal:243},cart,owner),true));

const invoiceSession={invoice:"in_test",amount_total:299};
const paidInvoice={id:"in_test",livemode:false,status:"paid",currency:"eur",amount_paid:299,hosted_invoice_url:"https://invoice.stripe.com/i/test",invoice_pdf:"https://pay.stripe.com/invoice/test/pdf"};
test("receipt exposes only matching paid sandbox invoice",()=>assert.equal(invoiceLinks(paidInvoice,invoiceSession).length,2));
for(const [i,change] of [{id:"in_other"},{livemode:true},{status:"open"},{amount_paid:1},{currency:"usd"}].entries())test("reject mismatched receipt "+i,()=>assert.deepEqual(invoiceLinks({...paidInvoice,...change},invoiceSession),[]));
test("reject non-Stripe invoice URL",()=>assert.deepEqual(invoiceLinks({...paidInvoice,hosted_invoice_url:"https://evil.example/",invoice_pdf:"javascript:alert(1)"},invoiceSession),[]));

const deliverySession={id:"cs_test_order",payment_intent:"pi_order",amount_total:299};
const intent={id:"pi_order",livemode:false,status:"succeeded",currency:"eur",amount_received:299,latest_charge:{paid:true,refunded:false,amount_refunded:0,disputed:false}};
test("allow succeeded unrefunded test charge",()=>assert.equal(chargeAllowsDelivery(intent,deliverySession),true));
for(const [i,change] of [{livemode:true},{status:"processing"},{amount_received:1},{id:"pi_other"},{latest_charge:{...intent.latest_charge,refunded:true}},{latest_charge:{...intent.latest_charge,amount_refunded:1}},{latest_charge:{...intent.latest_charge,disputed:true}}].entries())test("reject unsafe delivery charge "+i,()=>assert.equal(chargeAllowsDelivery({...intent,...change},deliverySession),false));
const orderNow=100000, order={mode:"test",session_id:deliverySession.id,owner_hash:owner,skus:cart.skus.join(","),total_cents:cart.total,paid_at:orderNow-60,expires_at:orderNow+3600};
test("allow matching unexpired order",()=>assert.equal(orderAllowsDelivery(order,deliverySession,cart,owner,orderNow),true));
for(const [i,change] of [{owner_hash:"other"},{mode:"live"},{session_id:"cs_test_other"},{skus:"amsterdam:wav"},{total_cents:1},{expires_at:orderNow},{paid_at:orderNow+60},{expires_at:orderNow+86401}].entries())test("reject unsafe order "+i,()=>assert.equal(orderAllowsDelivery({...order,...change},deliverySession,cart,owner,orderNow),false));


import {createHmac, webcrypto} from "node:crypto";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const stamp=1700000000, secret="whsec_FakeTestOnly123", payload='{"id":"evt_test","livemode":false}';
const raw=new TextEncoder().encode(payload);
const sign=(body,time=stamp,key=secret)=>"t="+time+",v1="+createHmac("sha256",key).update(time+"."+body).digest("hex");
test("accept correctly signed webhook",async()=>assert.equal(await verifyWebhookSignature(raw,sign(payload),secret,stamp),true));
test("reject altered webhook",async()=>assert.equal(await verifyWebhookSignature(new TextEncoder().encode(payload+" "),sign(payload),secret,stamp),false));
test("reject expired signature",async()=>assert.equal(await verifyWebhookSignature(raw,sign(payload),secret,stamp+301),false));
test("reject wrong signing key",async()=>assert.equal(await verifyWebhookSignature(raw,sign(payload,stamp,"whsec_OtherFake123"),secret,stamp),false));
test("reject missing signature",async()=>assert.equal(await verifyWebhookSignature(raw,null,secret,stamp),false));
test("reject unsigned webhook route",async()=>assert.equal((await worker.fetch(new Request("https://checkout.example/webhook",{method:"POST",body:payload}),{CHECKOUT_SANDBOX_ENABLED:"true",STRIPE_TEST_KEY:"sk_test_example",CHECKOUT_ORIGIN:"https://checkout.example",WEBHOOK_SANDBOX_ENABLED:"true",STRIPE_WEBHOOK_SECRET:secret,TEST_ORDERS:{}})).status,400));

const recoverySecret="a".repeat(64), recoveryNow=1700000000, recoveryId="cs_test_Recovery123", recoveryExpiry=recoveryNow+3600;
test("signed recovery token identifies only its order",async()=>{
 const token=await createRecoveryToken(recoveryId,recoveryExpiry,recoverySecret);
 assert.deepEqual(await verifyRecoveryToken(token,recoverySecret,recoveryNow),{id:recoveryId,expires:recoveryExpiry});
 assert.equal(await verifyRecoveryToken(token.replace(recoveryId,"cs_test_Other123"),recoverySecret,recoveryNow),null);
 assert.equal(await verifyRecoveryToken(token,recoverySecret,recoveryExpiry),null);
 assert.equal(await verifyRecoveryToken(token,"b".repeat(64),recoveryNow),null);
 assert.equal(await verifyRecoveryToken(token.replace(String(recoveryExpiry),String(recoveryExpiry+600)),recoverySecret,recoveryNow),null);
});
test("confirmation email uses order link and no Original Mix",()=>{
 const message=buildOrderEmail(cart,session,"https://checkout.example/recover#example");
 assert.match(message.subject,/order confirmation/);
 assert.match(message.text,/BLASTED/);
 assert.match(message.html,/ACCESS YOUR ORDER/);
 assert.doesNotMatch(message.text,/Original Mix/);
});
test("recovery disabled by default",async()=>{
 const req=new Request("https://checkout.example/recover");
 assert.equal((await worker.fetch(req,{CHECKOUT_SANDBOX_ENABLED:"true",STRIPE_TEST_KEY:"sk_test_example",CHECKOUT_ORIGIN:"https://checkout.example"})).status,503);
});

test("checkout attempt identity is stable and bound to secret",async()=>{
 const id="c".repeat(64), secret="d".repeat(64);
 const one=await checkoutAttemptIdentity(id,secret);
 assert.deepEqual(one,await checkoutAttemptIdentity(id,secret));
 assert.notEqual(one.owner,(await checkoutAttemptIdentity("e".repeat(64),secret)).owner);
 assert.notEqual(one.owner,(await checkoutAttemptIdentity(id,"f".repeat(64))).owner);
 assert.equal(await checkoutAttemptIdentity("bad",secret),null);
});
test("checkout attempt rejects changed cart and expiry",()=>{
 const now=1700000000, row={skus:cart.skus.join(","),total_cents:cart.total,created_at:now-1};
 assert.equal(attemptMatches(row,cart,now),true);
 assert.equal(attemptMatches(row,validateCart(["amsterdam:mp3"]),now),false);
 assert.equal(attemptMatches({...row,created_at:now-86400},cart,now),false);
});
test("completed checkout attempt returns receipt instead of another payment",()=>{
 const s={...session,id:"cs_test_Idempotency123"};
 const r=checkoutRedirect(s,cart,owner,"a".repeat(64),"https://checkout.example");
 assert.equal(r.status,303);
 assert.equal(r.headers.get("Location"),"https://checkout.example/receipt?session_id="+s.id);
});

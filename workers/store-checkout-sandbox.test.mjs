import {test} from "node:test";
import assert from "node:assert/strict";
import worker,{validateCart,verifySession,invoiceLinks} from "./store-checkout-sandbox.mjs";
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

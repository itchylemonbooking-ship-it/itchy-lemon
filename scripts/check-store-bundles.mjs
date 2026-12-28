import assert from "node:assert/strict";
import { validateCart, validateNewCart, entitledMasterSkus, verifyLineItems, verifyPrivateCheckoutProof } from "../workers/store-live-checkout.mjs";
const version="1.1-public-20261222", legacy="1.0-public-20261221", slugs=["amsterdam","blasted","inmyveins","wideopen"];
for(const slug of slugs){
 const dual=validateNewCart([slug+":dual"],version);
 assert.equal(dual.total,199);
 assert.deepEqual(entitledMasterSkus(dual),[slug+":mp3",slug+":wav"]);
 assert.equal(validateCart([slug+":mp3"]).total,149);
 assert.equal(validateCart([slug+":wav"]).total,299);
 assert.deepEqual(entitledMasterSkus(validateCart([slug+":mp3"])),[slug+":mp3"]);
 assert.throws(()=>validateNewCart([slug+":mp3"],version));
 assert.throws(()=>validateNewCart([slug+":dual"],legacy));
 assert.throws(()=>validateNewCart(["collection:2026",slug+":dual"],version));
}
const collection=validateNewCart(["collection:2026"],version);
assert.equal(collection.total,599);
assert.deepEqual(entitledMasterSkus(collection),slugs.flatMap(s=>[s+":mp3",s+":wav"]).sort());
assert.equal(validateNewCart(slugs.map(s=>s+":dual"),version).total,796);
assert.throws(()=>validateNewCart(["collection:2026","collection:2026"],version));
assert.throws(()=>validateNewCart(["invalid:sku"],version));
assert.throws(()=>validateNewCart(["collection:2026"],legacy));
assert.equal(validateNewCart(["amsterdam:mp3"],legacy).total,149);
const line=(sku,title,format,cents)=>({quantity:1,currency:"eur",amount_total:cents,price:{currency:"eur",tax_behavior:"inclusive",unit_amount:cents,product:{metadata:{store_sku:sku},name:"ITCHY LEMON – "+title+" – "+format,tax_code:"txcd_10401100"}}});
assert(verifyLineItems({has_more:false,data:[line("collection:2026","2026 Collection","WAV + MP3",599)]},collection));
assert(!verifyLineItems({has_more:false,data:[line("collection:2026","2026 Collection","WAV + MP3",199)]},collection));
assert(verifyLineItems({has_more:false,data:[line("amsterdam:dual","AMSTERDAM","WAV + MP3",199)]},validateNewCart(["amsterdam:dual"],version)));
assert(verifyLineItems({has_more:false,data:[line("amsterdam:mp3","AMSTERDAM","MP3",149)]},validateCart(["amsterdam:mp3"])));
assert.equal(await verifyPrivateCheckoutProof("", "a".repeat(64)),false);
console.log("New and legacy catalogue, price, entitlements, overlapping cart, Stripe line-items and missing proof: passed.");

const v2="1.2-public-20261228", five=[...slugs,"chemtrails"];
const chem=validateNewCart(["chemtrails:dual"],v2);
assert.equal(chem.total,199);
assert.deepEqual(entitledMasterSkus(chem),["chemtrails:mp3","chemtrails:wav"]);
assert.throws(()=>validateNewCart(["chemtrails:dual"],version));
assert.throws(()=>validateNewCart(["chemtrails:mp3"],v2));
assert.throws(()=>validateNewCart(["chemtrails:wav"],legacy));
const newCollection=validateNewCart(["collection:2026-v2"],v2);
assert.equal(newCollection.total,599);
assert.deepEqual(entitledMasterSkus(newCollection),five.flatMap(s=>[s+":mp3",s+":wav"]).sort());
assert.equal(entitledMasterSkus(collection).length,8);
assert.throws(()=>validateNewCart(["collection:2026"],v2));
assert.throws(()=>validateNewCart(["collection:2026-v2"],version));
for(const slug of five){assert.throws(()=>validateNewCart(["collection:2026-v2",slug+":dual"],v2));}
assert.equal(validateNewCart(five.map(s=>s+":dual"),v2).total,995);
assert(verifyLineItems({has_more:false,data:[line("chemtrails:dual","CHEMTRAILS","WAV + MP3",199)]},chem));
assert(verifyLineItems({has_more:false,data:[line("collection:2026-v2","2026 Collection","WAV + MP3",599)]},newCollection));
console.log("CHEMTRAILS and new collection; historical 8-file entitlements preserved: passed.");

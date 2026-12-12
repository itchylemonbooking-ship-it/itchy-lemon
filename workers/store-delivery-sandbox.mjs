// Secure delivery sandbox primitive: no production master access.
// Database schema is exported for a future isolated test D1 database.
// Provisioning and webhook fulfillment are deliberately not activated.
export const schema = `
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, stripe_session_id TEXT NOT NULL UNIQUE,
 mode TEXT NOT NULL CHECK(mode='test'),
 payment_status TEXT NOT NULL CHECK(payment_status IN ('pending','paid','refunded','disputed')),
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
 order_id TEXT NOT NULL REFERENCES orders(id), sku TEXT NOT NULL,
 PRIMARY KEY (order_id,sku)
);
CREATE TABLE IF NOT EXISTS download_grants (
 token_hash TEXT PRIMARY KEY, order_id TEXT NOT NULL, sku TEXT NOT NULL,
 issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(order_id,sku) REFERENCES order_items(order_id,sku),
 CHECK(expires_at>issued_at AND expires_at-issued_at<=86400)
);
`;
function grantAllowed(row,now){return row?.mode==="test"&&row.payment_status==="paid"&&row.revoked===0&&Number.isSafeInteger(row.expires_at)&&row.expires_at>now&&row.issued_at<=now&&row.expires_at-row.issued_at<=86400&&/^(amsterdam|blasted|inmyveins|wideopen):(mp3|wav)$/.test(row.sku)}
export {grantAllowed};
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Type":"text/plain; charset=utf-8"};
const respond=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
export async function downloadFixture(req,env){
 if(env.DELIVERY_SANDBOX_ENABLED!=="true"||!env.TEST_ORDERS)return respond("Delivery sandbox disabled",503);
 if(req.method!=="GET")return respond("Method not allowed",405);
 const url=new URL(req.url);
 if(url.origin!==env.CHECKOUT_ORIGIN||url.pathname!=="/download"||url.search)return respond("Not found",404);
 // Bearer token in authorization header, never query parameters, logs or plaintext storage.
 const token=(req.headers.get("Authorization")||"").match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)return respond("Invalid grant",403);
 try{
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
  const row=await env.TEST_ORDERS.prepare("SELECT o.mode,o.payment_status,g.revoked,g.issued_at,g.expires_at,g.sku FROM download_grants g JOIN orders o ON o.id=g.order_id JOIN order_items i ON i.order_id=g.order_id AND i.sku=g.sku WHERE g.token_hash=?").bind(digest).first();
  if(!grantAllowed(row,Math.floor(Date.now()/1000)))return respond("Invalid or expired grant",403);
  // Only test text; this module has no R2 binding or access to commercial assets.
  return respond("ITCHY LEMON STORE — TEST DOWNLOAD ONLY\n"+row.sku,200,{"Content-Disposition":'attachment; filename="ITCHY-LEMON-TEST-DOWNLOAD.txt"'});
 }catch{return respond("Delivery unavailable",503)}
}

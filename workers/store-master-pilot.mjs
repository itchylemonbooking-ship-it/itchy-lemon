// Private, single-order master delivery pilot. No public routes or live payments.
// Only the exact previously validated sandbox order and SKU are allowed.
const pilotId="cs_test_b0oPmQgrhDVAMfK4Icv7v8djyOc4bHO0GmTonKWo7iSwfKzGGiVOVsykcO";
const sku="wideopen:wav";
const key="wav/ITCHY LEMON - WIDE OPEN (Original Mix).wav";
const deny=()=>new Response("Forbidden",{status:403,headers:{"Cache-Control":"no-store"}});
export default {async fetch(req,env){
 if(env.MASTER_PILOT_ENABLED!=="true"||!env.MASTERS||!env.TEST_ORDERS||req.method!=="POST"||new URL(req.url).pathname!=="/pilot")return deny();
 const body=await req.json().catch(()=>null);
 if(body?.session_id!==pilotId||body?.sku!==sku||!/^([a-f0-9]{64})$/.test(body?.owner||""))return deny();
 const row=await env.TEST_ORDERS.prepare("SELECT * FROM sandbox_orders WHERE session_id=?").bind(pilotId).first();
 if(row?.mode!=="test"||row.owner_hash!==body.owner||row.skus!=="inmyveins:mp3,wideopen:wav"||row.total_cents!==448||row.expires_at<=Math.floor(Date.now()/1000))return deny();
 const object=await env.MASTERS.get(key);
 if(!object||object.size!==121601636||object.etag!=="b167ea1e9b023713371d881c8b943e4e")return new Response("File unavailable",{status:503,headers:{"Cache-Control":"no-store"}});
 await env.TEST_ORDERS.prepare("INSERT OR IGNORE INTO sandbox_master_pilot_downloads(session_id,sku,requested_at) VALUES(?,?,?)").bind(pilotId,sku,Math.floor(Date.now()/1000)).run();
 return new Response(object.body,{headers:{"Content-Type":"audio/wav","Content-Disposition":'attachment; filename="ITCHY LEMON - WIDE OPEN.wav"',"Content-Length":String(object.size),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}};

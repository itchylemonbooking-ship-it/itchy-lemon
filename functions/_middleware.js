// Server-side access control for the STORE; public MUSIC release is opt-in.
// No credentials in source; missing/invalid secret fails closed.
const enc = new TextEncoder();
const privateHeaders = {
  "Cache-Control":"private, no-store, max-age=0",
  "X-Robots-Tag":"noindex, nofollow",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer",
  "X-Frame-Options":"DENY",
  "Vary":"Authorization",
};
function denied(status=401) {
  const headers = {...privateHeaders,"Content-Type":"text/plain; charset=utf-8"};
  if(status===401) headers["WWW-Authenticate"]='Basic realm="ITCHY LEMON STORE", charset="UTF-8"';
  return new Response(status===401?"Private STORE. Authentication required.":"Private STORE temporarily unavailable.",{status,headers});
}
async function matches(a,b) {
  const [x,y]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(a)),crypto.subtle.digest("SHA-256",enc.encode(b))]);
  const aa=new Uint8Array(x),bb=new Uint8Array(y);
  let diff=0;for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];return diff===0;
}
async function privateCheckoutProof(secret) {
  if(typeof secret!=="string"||!/^[a-f0-9]{64}$/.test(secret))return null;
  const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
  const message=Math.floor(Date.now()/1000)+"."+hex(crypto.getRandomValues(new Uint8Array(32)));
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=hex(await crypto.subtle.sign("HMAC",key,enc.encode("il-private-checkout-v1:"+message)));
  return message+"."+sig;
}
export async function onRequest(ctx) {
  let path;
  try {path=decodeURIComponent(new URL(ctx.request.url).pathname).toLowerCase();}catch{return denied(503)}
  if(!(path==="/store"||path==="/store.html"||path.startsWith("/store/")))return ctx.next();
  // Explicit, reversible MUSIC-only release. Preview hosts and MERCH stay protected.
  // Leave unset until the public checkout and immutable public terms are ready.
  const url = new URL(ctx.request.url);
  // Temporary, token-bound responsive recording viewport (production MERCH GET only).
  if(ctx.request.method==="GET" && url.origin==="https://itchylemon.com" && url.pathname==="/store/merch/" && Date.now()<1798895248741){
    const key=url.searchParams.get("reel_capture")||"";
    const view=url.searchParams.get("viewport");
    if(/^[A-Za-z0-9_-]{43}$/.test(key) && (view==="mobile"||view==="frame")){
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(key))),b=>b.toString(16).padStart(2,"0")).join("");
      if(await matches(digest,"16026c9fcdb3b7dbfbd237b07b2c6274b9faf05aa8130e882ea40497de59997e")){
        if(view==="mobile"){
          const frame="/store/merch/?reel_capture="+encodeURIComponent(key)+"&viewport=frame";
          return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>MERCH mobile recording viewport</title><style>html,body{height:100%;margin:0;background:#050609;overflow:hidden}body{display:grid;place-items:center}iframe{display:block;width:min(510px,56.25vh);height:min(906.667px,100vh);border:0;background:#0b0d12}</style></head><body><iframe title="MERCH mobile shop" referrerpolicy="no-referrer" src="'+frame+'"></iframe></body></html>',{headers:{...privateHeaders,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
        }
        const response=await ctx.next();
        const headers=new Headers(response.headers);
        for(const [key,value] of Object.entries(privateHeaders))headers.set(key,value);
        headers.set("X-Frame-Options","SAMEORIGIN");
        // Preserve other CSP directives; only this token-gated frame allows same-origin embedding.
        const csp=(headers.get("Content-Security-Policy")||"").split(";").map(s=>s.trim()).filter(s=>s&&!/^frame-ancestors\b/i.test(s));
        csp.push("frame-ancestors 'self'");headers.set("Content-Security-Policy",csp.join("; "));
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
    }
  }
  const publicMusicPaths = new Set(["/store", "/store/", "/store.html", "/store/index.html", "/store/terms", "/store/terms/", "/store/terms.html", "/store/terms/index.html"]);
  if(ctx.env.STORE_PUBLIC_RELEASE==="true" && url.origin==="https://itchylemon.com" && publicMusicPaths.has(url.pathname)){
    const response=await ctx.next();
    const headers=new Headers(response.headers);
    headers.set("Cache-Control","no-store, max-age=0");
    headers.set("X-Content-Type-Options","nosniff");
    headers.set("Referrer-Policy","strict-origin");
    headers.set("X-Frame-Options","DENY");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
  const password=ctx.env.STORE_PRIVATE_PASSWORD;
  if(typeof password!=="string"||password.length<16||password.length>128||/[\r\n]/.test(password))return denied(503);
  const authorization=ctx.request.headers.get("Authorization")||"";
  if(!/^Basic [A-Za-z0-9+/=]+$/i.test(authorization)||authorization.length>1024)return denied();
  let supplied;
  try{const raw=atob(authorization.slice(6));supplied=new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));}catch{return denied()}
  if(!await matches(supplied,"itchylemon:"+password))return denied();
  const response=await ctx.next();
  const headers=new Headers(response.headers);
  for(const [key,value] of Object.entries(privateHeaders))headers.set(key,value);
  // Preserve only the HTTPS origin for authorized cross-origin checkout form POSTs.
  headers.set("Referrer-Policy","strict-origin");
  const result=new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  if(new URL(ctx.request.url).origin==="https://itchylemon.com" && new Set(["/store","/store/","/store.html","/store/index.html","/store/collections","/store/collections/","/store/collections.html","/store/collections/index.html","/store/producer-tools","/store/producer-tools/","/store/producer-tools.html","/store/producer-tools/index.html"]).has(path) && result.status===200 && result.headers.get("Content-Type")?.includes("text/html")){
    const proof=await privateCheckoutProof(ctx.env.STORE_PRIVATE_CHECKOUT_SECRET);
    if(proof)return new HTMLRewriter().on('input[name="private_checkout_proof"]',{element(el){el.setAttribute("value",proof)}}).transform(result);
  }
  return result;
}

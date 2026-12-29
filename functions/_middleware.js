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
  // Temporary capture access restricted to one preview hostname, GET and explicit expiry.
  if (new URL(ctx.request.url).origin === "https://preview-merch-reel-20261229.itchy-lemon.pages.dev" &&
      new URL(ctx.request.url).pathname === "/store/merch/" &&
      ctx.request.method === "GET" && Date.now() < Date.parse("2026-12-30T00:00:00Z")) {
    const capture = ctx.request.headers.get("X-IL-Reel-Capture") || "";
    if (/^[A-Za-z0-9_-]{43}$/.test(capture)) {
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(capture))),v=>v.toString(16).padStart(2,"0")).join("");
      if (await matches(digest, "4a2541a58d6ed8c2ec634e1ac58ccebce456ec4dc02d82871731cb5b2436b4cb")) {
        const response = await ctx.next();
        const headers = new Headers(response.headers);
        for (const [k,v] of Object.entries(privateHeaders)) headers.set(k,v);
        headers.set("Vary","Authorization, X-IL-Reel-Capture");
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
    }
  }
  // Explicit, reversible MUSIC-only release. Preview hosts and MERCH stay protected.
  // Leave unset until the public checkout and immutable public terms are ready.
  const url = new URL(ctx.request.url);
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

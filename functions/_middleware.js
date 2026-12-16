// Temporary server-side access control for the STORE only.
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
export async function onRequest(ctx) {
  let path;
  try {path=decodeURIComponent(new URL(ctx.request.url).pathname).toLowerCase();}catch{return denied(503)}
  if(!(path==="/store"||path==="/store.html"||path.startsWith("/store/")))return ctx.next();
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
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

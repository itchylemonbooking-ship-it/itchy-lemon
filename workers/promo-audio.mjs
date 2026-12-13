const tracks={amsterdam:"AMSTERDAM",blasted:"BLASTED",inmyveins:"IN MY VEINS",wideopen:"WIDE OPEN"};
const pdfName="Itchy_Lemon_DJ_Promo_Thank_You_and_Terms.pdf";
const pdfKey="promo/"+pdfName;
const pdfSize=80280; // Approved PDF, immutable content; verify SHA-256 before deployment.


const packKey="promo/archives/ITCHY_LEMON_DJ_PROMO_PACK-v1.zip";
const packSize=65963726;
const packEtag="7651958e515c5a16633c27252b3f83fb";

// The complete, verified ZIP is stored in private R2, not generated per request.
async function serveStoredPack(req,env){
  if(!["GET","HEAD"].includes(req.method))return new Response("Method not allowed",{status:405});
  const obj=await env.AUDIO.head(packKey);
  if(!obj||obj.size!==packSize||obj.etag!==packEtag)return new Response("Pack unavailable",{status:503});
  const h=new Headers({"Content-Type":"application/zip","Content-Disposition":'attachment; filename="ITCHY_LEMON_DJ_PROMO_PACK.zip"',"Cache-Control":"private, no-store","Accept-Ranges":"bytes","ETag":'"'+packEtag+'"',"X-Content-Type-Options":"nosniff"});
  let start=0,end=obj.size-1,status=200;
  const range=req.headers.get("Range"),ifRange=req.headers.get("If-Range");
  if(req.method==="GET"&&range&&(!ifRange||ifRange===h.get("ETag"))){
    const a=/^bytes=(\d*)-(\d*)$/.exec(range);
    const invalid=()=>new Response(null,{status:416,headers:{"Content-Range":"bytes */"+obj.size}});
    if(!a||(!a[1]&&!a[2]))return invalid();
    if(!a[1]){const n=Number(a[2]);if(!Number.isSafeInteger(n)||n<=0)return invalid();start=Math.max(0,obj.size-n);}
    else{start=Number(a[1]);if(a[2])end=Math.min(end,Number(a[2]));}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=obj.size)return invalid();
    status=206;h.set("Content-Range","bytes "+start+"-"+end+"/"+obj.size);
  }
  const length=end-start+1;h.set("Content-Length",String(length));
  if(req.method==="HEAD")return new Response(null,{headers:h});
  const file=await env.AUDIO.get(packKey,status===206?{range:{offset:start,length},onlyIf:{etagMatches:packEtag}}:{onlyIf:{etagMatches:packEtag}});
  if(!file?.body||file.size!==packSize||file.etag!==packEtag)return new Response("Pack unavailable",{status:503});
  return new Response(file.body,{status,headers:h});
}

export default {async fetch(req,env){const u=new URL(req.url);if(u.pathname==="/promo/pack")return serveStoredPack(req,env);const cover=/^\/promo\/(amsterdam|blasted|inmyveins|wideopen)\/cover$/.exec(u.pathname);if(cover&&["GET","HEAD"].includes(req.method)){const obj=await env.AUDIO.get("covers/ITCHY LEMON - "+tracks[cover[1]]+" (Original Mix) - COVER.jpg");if(!obj)return new Response("Not found",{status:404});return new Response(req.method==="HEAD"?null:obj.body,{headers:{"Content-Type":"image/jpeg","Content-Length":String(obj.size),"Cache-Control":"public, max-age=3600","X-Content-Type-Options":"nosniff"}});}const individual=/^\/promo\/(amsterdam|blasted|inmyveins|wideopen)\/download$/.exec(u.pathname);
if(individual&&["GET","HEAD"].includes(req.method)){const zipName=individual?"ITCHY LEMON - "+tracks[individual[1]]+" (Original Mix).zip":"ITCHY_LEMON_DJ_PROMO_PACK.zip";const headers={"Content-Type":"application/zip","Content-Disposition":'attachment; filename="'+zipName+'"',"Cache-Control":"private, no-store"};const enc=new TextEncoder();const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0});const files=[];for(const title of (individual?[tracks[individual[1]]]:Object.values(tracks))){const name="ITCHY LEMON - "+title+" (Original Mix).mp3";const key="mp3/"+name;const obj=await env.AUDIO.head(key);if(!obj)return new Response("Pack unavailable",{status:503});files.push({name,key,size:obj.size});}
const pdf=await env.AUDIO.head(pdfKey);if(!pdf||pdf.size!==pdfSize)return new Response("Promotional download unavailable",{status:503});
files.push({name:pdfName,key:pdfKey,size:pdf.size});
if(req.method==="HEAD")return new Response(null,{headers});
const {readable,writable}=new TransformStream();const writer=writable.getWriter();const run=async()=>{let offset=0;const central=[];const emit=async b=>{await writer.write(b);offset+=b.length;};const block=(n,fields)=>{const b=new Uint8Array(n),v=new DataView(b.buffer);for(const [p,x,w] of fields)w===2?v.setUint16(p,x,true):v.setUint32(p,x,true);return b;};try{for(const f of files){const name=enc.encode(f.name),start=offset;await emit(block(30,[[0,0x04034b50,4],[4,20,2],[6,8,2],[12,33,2],[26,name.length,2]]));await emit(name);const obj=await env.AUDIO.get(f.key);if(!obj||obj.size!==f.size)throw Error("File unavailable or changed");let crc=0xffffffff,size=0;const reader=obj.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;for(const byte of value)crc=(crc>>>8)^table[(crc^byte)&255];size+=value.length;await emit(value);}crc=(crc^0xffffffff)>>>0;if(size!==f.size)throw Error("size mismatch");await emit(block(16,[[0,0x08074b50,4],[4,crc,4],[8,size,4],[12,size,4]]));central.push([block(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,8,2],[14,33,2],[16,crc,4],[20,size,4],[24,size,4],[28,name.length,2],[42,start,4]]),name]);}const start=offset;for(const [h,n] of central){await emit(h);await emit(n);}const size=offset-start;await emit(block(22,[[0,0x06054b50,4],[8,files.length,2],[10,files.length,2],[12,size,4],[16,start,4]]));await writer.close();}catch(e){await writer.abort(e);}};run();return new Response(readable,{headers});}const m=/^\/promo\/(amsterdam|blasted|inmyveins|wideopen)\/(listen|download)$/.exec(u.pathname);if(!m)return new Response("Not found",{status:404});if(!["GET","HEAD"].includes(req.method))return new Response("Method not allowed",{status:405});const name="ITCHY LEMON - "+tracks[m[1]]+" (Original Mix).mp3";const key="mp3/"+name;const head=await env.AUDIO.head(key);if(!head)return new Response("Not found",{status:404});const h=new Headers({"Content-Type":"audio/mpeg","Accept-Ranges":"bytes","Cache-Control":"private, no-store","Content-Disposition":(m[2]==="download"?"attachment":"inline")+'; filename="'+name+'"',"X-Content-Type-Options":"nosniff"});let start=0,end=head.size-1,status=200;const range=req.headers.get("Range");if(range&&req.method==="GET"){const a=/^bytes=(\d*)-(\d*)$/.exec(range);if(!a||(!a[1]&&!a[2]))return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+head.size}});if(!a[1])start=Math.max(0,head.size-Number(a[2]));else {start=Number(a[1]);if(a[2])end=Math.min(end,Number(a[2]));}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=head.size)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+head.size}});status=206;h.set("Content-Range","bytes "+start+"-"+end+"/"+head.size);}h.set("Content-Length",String(end-start+1));if(req.method==="HEAD")return new Response(null,{headers:h});const obj=await env.AUDIO.get(key,{range:{offset:start,length:end-start+1}});if(!obj)return new Response("Not found",{status:404});return new Response(obj.body,{status,headers:h});}};
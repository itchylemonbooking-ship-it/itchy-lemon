// Test ZIP structure, payloads, and unchanged audio/cover routes.
import assert from "node:assert/strict";
import worker from "../workers/promo-audio.mjs";

const tracks={amsterdam:"AMSTERDAM",blasted:"BLASTED",inmyveins:"IN MY VEINS",wideopen:"WIDE OPEN"};
const pdfName="Itchy_Lemon_DJ_Promo_Thank_You_and_Terms.pdf";
const pdfKey="promo/"+pdfName;
const objects=new Map();
const enc=new TextEncoder();
const names=Object.values(tracks).map(t=>"ITCHY LEMON - "+t+" (Original Mix).mp3");
for (const name of names) objects.set("mp3/"+name,enc.encode("fixture:"+name));
const pdf=new Uint8Array(80280);
pdf.set(enc.encode("%PDF-1.4\nmock test payload"));
objects.set(pdfKey,pdf);
const coverKey="covers/ITCHY LEMON - AMSTERDAM (Original Mix) - COVER.jpg";
objects.set(coverKey,new Uint8Array([255,216,255,217]));
const env={AUDIO:{
 async head(key){const bytes=objects.get(key);return bytes?{size:bytes.length}:null;},
 async get(key,opts){let bytes=objects.get(key);if(!bytes)return null;const size=bytes.length;if(opts?.range){const {offset,length}=opts.range;bytes=bytes.slice(offset,offset+length);}return {size,body:new ReadableStream({start(c){c.enqueue(bytes);c.close();}})};}
}};
const request=(path,init)=>worker.fetch(new Request("https://example.test/promo/"+path,init),env);
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function unpack(bytes){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=p=>dv.getUint16(p,true),u32=p=>dv.getUint32(p,true);
  const end=bytes.length-22;
  assert.equal(u32(end),0x06054b50);
  const total=u16(end+10),centralStart=u32(end+16);
  let p=centralStart;const entries=new Map();
  for(let i=0;i<total;i++){
    assert.equal(u32(p),0x02014b50);
    const crc=u32(p+16),size=u32(p+24),nameLen=u16(p+28),offset=u32(p+42);
    const name=new TextDecoder().decode(bytes.slice(p+46,p+46+nameLen));
    assert.equal(u32(offset),0x04034b50);
    const start=offset+30+u16(offset+26)+u16(offset+28);
    const data=bytes.slice(start,start+size);
    assert.equal(crc32(data),crc);
    assert.equal(u32(start+size),0x08074b50);
    assert.equal(u32(start+size+4),crc);
    assert.equal(u32(start+size+12),size);
    assert.equal(entries.has(name),false);
    entries.set(name,data);
    p+=46+nameLen+u16(p+30)+u16(p+32);
  }
  assert.equal(p,end);
  return entries;
}
for(const [path,expected] of Object.keys(tracks).map((slug,i)=>[slug+"/download",[names[i]]])){
  const res=await request(path);assert.equal(res.status,200);assert.equal(res.headers.get("Content-Type"),"application/zip");assert.match(res.headers.get("Content-Disposition"),/\.zip"$/);
  const entries=unpack(new Uint8Array(await res.arrayBuffer()));
  assert.deepEqual([...entries.keys()],[...expected,pdfName]);
  for(const name of expected)assert.deepEqual(entries.get(name),objects.get("mp3/"+name));
  assert.deepEqual(entries.get(pdfName),pdf);
  const head=await request(path,{method:"HEAD"});assert.equal(head.status,200);assert.equal(head.body,null);
}
objects.delete(pdfKey);
assert.equal((await request("pack")).status,503);
assert.equal((await request("blasted/download")).status,503);
assert.equal((await request("amsterdam/listen",{method:"HEAD"})).headers.get("Content-Type"),"audio/mpeg");
const range=await request("amsterdam/listen",{headers:{Range:"bytes=0-6"}});
assert.equal(range.status,206);
assert.deepEqual(new Uint8Array(await range.arrayBuffer()),objects.get("mp3/"+names[0]).slice(0,7));
assert.equal((await request("amsterdam/cover",{method:"HEAD"})).headers.get("Content-Type"),"image/jpeg");
assert.equal((await request("amsterdam/download",{method:"POST"})).status,405);
assert.equal((await request("anything/wav")).status,404);
console.log("DJ PROMO download ZIP smoke tests passed: each individual track plus one PDF, CRC, bytes, missing PDF, HEAD, range and cover.");

/* Static archive endpoint uses the exact verified object, not MP3 reads or ZIP generation. */
const packKey="promo/archives/ITCHY_LEMON_DJ_PROMO_PACK-v1.zip";
const packSize=65963726,packEtag="7651958e515c5a16633c27252b3f83fb";
const packMeta={size:packSize,etag:packEtag};
let calls=[],missing=false,wrong=false;
const packEnv={AUDIO:{
 async head(key){calls.push(["head",key]);assert.equal(key,packKey);return missing?null:{...packMeta,etag:wrong?"wrong":packEtag};},
 async get(key,opts){calls.push(["get",key,opts]);assert.equal(key,packKey);assert.equal(opts.onlyIf.etagMatches,packEtag);const b=new Uint8Array(opts.range?.length??packSize);b[0]=80;return {...packMeta,body:new ReadableStream({start(c){c.enqueue(b);c.close();}})};}
}};
const packReq=(init)=>worker.fetch(new Request("https://example.test/promo/pack",init),packEnv);
const ph=await packReq({method:"HEAD"});assert.equal(ph.status,200);assert.equal(ph.headers.get("Content-Length"),String(packSize));assert.equal(ph.headers.get("Content-Type"),"application/zip");assert.equal(ph.body,null);assert.equal(calls.length,1);
const part=await packReq({headers:{Range:"bytes=0-63"}});assert.equal(part.status,206);assert.equal(part.headers.get("Content-Range"),"bytes 0-63/"+packSize);assert.equal(part.headers.get("Content-Length"),"64");assert.equal((await part.arrayBuffer()).byteLength,64);
const suffix=await packReq({headers:{Range:"bytes=-22"}});assert.equal(suffix.status,206);assert.equal(suffix.headers.get("Content-Range"),"bytes "+(packSize-22)+"-"+(packSize-1)+"/"+packSize);await suffix.arrayBuffer();
assert.equal((await packReq({headers:{Range:"bytes="+packSize+"-"}})).status,416);
assert.equal((await packReq({headers:{Range:"bytes=-0"}})).status,416);
assert.equal((await packReq({method:"POST"})).status,405);
const full=await packReq();assert.equal(full.status,200);assert.equal(full.headers.get("Content-Length"),String(packSize));assert.equal(full.headers.get("ETag"),'"'+packEtag+'"');assert.equal((await full.arrayBuffer()).byteLength,packSize);
wrong=true;assert.equal((await packReq()).status,503);wrong=false;missing=true;assert.equal((await packReq()).status,503);
console.log("Static PROMO PACK endpoint checks passed: fixed ZIP, GET, HEAD, range/resume, integrity metadata, missing object.");


/* One-time production QA: verify a standard ZIP with an independent extractor. */
const {createHash}=await import("node:crypto");
const {mkdtempSync,writeFileSync,rmSync,readFileSync}=await import("node:fs");
const {tmpdir}=await import("node:os");
const {execFileSync}=await import("node:child_process");
const {join:joinPath}=await import("node:path");
const live="https://itchy-lemon-promo-audio.itchylemon-booking.workers.dev/promo/pack";
const hash=(b)=>createHash("sha256").update(b).digest("hex");
const expectedHash="27d140f6fe890ee64da51f31fe7cc044c2a49b87a3290cd4758b0cfdd42d8cf8";
const head=await fetch(live,{method:"HEAD",signal:AbortSignal.timeout(20000)});
assert.equal(head.status,200);assert.equal(head.headers.get("content-length"),String(packSize));
assert.equal(head.headers.get("accept-ranges"),"bytes");
const res=await fetch(live,{signal:AbortSignal.timeout(90000)});
assert.equal(res.status,200);assert.match(res.headers.get("content-type"),/^application\/zip/i);
assert.equal(res.headers.get("content-length"),String(packSize));
const bytes=new Uint8Array(await res.arrayBuffer());
assert.equal(bytes.length,packSize);assert.equal(hash(bytes),expectedHash);
const dir=mkdtempSync(joinPath(tmpdir(),"il-pack-"));
try {
  const zip=joinPath(dir,"pack.zip");writeFileSync(zip,bytes);
  console.log(execFileSync("unzip",["-t",zip],{encoding:"utf8"}));
  const namesOut=execFileSync("unzip",["-Z1",zip],{encoding:"utf8"}).trim().split("\n");
  assert.deepEqual(namesOut,[...names,pdfName]);
  execFileSync("unzip",["-q",zip,"-d",joinPath(dir,"extracted")]);
  const hashes=["38ffea7e268008c0ac29bf6fbf0335be03de5773e2d4500c62234fa335c4ea4f","50c5e79bfad083d532da0945c96a677757dbb978a63fc57c3623f87e667d51af","5647c2be5f66d7f3a82ee2a4eb89a3e0d3b3765220c9b8aff1ded402cd8f27ce","81092607e38477c9ddc13718ccac07251f2ef736f17592c4917306b5d2a3ad7e","f850aeda85567dc8047825615f079bb2f7f68c74f4d4c59ce181b3a24b2b748c"];
  namesOut.forEach((name,i)=>assert.equal(hash(readFileSync(joinPath(dir,"extracted",name))),hashes[i]));
}finally{rmSync(dir,{recursive:true,force:true});}
const tail=await fetch(live,{headers:{Range:"bytes=-22"},signal:AbortSignal.timeout(20000)});
assert.equal(tail.status,206);assert.equal(tail.headers.get("content-range"),"bytes "+(packSize-22)+"-"+(packSize-1)+"/"+packSize);
assert.deepEqual(new Uint8Array(await tail.arrayBuffer()),bytes.slice(-22));
console.log("LIVE STATIC PROMO PACK VERIFIED: standard unzip extraction, all 5 SHA-256 hashes, 65963726 bytes, resumable transfer.");

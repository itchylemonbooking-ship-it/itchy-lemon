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
for(const [path,expected] of [["pack",names],...Object.keys(tracks).map((slug,i)=>[slug+"/download",[names[i]]])]){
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
console.log("DJ PROMO download ZIP smoke tests passed: each track plus one PDF, pack plus one PDF, CRC, bytes, missing PDF, HEAD, range and cover.");



/* Targeted live QA after pack and AMSTERDAM already passed; diagnose BLASTED transfer. */
const {createHash}=await import("node:crypto");
const production="https://itchy-lemon-promo-audio.itchylemon-booking.workers.dev/promo/";
const sizes=[15886755,13598036,17450866,18946963];
const md5s=["dd0f03d8e0b1577f5fde519067c5cb53","ce400ebf200d587b9d59044124243946","513b09a5b57520adda39f16b359d2ab1","00a92f668d6d9694fba99decae0a0142"];
const digest=(bytes,algorithm)=>createHash(algorithm).update(bytes).digest("hex");
let failed=false;
for(const slug of ["blasted","inmyveins","wideopen"]){
  const idx=Object.keys(tracks).indexOf(slug),name=names[idx];
  try {
    const res=await fetch(production+slug+"/download?qa=20261213",{signal:AbortSignal.timeout(60000),headers:{"Cache-Control":"no-cache"}});
    assert.equal(res.status,200);assert.match(res.headers.get("content-type"),/^application\/zip/i);
    const bytes=new Uint8Array(await res.arrayBuffer());
    const dv=new DataView(bytes.buffer);
    const expectedSize=sizes[idx]+80280+22+2*(30+16+46)+2*(enc.encode(name).length+enc.encode(pdfName).length);
    console.log("LIVE ZIP DIAGNOSTIC",slug,"actual",bytes.length,"expected",expectedSize,"header",res.headers.get("content-length"),"EOCD",bytes.length>=22?dv.getUint32(bytes.length-22,true).toString(16):"short");
    assert.equal(bytes.length,expectedSize);
    const entries=unpack(bytes);
    assert.deepEqual([...entries.keys()],[name,pdfName]);
    assert.equal(entries.get(name).length,sizes[idx]);
    assert.equal(digest(entries.get(name),"md5"),md5s[idx]);
    assert.equal(digest(entries.get(pdfName),"sha256"),"f850aeda85567dc8047825615f079bb2f7f68c74f4d4c59ce181b3a24b2b748c");
    console.log("LIVE ZIP VERIFIED",slug,entries.size+" entries",bytes.length+" bytes","PDF SHA-256 matched; original MP3 MD5 matched");
  } catch(e) {failed=true;console.error("LIVE ZIP FAILED",slug,e.message);}
}
const liveRange=await fetch(production+"amsterdam/listen",{headers:{Range:"bytes=0-63"},signal:AbortSignal.timeout(15000)});
assert.equal(liveRange.status,206);assert.equal((await liveRange.arrayBuffer()).byteLength,64);
const liveCover=await fetch(production+"amsterdam/cover",{method:"HEAD",signal:AbortSignal.timeout(15000)});
assert.equal(liveCover.status,200);assert.match(liveCover.headers.get("content-type"),/^image\/jpeg/i);
console.log("LIVE AUDIO RANGE AND COVER VERIFIED");
assert.equal(failed,false);

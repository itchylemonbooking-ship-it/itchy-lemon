const clips = {
amsterdam: {title:"AMSTERDAM",offset:6275784,length:3599673,etag:"dd0f03d8e0b1577f5fde519067c5cb53"},
blasted: {title:"BLASTED",offset:5167799,length:3599674,etag:"ce400ebf200d587b9d59044124243946"},
inmyveins: {title:"IN MY VEINS",offset:7182654,length:3599673,etag:"513b09a5b57520adda39f16b359d2ab1"},
wideopen: {title:"WIDE OPEN",offset:8002702,length:3599673,etag:"00a92f668d6d9694fba99decae0a0142"},
chemtrails: {title:"CHEMTRAILS",offset:2760620,length:3599673,etag:"316a62780b2d79aea256d1e1c48ad63f",publishedTitle:true}
};

export default {async fetch(req,env){
const url=new URL(req.url);
const h=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Access-Control-Allow-Origin":"*"});
const fail=(status)=>new Response(null,{status,headers:h});
if(!["GET","HEAD"].includes(req.method))return fail(405);
const m=/^\/store\/(amsterdam|blasted|inmyveins|wideopen|chemtrails)\/(listen|cover|waveform)$/.exec(url.pathname);
if(!m||url.search)return fail(404);
const clip=clips[m[1]];
const length=clip.length;
const base="ITCHY LEMON - "+clip.title+(clip.publishedTitle?"":" (Original Mix)");
if(m[2]!=="listen"){
 const key=m[2]==="cover"?"covers/"+base+" - COVER.jpg":"waveforms/"+m[1]+".json";
 const o=await (req.method==="HEAD"?env.STORE.head(key):env.STORE.get(key));
 if(!o)return fail(404);
 h.set("Content-Type",m[2]==="cover"?"image/jpeg":"application/json");
 h.set("Content-Length",String(o.size));
 return new Response(req.method==="HEAD"?null:o.body,{headers:h});
}
const key="mp3/"+base+".mp3";
const head=await env.STORE.head(key);
if(!head||head.etag!==clip.etag||head.size<clip.offset+length)return fail(503);
h.set("Content-Type","audio/mpeg");h.set("Accept-Ranges","bytes");
let start=0,end=length-1,status=200;
const range=req.headers.get("Range");
if(range!==null){
const r=/^bytes=(\d*)-(\d*)$/.exec(range);
const bad=()=>{h.set("Content-Range","bytes */"+length);return fail(416);};
if(!r||(!r[1]&&!r[2]))return bad();
if(!r[1]){const n=Number(r[2]);if(!Number.isSafeInteger(n)||n<=0)return bad();start=Math.max(0,length-n);}
else {start=Number(r[1]);if(!Number.isSafeInteger(start)||start>=length)return bad();if(r[2]){const n=Number(r[2]);if(!Number.isSafeInteger(n)||n<start)return bad();end=Math.min(end,n);}}
status=206;h.set("Content-Range","bytes "+start+"-"+end+"/"+length);
}
const count=end-start+1;h.set("Content-Length",String(count));
if(req.method==="HEAD")return new Response(null,{status,headers:h});
const o=await env.STORE.get(key,{range:{offset:clip.offset+start,length:count},onlyIf:{etagMatches:clip.etag}});
if(!o||!("body" in o))return fail(503);
return new Response(o.body,{status,headers:h});
}};

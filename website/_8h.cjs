const {chromium}=require('playwright');const fs=require('fs');
const clip=fs.readFileSync('/tmp/claude-0/esc/2-123896-A-24.wav').toString('base64');
(async()=>{const b=await chromium.launch({args:['--enable-precise-memory-info','--js-flags=--expose-gc']});const p=await b.newPage();
await p.goto('http://localhost:3130/');await p.evaluate(n=>window.__N=n,+process.argv[2]);await p.waitForFunction(()=>window.__kg,null,{timeout:30000});
const r=await p.evaluate(async b64=>{const kg=window.__kg;await kg.loadAiEar();
 const ac=new OfflineAudioContext(1,48000,48000);const buf=await ac.decodeAudioData(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer);
 const rate=48000,c=buf.getChannelData(0),cl=new Float32Array(Math.round(c.length*rate/buf.sampleRate));for(let i=0;i<cl.length;i++)cl[i]=c[Math.floor(i*buf.sampleRate/rate)];
 let log={},total=0,slowest=0,t0=performance.now(),heap0=performance.memory.usedJSHeapSize,heaps=[];
 const start=new Date('2026-12-24T22:00:00');
 const N=+(window.__N||360);for(let w=0;w<N;w++){const x=new Float32Array(rate*10);for(let i=0;i<x.length;i++)x[i]=(Math.random()-.5)*0.002;
  if(w%20===0)x.set(cl.subarray(0,Math.min(cl.length,x.length)),0);
  const a=performance.now();const res=await kg.countCoughs(x,rate);const d=performance.now()-a;slowest=Math.max(slowest,d);
  total+=res.coughs;log=kg.addCoughs(log,new Date(start.getTime()+w*10000),res.coughs);
  if(w%60===0){window.gc&&gc();heaps.push(Math.round(performance.memory.usedJSHeapSize/1e6));}}
 return {windows:N,minutes:((performance.now()-t0)/60000).toFixed(1),slowestMs:Math.round(slowest),coughs:total,clips:Math.ceil(N/20),heapMB:heaps,nights:Object.keys(log),hours:Object.keys(log[Object.keys(log)[0]]).length};},clip);
console.log(JSON.stringify(r));await b.close()})()

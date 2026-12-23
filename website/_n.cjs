const {chromium}=require('playwright');const fs=require('fs');
const clip=fs.readFileSync('/tmp/claude-0/esc/2-123896-A-24.wav').toString('base64');
(async()=>{const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
const ctx=await b.newContext({viewport:{width:360,height:800},permissions:['microphone']});
await ctx.addInitScript(()=>{window.__streams=[];navigator.mediaDevices.getUserMedia=async()=>{if(window.__deny)throw new Error('denied');const ac=new AudioContext();const d=ac.createMediaStreamDestination();
 const o=ac.createOscillator();const g=ac.createGain();g.gain.value=0.0005;o.connect(g);g.connect(d);o.start();
 window.__play=async b64=>{const buf=await ac.decodeAudioData(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer);const s=ac.createBufferSource();s.buffer=buf;s.connect(d);s.start()};window.__streams.push(d.stream);return d.stream}});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:3130/');await p.click('text=Night watch');
await p.waitForFunction(()=>!document.querySelector('button.big').disabled,null,{timeout:60000});
const t0=Date.now();const say=async m=>console.log(((Date.now()-t0)/1000).toFixed(0)+'s',m,'|',(await p.innerText('section.card')).replace(/\s+/g,' ').replace(/.*Start night watch|.*⏹ Stop/,'').slice(0,260));
await p.click('button.big');await p.waitForTimeout(1500);await p.evaluate(x=>__play(x),clip);await p.waitForTimeout(22000);await say('A normal');
// 1: mic track ends (another app took the mic) -> should restart by itself
await p.evaluate(()=>__streams.at(-1).getTracks().forEach(t=>t.stop()));await p.waitForTimeout(25000);await say('B after track ended');
await p.evaluate(x=>__play(x),clip);await p.waitForTimeout(15000);await say('C counting again');
// 2: mic ends and cannot be opened again -> red warning
await p.evaluate(()=>{window.__deny=true;__streams.at(-1).getTracks().forEach(t=>t.stop())});await p.waitForTimeout(25000);await say('D mic lost for good');
await p.click('text=Report');await p.waitForTimeout(500);console.log('report gaps:',(await p.innerText('section.card')).match(/Not listening[^.]*\./)?.[0]);
// 3: page closed in the night -> next visit says so
await p.evaluate(()=>localStorage.setItem('kg_alive',JSON.stringify({since:Date.now()-3e6,last:Date.now()-2e6})));await p.reload();await p.click('text=Night watch');await p.waitForTimeout(800);
console.log('after reopen:',(await p.innerText('section.card')).match(/The last night watch[^.]*\./)?.[0]);
console.log('errs',errs);await b.close()})()

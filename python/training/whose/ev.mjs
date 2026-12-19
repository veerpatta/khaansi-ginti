import fs from "fs";
import * as brain from "./lib/brain.js";
import * as W from "./lib/whose.js";
function wav(path){const b=fs.readFileSync(path);let o=12,rate=0,data=null,bits=16,ch=1;while(o<b.length){const id=b.toString('ascii',o,o+4),sz=b.readUInt32LE(o+4);if(id==='fmt '){ch=b.readUInt16LE(o+10);rate=b.readUInt32LE(o+12);bits=b.readUInt16LE(o+22)}if(id==='data'){data=b.subarray(o+8,o+8+sz)}o+=8+sz+(sz%2)}const n=data.length/2/ch,x=new Float32Array(n);for(let i=0;i<n;i++)x[i]=data.readInt16LE(i*2*ch)/32768;return {x,rate}}
const dir="/tmp/claude-0/esc/";const people=[];
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith(".wav"))){const {x,rate}=wav(dir+f);const r=await brain.countCoughs(x,rate);
 const prints=r.events.filter(e=>e.isCough).map(e=>W.fingerprint(r.clean,e.at,e.length)).filter(Boolean);
 people.push({name:f,prints});}
fs.writeFileSync("prints.json",JSON.stringify(people));
console.log(people.map(p=>p.prints.length).join(" "));

import fs from "fs";
const P=JSON.parse(fs.readFileSync("prints.json")).filter(p=>p.prints.length>=4);
const D=12;
// pooled within-person spread
const sp=new Array(D).fill(0);let n=0;for(const p of P){const m=new Array(D).fill(0);p.prints.forEach(q=>q.forEach((v,i)=>m[i]+=v/p.prints.length));p.prints.forEach(q=>{q.forEach((v,i)=>sp[i]+=(v-m[i])**2);n++})}
const SPREAD=sp.map(v=>+Math.sqrt(v/(n-P.length)).toFixed(2));console.log("people",P.length,"SPREAD",JSON.stringify(SPREAD));
const avg=l=>{const m=new Array(D).fill(0);l.forEach(q=>q.forEach((v,i)=>m[i]+=v/l.length));return m};
const dist=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+((v-b[i])/SPREAD[i])**2,0)/D);
let seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
for(const ratio of [0.85]) for(const K of [2,3,4]){let ok=0,bad=0,ns=0,far=0;const ds=[];
 for(let t=0;t<2000;t++){const pick=[...P].sort(()=>rnd()-.5).slice(0,K);
  const ppl=pick.map(p=>{const s=[...p.prints].sort(()=>rnd()-.5);return {c:avg(s.slice(0,3)),test:s.slice(3)}});
  ppl.forEach((p,i)=>p.test.forEach(q=>{const near=ppl.map((r,j)=>[dist(q,r.c),j]).sort((a,b)=>a[0]-b[0]);ds.push(near[0][0]);
   if(near[0][0]>3.0){far++;return} if(near[0][0]/near[1][0]>ratio){ns++;return} near[0][1]===i?ok++:bad++}))}
 const T=ok+bad+ns+far;console.log(`ratio ${ratio} people ${K}: right ${(100*ok/T).toFixed(1)}% wrong ${(100*bad/T).toFixed(1)}% notsure ${(100*ns/T).toFixed(1)}% far ${(100*far/T).toFixed(1)}%  d50 ${ds.sort((a,b)=>a-b)[ds.length>>1].toFixed(2)} d95 ${ds[Math.floor(ds.length*.95)].toFixed(2)}`)}

import fs from "fs";
const P=JSON.parse(fs.readFileSync(process.argv[2] || "prints.json")).filter(p=>p.prints.length>=4);
const D=12,SP=[8.92,7.48,6.46,4.78,4.13,4.48,4.11,5.2,3.31,3.14,3.59,3];
const avg=l=>{const m=new Array(D).fill(0);l.forEach(q=>q.forEach((v,i)=>m[i]+=v/l.length));return m};
const dist=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+((v-b[i])/SP[i])**2,0)/D);
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;const sh=a=>[...a].sort(()=>rnd()-.5);
function one(q,ppl,R,F){const n=ppl.map((r,j)=>[dist(q,r.c),j]).sort((a,b)=>a[0]-b[0]);if(n[0][0]>F)return -2;if(n.length>1&&n[0][0]/n[1][0]>R)return -1;return n[0][1]}
function burst(g,ppl,R,F,veto){const d=one(avg(g),ppl,R,F);if(d<0||!veto||g.length<2)return d;
 for(const x of g){const s=one(x,ppl,0.85,3);if(s>=0&&s!==d)return -1}return d}
for(const [R,F] of [[0.85,3],[0.8,1.5],[0.8,1.4],[0.75,1.4]])for(const veto of [false,true])for(const K of [1,2,3]){
 let ok=0,bad=0,ns=0,T=0,sN=0,sT=0,mixN=0,mixT=0;
 for(let t=0;t<3000;t++){const pick=sh(P).slice(0,K+1);const ppl=pick.slice(0,K).map(p=>{const s=sh(p.prints);return{c:avg(s.slice(0,3)),test:s.slice(3)}});
  ppl.forEach((p,i)=>{const g=p.test.slice(0,3);const d=burst(g,ppl,R,F,veto);T++;d===i?ok++:d<0?ns++:bad++;
    if(K>=2){const o=ppl[(i+1)%K].test;const m=[g[0],o[0]];if(g[1])m.push(g[1]);mixT++;if(burst(m,ppl,R,F,veto)>=0)mixN++}});
  const s=sh(pick[K].prints).slice(0,3);sT++;if(burst(s,ppl,R,F,veto)>=0)sN++;}
 console.log(`R${R} F${F} veto${+veto} K${K}: right ${(100*ok/T).toFixed(0)} wrong ${(100*bad/T).toFixed(0)} ns ${(100*ns/T).toFixed(0)} | stranger named ${(100*sN/sT).toFixed(0)} | mixed burst named ${mixT?(100*mixN/mixT).toFixed(0):"-"}`)}

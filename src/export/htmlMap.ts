/**
 * Standalone interactive mind map: a single HTML file with the data and a tiny viewer inlined.
 * Opens offline with a double-click, no app needed.
 */
import { buildMindTree, buildView, conceptLabel, type MindNode } from '../engine/graph/view';
import { RELATION_LABELS, type Project } from '../engine/types';

interface N {
  i: string;
  k: 0 | 1 | 2; // root, topic, concept
  l: string;
  c?: string;
  t: number;
  d?: string;
  v?: string;
  ch: N[];
}

export function standaloneMapHtml(project: Project): string {
  const view = buildView(project);
  const tree = buildMindTree(view, project.name);
  const docs = Object.fromEntries(project.docs.map((d) => [d.id, d.name.replace(/\.pdf$/i, '')]));
  const short: Record<string, string> = { is_a: 'type of', part_of: 'part of', causes: 'leads to', needs: 'needs', contrasts: 'unlike' };
  const conv = (n: MindNode): N => ({
    i: n.id,
    k: n.kind === 'root' ? 0 : n.kind === 'topic' ? 1 : 2,
    l: n.label,
    c: n.conceptId,
    t: n.color,
    d: n.definition,
    v: n.via && n.via !== 'topic' ? short[n.via] : undefined,
    ch: n.children.map(conv),
  });
  const concepts = Object.fromEntries(
    view.concepts.map((c) => [
      c.id,
      {
        l: conceptLabel(c),
        a: c.aliases,
        d: c.definitions.map((d) => ({ x: d.text, s: d.docId, p: d.page })),
        r: (view.byConcept.get(c.id) ?? [])
          .filter((r) => r.type !== 'related')
          .map((r) => {
            const out = r.from === c.id;
            return { o: out ? r.to : r.from, v: out ? RELATION_LABELS[r.type].verb : RELATION_LABELS[r.type].inverse, t: r.type };
          }),
        o: c.occurrences.map((o) => ({ s: o.docId, p: o.pages })),
      },
    ]),
  );
  const data = JSON.stringify({ name: project.name, tree: conv(tree.root), concepts, docs }).replace(/</g, '\\u003c');
  const title = project.name.replace(/[<>&]/g, '');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · mind map</title>
<style>
:root{--paper:#eef1f4;--sheet:#fff;--ink:#18263b;--graphite:#5a6576;--pencil:#8a94a3;--rule:#d7dde4;--rule2:#b9c2cd;--marker:#ffe14d;
--t0:#3566c4;--t1:#12808c;--t2:#3b8a4d;--t3:#a8721a;--t4:#b0502a;--t5:#b23a55;--t6:#8e4499;--t7:#6247b8;--t8:#3f55a5;--t9:#4c6a7d;--t10:#7a6a20;--t11:#8a5a3b}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font:14px/1.45 "Atkinson Hyperlegible Next","Atkinson Hyperlegible",system-ui,sans-serif}
#stage{position:fixed;inset:0;overflow:hidden;cursor:grab;background-image:radial-gradient(var(--rule2) 1px,transparent 1.2px);background-size:22px 22px}
#stage.drag{cursor:grabbing}#world{position:absolute;left:0;top:0;transform-origin:0 0}
svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.n{position:absolute;background:var(--sheet);border:1px solid var(--rule);border-radius:8px;padding:8px 12px;display:flex;flex-direction:column;justify-content:center;cursor:pointer}
.n:hover{border-color:var(--rule2)}.n.sel{border-color:var(--ink);box-shadow:0 18px 40px -16px rgba(24,38,59,.32)}
.n.root{background:var(--ink);color:#fff;border:0;border-radius:12px;padding:0 20px}.n.root b{font-size:17px}.n.root small{opacity:.7}
.n.topic{padding-left:18px}.n.topic:before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;border-radius:7px 0 0 7px;background:var(--c)}
.n.topic b{font-size:16px}.lab{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
.dot{width:6px;height:6px;border-radius:50%;background:var(--c);flex:none}
.def{font-family:Literata,"Iowan Old Style",Georgia,serif;font-size:12px;color:var(--graphite);margin-top:4px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;line-height:1.42}
.tg{position:absolute;top:50%;transform:translateY(-50%);min-width:20px;height:20px;border-radius:10px;border:1px solid var(--rule2);background:var(--sheet);font-size:10px;font-weight:700;color:var(--graphite);cursor:pointer;padding:0 4px}
.tg:hover{border-color:var(--ink);color:var(--ink)}.via{position:absolute;font-size:10px;color:var(--graphite);background:var(--paper);padding:0 3px;border-radius:3px;transform:translate(-50%,-50%);white-space:nowrap}
mark{background:linear-gradient(100deg,transparent .2em,var(--marker) .35em,var(--marker) calc(100% - .3em),transparent calc(100% - .15em)) no-repeat 0 .62em/100% .72em;color:inherit}
#bar{position:fixed;left:12px;top:12px;display:flex;gap:8px;align-items:center;background:var(--sheet);border:1px solid var(--rule);border-radius:10px;padding:6px 8px;box-shadow:0 6px 18px -8px rgba(24,38,59,.18)}
#bar b{padding:0 6px}#bar input{height:30px;border:1px solid var(--rule);border-radius:6px;padding:0 8px;font:inherit;width:220px;background:#f7f8fa}
#bar button{height:30px;border:1px solid var(--rule);background:var(--sheet);border-radius:6px;font:inherit;padding:0 10px;cursor:pointer;color:var(--ink)}
#panel{position:fixed;right:0;top:0;bottom:0;width:360px;background:var(--sheet);border-left:1px solid var(--rule);padding:20px;overflow:auto;transform:translateX(100%);transition:transform .2s}
#panel.open{transform:none}#panel h2{margin:0 0 4px;font-size:20px}#panel h3{font-size:13px;margin:20px 0 6px}
#panel p.q{font-family:Literata,Georgia,serif;font-size:15px;line-height:1.6;margin:0 0 4px}#panel .cite{font-size:12px;color:var(--graphite)}
#panel a{color:var(--ink);cursor:pointer;text-decoration:underline;text-decoration-color:var(--rule2)}#panel ul{padding-left:18px;margin:4px 0}
#close{float:right;border:0;background:none;font-size:20px;cursor:pointer;color:var(--graphite)}
#foot{position:fixed;left:12px;bottom:10px;font-size:11px;color:var(--pencil)}
@media (prefers-reduced-motion:reduce){#panel{transition:none}}
</style></head><body>
<div id="stage"><div id="world"><svg id="edges"></svg></div></div>
<div id="bar"><b></b><input id="q" placeholder="Find a concept" aria-label="Find a concept"><button id="exp">Expand all</button><button id="col">Topics only</button><button id="fit">Fit</button></div>
<aside id="panel" aria-live="polite"></aside><div id="foot">Made with Distill. Drag to move, scroll to zoom.</div>
<script>
const D=${data};
const W={0:[240,64],1:[280,112],2:[260,96]},WP={1:[280,56],2:[220,40]},VG=22,HG=112,SP=34;
const collapsed=new Set(),stage=document.getElementById('stage'),world=document.getElementById('world'),svg=document.getElementById('edges');
document.querySelector('#bar b').textContent=D.name;document.title=D.name+' · mind map';
let cam={x:0,y:0,k:1},sel=null,placed=[];
const sz=n=>n.k===0?W[0]:(n.d?W[n.k]:WP[n.k]);
const kids=n=>collapsed.has(n.i)?[]:n.ch;
const cnt=n=>n.ch.reduce((s,c)=>s+1+cnt(c),0);
function layout(){const H=new Map();const sh=n=>{if(H.has(n.i))return H.get(n.i);const o=sz(n)[1],c=kids(n);const t=c.length?c.reduce((s,x)=>s+sh(x),0)+VG*(c.length-1):0;const h=Math.max(o,t);H.set(n.i,h);return h};
placed=[];const place=(n,side,xe,top,p)=>{const[w,h0]=sz(n),h=sh(n),y=top+h/2-h0/2,x=side>0?xe:xe-w;placed.push({n,x,y,w,h:h0,side,p});const c=kids(n);let cur=top+(h-(c.reduce((s,x)=>s+sh(x),0)+VG*Math.max(0,c.length-1)))/2;const ce=side>0?x+w+HG:x-HG;for(const k of c){place(k,side,ce,cur,{x,y,w,h:h0});cur+=sh(k)+VG}};
const r=D.tree,[rw,rh]=W[0];placed.push({n:r,x:-rw/2,y:-rh/2,w:rw,h:rh,side:0});if(collapsed.has(r.i))return;
const R=[],L=[];let a=0,b=0;for(const t of r.ch){const h=sh(t)+VG*3;if(a<=b){R.push(t);a+=h}else{L.push(t);b+=h}}
const st=(list,side)=>{const tot=list.reduce((s,t)=>s+sh(t),0)+VG*3*Math.max(0,list.length-1);let top=-tot/2;const e=side>0?rw/2+HG:-rw/2-HG;for(const t of list){place(t,side,e,top,{x:-rw/2,y:-rh/2,w:rw,h:rh});top+=sh(t)+VG*3}};st(R,1);st(L,-1)}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const col=t=>t<0?'var(--ink)':'var(--t'+(t%12)+')';
function render(){layout();world.querySelectorAll('.n,.via').forEach(e=>e.remove());let paths='';
for(const p of placed){const n=p.n,el=document.createElement('div');el.className='n '+(n.k===0?'root':n.k===1?'topic':'concept')+(sel&&n.c===sel?' sel':'');
el.style.cssText='left:'+p.x+'px;top:'+p.y+'px;width:'+p.w+'px;height:'+p.h+'px;--c:'+col(n.t);
if(n.k===0)el.innerHTML='<b>'+esc(n.l)+'</b><small>'+Object.keys(D.concepts).length+' concepts</small>';
else el.innerHTML=(n.k===1?'<b>'+(sel&&n.c===sel?'<mark>'+esc(n.l)+'</mark>':esc(n.l))+'</b>':'<div class="lab"><span class="dot"></span>'+(sel&&n.c===sel?'<mark>'+esc(n.l)+'</mark>':esc(n.l))+'</div>')+(n.d?'<div class="def">'+esc(n.d)+'</div>':'');
if(n.ch.length){const b=document.createElement('button');b.className='tg';b.textContent=collapsed.has(n.i)?'+'+cnt(n):(p.side<0?'‹':'›');b.style[p.side<0?'left':'right']='-12px';b.onclick=e=>{e.stopPropagation();collapsed.has(n.i)?collapsed.delete(n.i):collapsed.add(n.i);render()};el.appendChild(b)}
if(n.c)el.onclick=e=>{e.stopPropagation();show(n.c)};world.appendChild(el);
if(p.p){const q=p.p,s=p.side,x1=s>0?q.x+q.w:q.x,y1=q.y+q.h/2,x2=s>0?p.x:p.x+p.w,y2=p.y+p.h/2,m=x1+s*SP,dy=y2-y1,r=Math.min(8,Math.abs(dy)/2),g=Math.sign(dy);
paths+='<path d="M'+x1+','+y1+(Math.abs(dy)<1?' H'+x2:' H'+(m-s*r)+' Q'+m+','+y1+' '+m+','+(y1+g*r)+' V'+(y2-g*r)+' Q'+m+','+y2+' '+(m+s*r)+','+y2+' H'+x2)+'" fill="none" stroke="'+(n.k===1?'var(--rule2)':'color-mix(in srgb,'+col(n.t)+' 65%,var(--paper))')+'" stroke-width="1.6"/>';
if(n.v){const v=document.createElement('div');v.className='via';v.textContent=n.v;v.style.left=(m+x2)/2+'px';v.style.top=y2+'px';world.appendChild(v)}}}
svg.innerHTML=paths;apply()}
function apply(){world.style.transform='translate('+cam.x+'px,'+cam.y+'px) scale('+cam.k+')'}
function fit(all){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const p of placed){a=Math.min(a,p.x);b=Math.min(b,p.y);c=Math.max(c,p.x+p.w);d=Math.max(d,p.y+p.h)}
const W2=innerWidth,H2=innerHeight,k=Math.min(W2/(c-a+120),H2/(d-b+120),1.2);if(k<.55&&!all){cam={k:.62,x:W2/2,y:H2/2}}else cam={k,x:W2/2-(a+c)/2*k,y:H2/2-(b+d)/2*k};apply()}
function show(id){sel=id;const c=D.concepts[id],P=document.getElementById('panel');if(!c){P.classList.remove('open');render();return}
let h='<button id="close" aria-label="Close">×</button><h2>'+esc(c.l)+'</h2>'+(c.a.length?'<div class="cite">Also called '+esc(c.a.join(', '))+'</div>':'');
h+='<h3>'+(c.d.length>1?'Definitions':'Definition')+'</h3>'+(c.d.length?c.d.map(d=>'<p class="q">'+esc(d.x)+'</p><div class="cite">'+esc(D.docs[d.s]||'')+', p. '+d.p+'</div>').join(''):'<p class="cite">No definition sentence found.</p>');
if(c.r.length)h+='<h3>Connections</h3><ul>'+c.r.map(r=>D.concepts[r.o]?'<li>'+esc(r.v.charAt(0).toUpperCase()+r.v.slice(1))+' <a data-id="'+r.o+'">'+esc(D.concepts[r.o].l)+'</a></li>':'').join('')+'</ul>';
h+='<h3>Where it appears</h3>'+c.o.map(o=>'<div class="cite">'+esc(D.docs[o.s]||'')+': pages '+o.p.join(', ')+'</div>').join('');
P.innerHTML=h;P.classList.add('open');P.querySelector('#close').onclick=()=>show(null);P.querySelectorAll('a[data-id]').forEach(a=>a.onclick=()=>{reveal(a.dataset.id);show(a.dataset.id)});render()}
function reveal(id){const path=[];const f=n=>{if(n.c===id)return true;for(const c of n.ch)if(f(c)){path.push(n.i);return true}return false};f(D.tree);path.forEach(i=>collapsed.delete(i));render();
const p=placed.find(p=>p.n.c===id);if(p){cam.k=Math.max(cam.k,.9);cam.x=innerWidth/2-(p.x+p.w/2)*cam.k-180;cam.y=innerHeight/2-(p.y+p.h/2)*cam.k;apply()}}
let drag=null;stage.onpointerdown=e=>{if(e.target.closest('.n'))return;drag={x:e.clientX,y:e.clientY,m:0};stage.classList.add('drag');stage.setPointerCapture(e.pointerId)};
stage.onpointermove=e=>{if(!drag)return;cam.x+=e.clientX-drag.x;cam.y+=e.clientY-drag.y;drag.m+=Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y);drag.x=e.clientX;drag.y=e.clientY;apply()};
stage.onpointerup=()=>{if(drag&&drag.m<3)show(null);drag=null;stage.classList.remove('drag')};
stage.addEventListener('wheel',e=>{e.preventDefault();const k=Math.max(.08,Math.min(2.4,cam.k*Math.exp(-e.deltaY*.0015)));cam.x=e.clientX-(e.clientX-cam.x)/cam.k*k;cam.y=e.clientY-(e.clientY-cam.y)/cam.k*k;cam.k=k;apply()},{passive:false});
document.getElementById('exp').onclick=()=>{collapsed.clear();render();fit(true)};
document.getElementById('col').onclick=()=>{D.tree.ch.forEach(t=>collapsed.add(t.i));render();fit(true)};
document.getElementById('fit').onclick=()=>fit(true);
document.getElementById('q').onkeydown=e=>{if(e.key!=='Enter')return;const s=e.target.value.trim().toLowerCase();if(!s)return;
const hit=Object.entries(D.concepts).find(([,c])=>c.l.toLowerCase()===s)||Object.entries(D.concepts).find(([,c])=>c.l.toLowerCase().includes(s)||c.a.some(a=>a.toLowerCase().includes(s)));if(hit){reveal(hit[0]);show(hit[0])}};
document.onkeydown=e=>{if(e.key==='Escape')show(null)};
render();fit();
</script></body></html>`;
}

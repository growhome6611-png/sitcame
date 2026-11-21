(function(){
'use strict';
function num(v,d=0){const n=Number(v);return Number.isFinite(n)?n:d}
function decode(bytes){
  const u8=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
  const head=new TextDecoder('utf-8',{fatal:false}).decode(u8.slice(0,64));
  if(/AutoCAD Binary DXF/i.test(head)) throw new Error('DXF nhị phân chưa được hỗ trợ. Hãy Save As/Export DXF dạng ASCII.');
  return new TextDecoder('utf-8',{fatal:false}).decode(u8).replace(/\r\n?/g,'\n');
}
function pairsFrom(text){
  const lines=text.split('\n'); const out=[];
  for(let i=0;i+1<lines.length;i+=2){const code=parseInt(lines[i].trim(),10);if(Number.isNaN(code))continue;out.push({code,value:lines[i+1]??''})}
  return out;
}
function dataMap(pairs){const m=new Map();for(const p of pairs){if(!m.has(p.code))m.set(p.code,[]);m.get(p.code).push(p.value)}return m}
function first(m,c,d=''){const a=m.get(c);return a&&a.length?a[0]:d}
function vals(m,c){return m.get(c)||[]}
function cleanText(s){return String(s||'').replace(/\\P/g,'\n').replace(/\\[A-Za-z][^;]*;/g,'').replace(/[{}]/g,'').trim()}
function parseSimple(type,pairs){
  const m=dataMap(pairs),e={type,layer:first(m,8,'0'),color:num(first(m,62,256),256)};
  if(type==='LINE'){e.x1=num(first(m,10));e.y1=num(first(m,20));e.x2=num(first(m,11));e.y2=num(first(m,21));return e}
  if(type==='CIRCLE'){e.x=num(first(m,10));e.y=num(first(m,20));e.r=Math.abs(num(first(m,40)));return e}
  if(type==='ARC'){e.x=num(first(m,10));e.y=num(first(m,20));e.r=Math.abs(num(first(m,40)));e.a1=num(first(m,50));e.a2=num(first(m,51));return e}
  if(type==='POINT'){e.x=num(first(m,10));e.y=num(first(m,20));return e}
  if(type==='TEXT'||type==='MTEXT'){e.x=num(first(m,10));e.y=num(first(m,20));e.h=Math.abs(num(first(m,40),2.5));e.rot=num(first(m,50));e.text=cleanText([...vals(m,1),...vals(m,3)].join(''));return e}
  if(type==='LWPOLYLINE'){
    const xs=vals(m,10),ys=vals(m,20);e.points=[];for(let i=0;i<xs.length;i++)e.points.push([num(xs[i]),num(ys[i])]);e.closed=(num(first(m,70))&1)!==0;return e
  }
  if(type==='INSERT'){
    e.name=first(m,2,'');e.x=num(first(m,10));e.y=num(first(m,20));e.sx=num(first(m,41),1)||1;e.sy=num(first(m,42),1)||1;e.rot=num(first(m,50));return e
  }
  return null
}
function parseEntities(pairs,start,end){
  const list=[];let i=start;
  while(i<end){
    if(pairs[i].code!==0){i++;continue}
    const type=String(pairs[i].value||'').trim().toUpperCase();i++;
    if(type==='POLYLINE'){
      const header=[];while(i<end&&pairs[i].code!==0)header.push(pairs[i++]);const hm=dataMap(header),pts=[];let closed=(num(first(hm,70))&1)!==0;
      while(i<end&&pairs[i].code===0&&String(pairs[i].value).trim().toUpperCase()==='VERTEX'){
        i++;const vp=[];while(i<end&&pairs[i].code!==0)vp.push(pairs[i++]);const vm=dataMap(vp);pts.push([num(first(vm,10)),num(first(vm,20))])
      }
      if(i<end&&pairs[i].code===0&&String(pairs[i].value).trim().toUpperCase()==='SEQEND')i++;
      if(pts.length)list.push({type:'LWPOLYLINE',layer:first(hm,8,'0'),color:num(first(hm,62,256),256),points:pts,closed});
      continue
    }
    const body=[];while(i<end&&pairs[i].code!==0)body.push(pairs[i++]);
    const e=parseSimple(type,body);if(e)list.push(e)
  }
  return list
}
function parse(bytes){
  const text=decode(bytes),pairs=pairsFrom(text),blocks={},entities=[];let unitsCode=0,i=0;
  while(i<pairs.length){
    if(pairs[i].code===0&&String(pairs[i].value).trim().toUpperCase()==='SECTION'){
      i++;let name='';if(i<pairs.length&&pairs[i].code===2)name=String(pairs[i++].value).trim().toUpperCase();const start=i;while(i<pairs.length&&!(pairs[i].code===0&&String(pairs[i].value).trim().toUpperCase()==='ENDSEC'))i++;const end=i;
      if(name==='HEADER'){
        for(let k=start;k<end;k++){if(pairs[k].code===9&&String(pairs[k].value).trim().toUpperCase()==='$INSUNITS'){for(let q=k+1;q<Math.min(end,k+8);q++){if([70,280,90].includes(pairs[q].code)){unitsCode=num(pairs[q].value,0);break}if(pairs[q].code===9)break}}}
      }
      else if(name==='ENTITIES')entities.push(...parseEntities(pairs,start,end));
      else if(name==='BLOCKS'){
        let j=start;while(j<end){if(!(pairs[j].code===0&&String(pairs[j].value).trim().toUpperCase()==='BLOCK')){j++;continue}j++;const header=[];while(j<end&&pairs[j].code!==0)header.push(pairs[j++]);const hm=dataMap(header),bn=first(hm,2,first(hm,3,''));const bx=num(first(hm,10)),by=num(first(hm,20)),es=j;while(j<end&&!(pairs[j].code===0&&String(pairs[j].value).trim().toUpperCase()==='ENDBLK'))j++;if(bn)blocks[bn]={name:bn,base:[bx,by],entities:parseEntities(pairs,es,j)};if(j<end)j++}
      }
      if(i<pairs.length)i++;
    }else i++
  }
  const doc={entities,blocks,bounds:null,unitsCode,hiddenLayers:new Set()};doc.bounds=computeBounds(doc);doc.layers=collectLayers(doc);return doc
}
function mul(A,B){return [A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]]}
function pt(M,x,y){return [M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]]}
function insertMatrix(e,b){const r=e.rot*Math.PI/180,c=Math.cos(r),s=Math.sin(r),sx=e.sx||1,sy=e.sy||1,bx=b?.base?.[0]||0,by=b?.base?.[1]||0;return mul([1,0,0,1,e.x,e.y],mul([c,s,-s,c,0,0],mul([sx,0,0,sy,0,0],[1,0,0,1,-bx,-by]))) }
function computeBounds(doc){let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;const add=(x,y)=>{if(!Number.isFinite(x)||!Number.isFinite(y))return;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)};
  function walk(list,M,depth){if(depth>8)return;for(const e of list){if(e.type==='LINE'){for(const p of [pt(M,e.x1,e.y1),pt(M,e.x2,e.y2)])add(...p)}else if(e.type==='LWPOLYLINE'){for(const q of e.points||[]){const p=pt(M,q[0],q[1]);add(...p)}}else if(e.type==='CIRCLE'||e.type==='ARC'){for(const q of [[e.x-e.r,e.y-e.r],[e.x+e.r,e.y+e.r]]){const p=pt(M,q[0],q[1]);add(...p)}}else if(e.type==='POINT'||e.type==='TEXT'||e.type==='MTEXT'){const p=pt(M,e.x,e.y);add(...p);if(e.h){const p2=pt(M,e.x+Math.max(e.h,(e.text||'').length*e.h*.6),e.y+e.h);add(...p2)}}else if(e.type==='INSERT'){const b=doc.blocks[e.name];if(b)walk(b.entities,mul(M,insertMatrix(e,b)),depth+1)}}}
  walk(doc.entities,[1,0,0,1,0,0],0);if(!Number.isFinite(minX))return {minX:0,minY:0,maxX:100,maxY:100,width:100,height:100};let w=maxX-minX,h=maxY-minY;if(w<=0)w=100;if(h<=0)h=100;const pad=Math.max(w,h)*.025;return {minX:minX-pad,minY:minY-pad,maxX:maxX+pad,maxY:maxY+pad,width:w+2*pad,height:h+2*pad}
}
function collectLayers(doc){const set=new Set(['0']);const walk=(list,depth)=>{if(depth>8)return;for(const e of list||[]){if(e.layer)set.add(String(e.layer));if(e.type==='INSERT'){const b=doc.blocks[e.name];if(b)walk(b.entities,depth+1)}}};walk(doc.entities,0);return [...set].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}))}
const unitMap={0:{name:'CAD',factor:1},1:{name:'in',factor:1},2:{name:'ft',factor:1},4:{name:'mm',factor:1},5:{name:'cm',factor:1},6:{name:'m',factor:1},7:{name:'km',factor:1}};
function unitInfo(doc){return unitMap[Number(doc?.unitsCode)||0]||{name:'CAD',factor:1}}
function layerVisible(doc,layer){return !doc?.hiddenLayers?.has(String(layer||'0'))}
function viewTransform(doc,width,height){const b=doc.bounds||computeBounds(doc),pad=8,s=Math.min((width-pad*2)/b.width,(height-pad*2)/b.height),ox=(width-b.width*s)/2-b.minX*s,oy=(height-b.height*s)/2+b.maxY*s;return {s,ox,oy,width,height}}
function normToWorld(doc,nx,ny,width,height){const v=viewTransform(doc,width,height),px=nx*width,py=ny*height;return {x:(px-v.ox)/v.s,y:(v.oy-py)/v.s}}
function worldToNorm(doc,x,y,width,height){const v=viewTransform(doc,width,height);return {x:(v.ox+x*v.s)/width,y:(v.oy-y*v.s)/height}}
const aci={1:'#d62828',2:'#d49a00',3:'#168b52',4:'#008da8',5:'#236bd7',6:'#8b5cf6',7:'#111827'};
function entityColor(e){return aci[Math.abs(e.color)]||'#263238'}
function drawEntity(ctx,e,doc,depth){if(depth>8||!layerVisible(doc,e.layer))return;ctx.strokeStyle=entityColor(e);ctx.fillStyle=entityColor(e);ctx.lineWidth=Math.max(.35,1/Math.max(.001,Math.abs(ctx.getTransform().a)));ctx.lineCap='round';ctx.lineJoin='round';
  if(e.type==='LINE'){ctx.beginPath();ctx.moveTo(e.x1,e.y1);ctx.lineTo(e.x2,e.y2);ctx.stroke()}
  else if(e.type==='LWPOLYLINE'){const p=e.points||[];if(p.length){ctx.beginPath();ctx.moveTo(p[0][0],p[0][1]);for(let i=1;i<p.length;i++)ctx.lineTo(p[i][0],p[i][1]);if(e.closed)ctx.closePath();ctx.stroke()}}
  else if(e.type==='CIRCLE'){ctx.beginPath();ctx.arc(e.x,e.y,e.r,0,Math.PI*2);ctx.stroke()}
  else if(e.type==='ARC'){let a1=e.a1*Math.PI/180,a2=e.a2*Math.PI/180;if(a2<a1)a2+=Math.PI*2;ctx.beginPath();ctx.arc(e.x,e.y,e.r,a1,a2,false);ctx.stroke()}
  else if(e.type==='POINT'){const r=2/Math.max(.001,Math.abs(ctx.getTransform().a));ctx.beginPath();ctx.arc(e.x,e.y,r,0,Math.PI*2);ctx.fill()}
  else if(e.type==='TEXT'||e.type==='MTEXT'){const h=Math.max(.1,e.h||2.5);ctx.save();ctx.translate(e.x,e.y);ctx.rotate((e.rot||0)*Math.PI/180);ctx.scale(1,-1);ctx.font=`${h}px Arial, sans-serif`;ctx.textBaseline='bottom';for(const [idx,line] of String(e.text||'').split('\n').entries())ctx.fillText(line,0,-idx*h*1.15);ctx.restore()}
  else if(e.type==='INSERT'){const b=doc.blocks[e.name];if(b){ctx.save();ctx.translate(e.x,e.y);ctx.rotate((e.rot||0)*Math.PI/180);ctx.scale(e.sx||1,e.sy||1);ctx.translate(-(b.base?.[0]||0),-(b.base?.[1]||0));for(const child of b.entities)drawEntity(ctx,child,doc,depth+1);ctx.restore()}}
}
function renderToContext(ctx,doc,width,height){const {s,ox,oy}=viewTransform(doc,width,height);doc._lastView={width,height,s,ox,oy};ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.setTransform(s,0,0,-s,ox,oy);for(const e of doc.entities)drawEntity(ctx,e,doc,0);ctx.restore()}
function createDocument(parsed){const b=parsed.bounds,ratio=Math.max(.15,Math.min(6,b.height/Math.max(1e-9,b.width))),baseW=1000,baseH=Math.round(baseW*ratio);return {__dxf:true,dxf:parsed,numPages:1,destroy:async()=>{},listLayers:()=>parsed.layers||collectLayers(parsed),setLayerVisible:(layer,visible)=>{if(visible)parsed.hiddenLayers.delete(String(layer));else parsed.hiddenLayers.add(String(layer))},isLayerVisible:(layer)=>layerVisible(parsed,layer),unitInfo:()=>unitInfo(parsed),normToWorld:(nx,ny,w=baseW,h=baseH)=>normToWorld(parsed,nx,ny,w,h),worldToNorm:(x,y,w=baseW,h=baseH)=>worldToNorm(parsed,x,y,w,h),getPage:async()=>({getViewport:({scale=1}={})=>({width:baseW*scale,height:baseH*scale}),render:({canvasContext,viewport})=>{let cancelled=false;const promise=Promise.resolve().then(()=>{if(cancelled)return;renderToContext(canvasContext,parsed,viewport.width,viewport.height)});return {promise,cancel(){cancelled=true}}}})}}
window.SiteCamDXF={parse,createDocument,renderToContext,unitInfo,normToWorld,worldToNorm};
})();

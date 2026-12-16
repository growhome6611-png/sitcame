import {current,dayVN} from './internal_management.mjs?v=90006';
export function normalizeStyle(p={}){return {shape:['severity','circle','rounded','outline','text'].includes(p.shape)?p.shape:'severity',criticalShape:p.criticalShape==='star'?'star':'triangle',size:Math.max(14,Math.min(56,Number(p.size)||24)),opacity:Math.max(20,Math.min(100,Number(p.opacity)||90))};}
export function pinLifecycle(pin,today=dayVN()){
 const state=pin.state??pin.status,deadline=current(pin).deadline||pin.deadline;
 if(state==='closed')return 'accepted';
 if(/^\d{4}-\d{2}-\d{2}$/.test(deadline||'')&&deadline<today)return 'overdue';
 if(pin.hasAfter===true||pin.localAfter||pin.afterName)return 'improved';
 return 'initial';
}
const statusColors={accepted:'#16834b',overdue:'#7331a1',improved:'#1762b5'};
export function pinVisual(pin,style){
 const p=normalizeStyle(style),m=current(pin),lifecycle=pinLifecycle(pin);
 const color=statusColors[lifecycle]||{safety:'#dc2626',quality:'#c45b08'}[m.issueType]||'#64748b';
 return {...p,color,lifecycle,shape:p.shape==='severity'?(m.severity==='critical'?p.criticalShape:m.severity==='high'?'square':'circle'):p.shape};
}
const pinIsOverdue=pin=>pinLifecycle(pin)==='overdue';
export function paintPin(ctx,pin,cx,cy,size,visualOverride=null){
 const style=visualOverride||pinVisual(pin),label=String(pin.code),color=style.color;let font=Math.max(8,size*(style.shape==='text'?.8:style.shape==='triangle'?.38:style.shape==='star'?.35:.56));
 ctx.save();ctx.globalAlpha=style.opacity/100;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`900 ${font}px system-ui,sans-serif`;
 const transform=ctx.getTransform(),canvasW=ctx.canvas.width/(Math.abs(transform.a)||1),canvasH=ctx.canvas.height/(Math.abs(transform.d)||1);
 const polygon=style.shape==='triangle'||style.shape==='star',fixed=polygon||style.shape==='circle'||style.shape==='square',w=fixed?size:Math.max(size,Math.ceil(ctx.measureText(label).width+size*.4)),x=Math.max(0,Math.min(canvasW-w,cx-w/2)),y=Math.max(0,Math.min(canvasH-size,cy-size));
 if(style.shape==='text'){ctx.lineJoin='round';ctx.lineWidth=Math.max(2,size*.16);ctx.strokeStyle='#fff';ctx.strokeText(label,x+w/2,y+size/2,w);ctx.fillStyle=color;ctx.fillText(label,x+w/2,y+size/2,w)}
 else{
   ctx.beginPath();
   if(style.shape==='triangle'){ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+size);ctx.lineTo(x,y+size);ctx.closePath()}
   else if(style.shape==='star'){for(let i=0;i<10;i++){const angle=-Math.PI/2+i*Math.PI/5,radius=i%2?.46:1,px=x+w/2+Math.cos(angle)*w/2*radius,py=y+size/2+Math.sin(angle)*size/2*radius;if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py)}ctx.closePath()}
   else ctx.roundRect(x,y,w,size,style.shape==='square'?0:style.shape==='circle'?size/2:Math.max(3,size*.18));
   ctx.lineJoin='round';ctx.lineWidth=Math.max(1,size*.06);ctx.strokeStyle='#fff';
   if(style.shape==='outline'){ctx.lineWidth=Math.max(2,size*.09);ctx.strokeStyle=color;ctx.stroke();ctx.fillStyle=color}else{ctx.fillStyle=color;ctx.fill();ctx.stroke();ctx.fillStyle='#fff'}
   const textW=w*(polygon?.46:.8);while(font>5&&ctx.measureText(label).width>textW){font--;ctx.font=`900 ${font}px system-ui,sans-serif`}
   ctx.fillText(label,x+w/2,y+size*(style.shape==='triangle'?.69:style.shape==='star'?.54:.5),textW);
 }
 if(!visualOverride&&pin.status==='closed'){const r=Math.max(3,size*.20),bx=Math.min(canvasW-r,x+w-r),by=Math.min(canvasH-r,y+size-r);ctx.globalAlpha=1;ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,r*.25);ctx.stroke();ctx.beginPath();ctx.moveTo(bx-r*.55,by);ctx.lineTo(bx-r*.12,by+r*.38);ctx.lineTo(bx+r*.55,by-r*.44);ctx.lineWidth=Math.max(1,r*.29);ctx.stroke();}
 if(!visualOverride&&pin.status!=='closed'){const last=pin.reviewHistory?.at(-1),symbol=pinIsOverdue(pin)?'!':pin.status==='review'?'…':last?.action==='reject'?'↻':null;if(symbol){const r=Math.max(5,size*.23),bx=Math.min(canvasW-r,x+w-r),by=Math.min(canvasH-r,y+size-r);ctx.globalAlpha=1;ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fillStyle=symbol==='!'?statusColors.overdue:'#174b95';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle='#fff';ctx.font=`bold ${Math.max(8,r*1.5)}px sans-serif`;ctx.fillText(symbol,bx,by)}}
 ctx.restore();
}
export function drawPin(ctx,pin,cx,cy,size,style,code){const m=current(pin);paintPin(ctx,{code,status:pin.state,deadline:m.deadline},cx,cy,size,{...pinVisual(pin,style)});if(pin.state==='closed'||(m.deadline&&m.deadline<dayVN()&&pin.state!=='closed')){ctx.save();ctx.globalAlpha=1;const r=Math.max(4,size*.18),x=Math.min(ctx.canvas.width/(Math.abs(ctx.getTransform().a)||1)-r,cx+size*.31),y=Math.max(r,cy-size*.18);ctx.fillStyle=pin.state==='closed'?statusColors.accepted:statusColors.overdue;ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#fff';ctx.font=`bold ${r*1.5}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(pin.state==='closed'?'✓':'!',x,y);ctx.restore();}}

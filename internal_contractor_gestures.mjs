export function mountPlanGestures({scroll,paper,active,onZoom}){
 const pointers=new Map();
 let zoom=1,gesture=null,suppressed=false;
 function anchor(clientX,clientY){
  const rect=paper.getBoundingClientRect();
  return {x:(clientX-rect.left)/Math.max(1,rect.width),y:(clientY-rect.top)/Math.max(1,rect.height)};
 }
 function zoomTo(value,point,clientX,clientY){
  zoom=Math.max(1,Math.min(6,value));
  paper.style.width=zoom*100+'%';
  const rect=paper.getBoundingClientRect();
  scroll.scrollLeft+=rect.left+point.x*rect.width-clientX;
  scroll.scrollTop+=rect.top+point.y*rect.height-clientY;
  onZoom(zoom);
 }
 function centerZoom(value){
  if(!active())return;
  const rect=scroll.getBoundingClientRect(),x=rect.left+scroll.clientWidth/2,y=rect.top+scroll.clientHeight/2;
  zoomTo(value,anchor(x,y),x,y);
 }
 function pair(){
  const [a,b]=pointers.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
 }
 function handleDown(e){
  if(!active()||e.button!==0||pointers.size>=2)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){
   const p=pair();
   gesture={kind:'pinch',start:Math.max(1,p.d),zoom,anchor:anchor(p.x,p.y)};
   suppressed=true;
   for(const id of pointers.keys())scroll.setPointerCapture?.(id);
  }else{
   suppressed=false;
   gesture={kind:'pan',x:e.clientX,y:e.clientY,left:scroll.scrollLeft,top:scroll.scrollTop};
  }
 }
 function handleMove(e){
  if(!gesture||!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2&&gesture.kind==='pinch'){
   const p=pair();
   zoomTo(gesture.zoom*p.d/gesture.start,gesture.anchor,p.x,p.y);
  }else if(gesture.kind==='pan'){
   const dx=gesture.x-e.clientX,dy=gesture.y-e.clientY;
   if(!suppressed&&Math.hypot(dx,dy)<6)return;
   if(!suppressed)scroll.setPointerCapture?.(e.pointerId);
   suppressed=true;scroll.scrollLeft=gesture.left+dx;scroll.scrollTop=gesture.top+dy;
  }
 }
 function handleEnd(e){
  if(!pointers.delete(e.pointerId))return;
  const point=pointers.values().next().value;
  gesture=point?{kind:'pan',x:point.x,y:point.y,left:scroll.scrollLeft,top:scroll.scrollTop}:null;
 }
 function handleClick(e){if(suppressed&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressed=false;}}
 function handleWheel(e){
  if(!active()||!e.ctrlKey)return;
  e.preventDefault();
  zoomTo(zoom*Math.exp(-e.deltaY*.005),anchor(e.clientX,e.clientY),e.clientX,e.clientY);
 }
 const handlers={pointerdown:handleDown,pointermove:handleMove,pointerup:handleEnd,pointercancel:handleEnd,lostpointercapture:handleEnd,pointerleave:e=>{
  if(!scroll.hasPointerCapture?.(e.pointerId))handleEnd(e);
 }};
 for(const [type,handler] of Object.entries(handlers))scroll.addEventListener(type,handler);
 scroll.addEventListener('click',handleClick,true);
 scroll.addEventListener('wheel',handleWheel,{passive:false});
 return {zoomBy:delta=>centerZoom(zoom+delta),reset(){
  pointers.clear();gesture=null;suppressed=false;zoom=1;paper.style.removeProperty('width');
  scroll.scrollTop=scroll.scrollLeft=0;onZoom(zoom);
 },destroy(){
  for(const [type,handler] of Object.entries(handlers))scroll.removeEventListener(type,handler);
  scroll.removeEventListener('click',handleClick,true);scroll.removeEventListener('wheel',handleWheel);
 }};
}

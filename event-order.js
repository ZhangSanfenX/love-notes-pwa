export function orderedEvents(events){return events.map((e,i)=>({e,i})).sort((a,b)=>(a.e.sortOrder??Number.MAX_SAFE_INTEGER)-(b.e.sortOrder??Number.MAX_SAFE_INTEGER)||a.i-b.i).map(x=>x.e);}
export function moveEvent(events,id,target,after=false){const list=orderedEvents(events),from=list.findIndex(e=>e.id===id);if(from<0||id===target)return list;const [item]=list.splice(from,1),to=list.findIndex(e=>e.id===target);if(to<0)return orderedEvents(events);list.splice(to+(after?1:0),0,item);return list.map((e,i)=>({...e,sortOrder:(i+1)*1024}));}
export function installEventDrag(list,getEvents,save,toast){
 const scroll=list.closest('#page-scroll'),filters=scroll?.querySelector('.filters');
 const cards=[...list.querySelectorAll('.event')];
 let drag=null,suppress=false,settling=false;
 const block=e=>{if(e.target.closest('.event'))e.preventDefault()};
 list.addEventListener('contextmenu',block);
 list.addEventListener('dragstart',block);
 list.addEventListener('selectstart',block);
 list.addEventListener('click',e=>{
  if(suppress||settling){e.stopImmediatePropagation();e.preventDefault()}
 },true);

 function start(item,id,x,y,touch){
  if(!item||settling||drag||cards.length<2)return;
  suppress=false;
  const d=drag={item,id,x,y,startX:x,startY:y,touch,from:cards.indexOf(item),active:false};
  d.to=d.from;
  d.timer=setTimeout(()=>{
   if(!list.isConnected||drag!==d)return;
   d.active=true;suppress=true;
   d.onBlur=()=>finish(true);
   window.addEventListener('blur',d.onBlur);
   d.boxes=cards.map(c=>c.getBoundingClientRect());
   d.scrollY=scroll.scrollTop;
   d.gap=d.boxes[1].top-d.boxes[0].bottom;
   d.step=d.boxes[d.from].height+d.gap;
   list.classList.add('sorting');
   item.classList.add('lifted');
   navigator.vibrate?.(15);
   frame(d);
  },390);
 }
 function move(x,y){
  const d=drag;if(!d)return;
  d.x=x;d.y=y;
  if(!d.active&&Math.hypot(x-d.startX,y-d.startY)>9)finish(true);
 }
 function frame(d){
  if(!list.isConnected||drag!==d){finish(true);return}
  const rect=scroll.getBoundingClientRect(),top=Math.max(rect.top,filters?.getBoundingClientRect().bottom||0);
  const speed=(Math.max(0,d.y-rect.bottom+58)-Math.max(0,top+52-d.y))/5;
  if(speed&&Math.abs(d.y-d.startY)>6)scroll.scrollTop+=Math.max(-13,Math.min(13,speed));
  position(d);
  d.raf=requestAnimationFrame(()=>frame(d));
 }
 function position(d){
  const box=d.boxes[d.from],delta=d.y-d.startY+scroll.scrollTop-d.scrollY;
  const dy=Math.max(d.boxes[0].top-box.top,Math.min(d.boxes.at(-1).bottom-box.bottom,delta));
  const dx=Math.max(-12,Math.min(12,(d.x-d.startX)*.25));
  d.item.style.transform='translate3d('+dx+'px,'+dy+'px,0)';
  // Compare with the original layout so moving neighbours cannot flip the target back.
  let to=d.from;
  while(to<cards.length-1&&box.bottom+dy>d.boxes[to+1].top+d.boxes[to+1].height/2)to++;
  while(to>0&&box.top+dy<d.boxes[to-1].top+d.boxes[to-1].height/2)to--;
  if(to!==d.to){
   d.to=to;
   cards.forEach((card,i)=>{
    if(card===d.item)return;
    const shift=i>d.from&&i<=to?-d.step:i<d.from&&i>=to?d.step:0;
    card.style.transform=shift?'translate3d(0,'+shift+'px,0)':'';
   });
  }
 }
 function finish(cancel){
  const d=drag;if(!d)return;
  drag=null;clearTimeout(d.timer);cancelAnimationFrame(d.raf);
  if(!d.active)return;
  window.removeEventListener('blur',d.onBlur);
  if(!cancel)position(d);
  settling=true;
  const to=cancel?d.from:d.to,after=to>d.from;
  const edge=after?'bottom':'top';
  d.item.classList.remove('lifted');
  d.item.classList.add('landing');
  d.item.style.transform='translate3d(0,'+(d.boxes[to][edge]-d.boxes[d.from][edge])+'px,0)';
  if(cancel)for(const card of cards)card.style.transform='';
  setTimeout(async()=>{
   try{
    if(list.isConnected&&to!==d.from){
     const current=getEvents();
     if(current.some(e=>e.id===d.item.dataset.id)&&current.some(e=>e.id===cards[to].dataset.id))
      await save(moveEvent(current,d.item.dataset.id,cards[to].dataset.id,after));
    }
   }finally{
    list.classList.remove('sorting');
    d.item.classList.remove('landing');
    for(const card of cards)card.style.transform='';
    list.dispatchEvent(new Event('orderend'));
    settling=false;setTimeout(()=>{if(!drag)suppress=false},220);
   }
  },matchMedia('(prefers-reduced-motion: reduce)').matches?0:180);
 }
 // Touch events retain the original target even when the finger leaves its bounds.
 list.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){finish(true);return}
  const t=e.touches[0];start(e.target.closest('.event'),t.identifier,t.clientX,t.clientY,true);
 },{passive:true});
 list.addEventListener('touchmove',e=>{
  if(!drag?.touch)return;
  if(e.touches.length!==1||!e.cancelable){finish(true);return}
  if(drag.active)e.preventDefault();
  const t=e.touches[0];move(t.clientX,t.clientY);
 },{passive:false});
 list.addEventListener('touchend',e=>{
  if(!drag?.touch)return;
  if(drag.active&&e.cancelable)e.preventDefault();
  finish(false);
 },{passive:false});
 list.addEventListener('touchcancel',()=>finish(true));
 list.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||e.button!==0||!e.isPrimary)return;
  const item=e.target.closest('.event');if(!item)return;
  start(item,e.pointerId,e.clientX,e.clientY,false);
  if(drag?.id===e.pointerId)item.setPointerCapture(e.pointerId);
 });
 list.addEventListener('pointermove',e=>{if(drag&&!drag.touch&&drag.id===e.pointerId)move(e.clientX,e.clientY)});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])list.addEventListener(type,e=>{
  if(drag&&!drag.touch&&drag.id===e.pointerId)finish(type!=='pointerup');
 });
 list.addEventListener('keydown',e=>{
  if(e.key==='Escape'){finish(true);return}
  const item=e.target.closest('.event');
  if(!item||drag||settling||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
  const down=e.key==='ArrowDown',next=cards[cards.indexOf(item)+(down?1:-1)];
  if(next){e.preventDefault();save(moveEvent(getEvents(),item.dataset.id,next.dataset.id,down))}
 });
}

import {compatiblePreview,displaySource,mediaPreview} from './compatible-photos.js';

export function openPhotoGallery(sheet,photos,start=0,resolve=src=>src){
 if(!photos.length)return;
 let index=start,zoom=1,x=0,y=0,offset=0,gesture,lastTap,settling;
 const pointers=new Map(),slides=new Map();
 const d=sheet('查看照片','<div class="film" tabindex="0" aria-label="左右滑动切换，双指或双击缩放"></div>',
  '<span class="position" aria-live="polite"></span><a data-gallery-save download>保存原图</a>');
 d.classList.add('lightbox');
 const film=d.querySelector('.film'),save=d.querySelector('a'),position=d.querySelector('.position');
 let w=film.clientWidth,h=film.clientHeight,frame=0,savedSlide;
 const width=()=>w+18;
 function schedulePaint(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint()})
 }
 const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
 function bounds(){
  const img=slides.get(index)?.img;if(!img?.naturalWidth)return;
  const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  x=clamp(x,Math.max(0,(img.naturalWidth*fit*zoom-w)/2));
  y=clamp(y,Math.max(0,(img.naturalHeight*fit*zoom-h)/2))
 }
 function paint(animate=false){
  if(frame){cancelAnimationFrame(frame);frame=0}
  if(zoom>1)bounds();
  for(const [i,s] of slides){
   s.el.style.transition=s.img.style.transition=animate?'transform 240ms cubic-bezier(.2,.75,.24,1)':'none';
   s.el.style.transform='translate3d('+((i-index)*width()+offset)+'px,0,0)';
   s.img.style.transform=i===index?'translate3d('+x+'px,'+y+'px,0) scale('+zoom+')':'none';
   if(s.hidden!==(i!==index)){s.hidden=i!==index;s.el.setAttribute('aria-hidden',String(s.hidden))}
  }
 }
 function footer(){
  position.textContent=(index+1)+' / '+photos.length;
  const slide=slides.get(index);
  if(savedSlide===slide&&slide?.src)return;
  const src=slide?.src;
  savedSlide=src?slide:null;
  if(src){
   save.href=src;save.download='回忆-'+(index+1)+'.'+(src.match(/^data:image\/(\w+)/)?.[1]||'jpg')
  }else save.removeAttribute('href')
 }
 async function load(i){
  const el=document.createElement('div'),img=new Image(),label=document.createElement('span');
  const s={el,img};slides.set(i,s);
  img.decoding='async';img.alt='照片 '+(i+1);img.draggable=false;label.textContent='加载中…';el.append(img,label);film.append(el);
  try{
   const ref=photos[i];
   const preview=typeof ref==='string'&&ref.startsWith('media:')&&await mediaPreview(ref);
   if(!el.isConnected)return;
   if(preview){img.onload=()=>label.remove();img.src=preview}
   const src=await resolve(ref);if(!el.isConnected)return;
   s.src=src;if(i===index)footer();
   img.onload=()=>label.remove();
   img.onerror=async()=>{
    img.onerror=null;
    try{const preview=await compatiblePreview(src);if(!preview||preview===src)throw Error();
     img.onerror=()=>label.textContent='无法预览，请保存原图';img.src=preview
    }catch{label.textContent='无法预览，请保存原图'}
   };
   if(!preview)img.src=await displaySource(src)
  }catch{label.textContent='加载失败，请稍后重试'}
 }
 function refresh(){
  for(const [i,s] of slides)if(Math.abs(i-index)>1){s.el.remove();slides.delete(i)}
  for(const i of [index,index-1,index+1])if(i>=0&&i<photos.length&&!slides.has(i))load(i);
  footer();paint()
 }
 function move(step){
  if(settling)return;
  const next=Math.min(photos.length-1,Math.max(0,index+step));
  offset=0;
  if(index!==next){zoom=1;x=y=0;index=next;footer();lastTap=null;
   settling=setTimeout(()=>{settling=null;refresh()},245)
  }
  paint(true)
 }
 const points=()=>Array.from(pointers.values());
 function mid(){
  const [a,b]=points(),r=film.getBoundingClientRect();
  return {x:(a.x+b.x)/2-r.left-r.width/2,y:(a.y+b.y)/2-r.top-r.height/2,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 function begin(pinched=false){
  gesture={...points()[0],x0:x,y0:y,z:zoom,started:performance.now(),pinched};
  if(pointers.size===2){gesture.center=mid();gesture.pinched=true;offset=0;lastTap=null}
 }
 film.onpointerdown=e=>{
  if(e.button!==0||pointers.size>=2)return;
  if(settling){clearTimeout(settling);settling=null;refresh()}
  film.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});begin()
 };
 film.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const g=gesture,dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(pointers.size===2){
   const m=mid(),a=g.center;
   zoom=Math.min(5,Math.max(1,g.z*m.dist/a.dist));
   x=m.x-(a.x-g.x0)*zoom/g.z;y=m.y-(a.y-g.y0)*zoom/g.z
  }else if(zoom>1){x=g.x0+dx;y=g.y0+dy}
  else if(!g.pinched){
   const edge=(index===0&&dx>0)||(index===photos.length-1&&dx<0);
   offset=edge?52*Math.tanh(dx/175):clamp(dx,width())
  }
  schedulePaint()
 };
 function end(e){
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size){begin(true);return}
  const g=gesture,delta=performance.now()-g.started;
  if(e.type!=='pointerup'||g.pinched){offset=0;paint(true);return}
  if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<9&&delta<350){
   if(lastTap&&performance.now()-lastTap.t<320&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<40){
    zoom=zoom>1?1:2.5;const r=film.getBoundingClientRect();
    x=(r.left+r.width/2-e.clientX)*(zoom-1);y=(r.top+r.height/2-e.clientY)*(zoom-1);
    offset=0;lastTap=null;paint(true);return
   }
   lastTap={t:performance.now(),x:e.clientX,y:e.clientY}
  }
  if(zoom===1)move(Math.abs(offset)>Math.min(85,width()*.23)||(delta<260&&Math.abs(offset)>32)?-Math.sign(offset):0)
 }
 film.onpointerup=film.onpointercancel=film.onlostpointercapture=end;
 d.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}};
 const observer=new ResizeObserver(()=>{w=film.clientWidth;h=film.clientHeight;schedulePaint()});observer.observe(film);
 d.addEventListener('close',()=>{clearTimeout(settling);cancelAnimationFrame(frame);observer.disconnect();slides.clear()},{once:true});
 refresh();film.focus();return d
}

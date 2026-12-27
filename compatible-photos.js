// Decoding is local. Originals are never replaced by these display derivatives.
const cache=new Map(),inflight=new Map(),recent=new Map();let converter,generation=0;
export function clearPhotoPreviews(){generation++;globalThis.caches?.delete("love-heif-v1").catch(()=>{});cache.clear();inflight.clear();recent.clear();}
export function heifPhoto(uri){
  if(/^data:image\/(heic|heif)/i.test(uri))return true;
  if(typeof uri!=='string'||!uri.startsWith('data:')||/^data:image\/(jpeg|png|webp|gif|avif);/i.test(uri))return false;
  try{const bytes=atob(uri.slice(uri.indexOf(',')+1,uri.indexOf(',')+89));return bytes.slice(4,8)==='ftyp'&&/(heic|heix|hevc|hevx|mif1|msf1)/.test(bytes.slice(8));}catch{return false;}
}
function nativeImage(uri){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('设备无法直接预览此格式'));image.src=uri;});}
function loadConverter(){
  return converter??=import('./vendor/heic/heic-to.js').catch(e=>{converter=null;throw e})
}
async function decodeHeif(uri){
  const {heicTo}=await loadConverter();
  const encoded=uri.slice(uri.indexOf(',')+1);
  let bytes;
  if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
  else{
    const raw=atob(encoded);bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  }
  return heicTo({blob:new Blob([bytes],{type:'image/heic'}),type:'bitmap'})
}
export async function displayImage(uri){
  try{return await nativeImage(uri)}catch(error){
    if(!heifPhoto(uri))throw error;
    return decodeHeif(uri)
  }
}
// Keep at most 12 MiB of source strings for fast repeated reads.
const keep=(key,value)=>{
  cache.set(key,value);
  while(cache.size>8)cache.delete(cache.keys().next().value);
  return value;
};
async function readPreview(key){
  if(cache.has(key))return cache.get(key);
  const epoch=generation;
  try{
    const hit=await globalThis.caches?.match('./_heif/'+key,{cacheName:'love-heif-v1'});
    if(hit){const value=await hit.text();if(epoch===generation)return keep(key,value)}
  }catch{}
}
export function mediaPreview(ref){
  if(/^media:[a-f0-9]{64}$/.test(ref))return readPreview('2048:'+ref.slice(6));
}
async function storePreview(key,value,epoch){
  try{
    const disk=await caches.open('love-heif-v1');
    if(epoch!==generation)return;
    await disk.put('./_heif/'+key,new Response(value));
    const keys=await disk.keys();
    for(const old of keys.slice(0,Math.max(0,keys.length-30)))await disk.delete(old);
  }catch{}
}
async function renderPreview(uri,maxSide){
  const image=await displayImage(uri);
  try{
    const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
    if(!w||!h||w*h>80000000)throw Error('图片尺寸过大，请先导出较小的 JPEG');
    const scale=Math.min(1,maxSide/Math.max(w,h)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      canvas.width=canvas.height=1;
      if(!blob)return reject(Error('无法生成预览'));
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(blob)
    },'image/jpeg',.94))
  }finally{image.close?.()}
}
let decoding=Promise.resolve();
async function prepare(uri,maxSide,epoch){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uri));
  const key=maxSide+':'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  if(cache.has(key))return cache.get(key);
  if(inflight.has(key))return inflight.get(key);
  const task=(async()=>{
    const heif=heifPhoto(uri);
    if(heif){
      const hit=await readPreview(key);
      if(hit)return hit
    }
    // Serialize large decodes, but never queue disk hits behind them.
    const job=decoding.then(()=>{
      if(epoch!==generation)throw Error('账号已切换');
      return renderPreview(uri,maxSide)
    });
    decoding=job.then(()=>{},()=>{});
    const value=await job;
    if(epoch===generation){
      keep(key,value);
      if(heif&&globalThis.caches)void storePreview(key,value,epoch)
    }
    return value
  })();
  inflight.set(key,task);
  try{return await task}finally{if(inflight.get(key)===task)inflight.delete(key)}
}
export function compatiblePreview(uri,maxSide=2048){
  if(maxSide!==2048)return prepare(uri,maxSide,generation);
  const existing=recent.get(uri);
  if(existing)return existing;
  const task=prepare(uri,maxSide,generation);
  recent.set(uri,task);
  while(recent.size>4)recent.delete(recent.keys().next().value);
  let size=0;
  for(const src of [...recent.keys()].reverse()){
    size+=src.length;
    if(size>12*1024*1024)recent.delete(src)
  }
  task.catch(()=>{if(recent.get(uri)===task)recent.delete(uri)});
  return task
}
export function warmPhoto(uri){
  if(heifPhoto(uri))compatiblePreview(uri).catch(()=>{});
  return uri
}
export function displaySource(uri){
  return heifPhoto(uri)?compatiblePreview(uri):uri
}
export function installPhotoFallback(){
  // Prepare the local decoder while the system photo picker is open.
  document.addEventListener('click',e=>{
    if(e.target instanceof HTMLInputElement&&e.target.type==='file'&&e.target.accept.includes('image')&&!/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent))
      loadConverter().then(m=>m.warmDecoder?.()).catch(()=>{})
  },true);

  const attempts=new WeakMap();document.addEventListener('error',async event=>{const image=event.target;if(!(image instanceof HTMLImageElement))return;const uri=image.getAttribute('src')||'';if(!uri.startsWith('data:image/')||attempts.get(image)===uri)return;attempts.set(image,uri);
    try{const preview=await compatiblePreview(uri);if(image.isConnected&&image.getAttribute('src')===uri){attempts.set(image,preview);image.src=preview;image.dataset.compatiblePreview='true';}}catch{if(image.getAttribute('src')===uri)image.alt='此格式暂无法预览，可打开后保存原文件查看';}
  },true);
}

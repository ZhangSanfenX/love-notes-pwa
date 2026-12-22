// Decoding is local. Originals are never replaced by these display derivatives.
const cache=new Map(),inflight=new Map();let converter,generation=0;
export function clearPhotoPreviews(){generation++;globalThis.caches?.delete("love-heif-v1").catch(()=>{});cache.clear();inflight.clear();}
export function heifPhoto(uri){
  if(/^data:image\/(heic|heif)/i.test(uri))return true;
  try{const bytes=atob(uri.slice(uri.indexOf(',')+1,uri.indexOf(',')+89));return bytes.slice(4,8)==='ftyp'&&/(heic|heix|hevc|hevx|mif1|msf1)/.test(bytes.slice(8));}catch{return false;}
}
function nativeImage(uri){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('设备无法直接预览此格式'));image.src=uri;});}
export async function displayImage(uri){
  try{return await nativeImage(uri);}catch(error){if(!heifPhoto(uri))throw error;}
  converter||=import('./vendor/heic/heic-to.js');const {heicTo}=await converter;
  const comma=uri.indexOf(','),raw=atob(uri.slice(comma+1)),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return heicTo({blob:new Blob([bytes],{type:'image/heic'}),type:'bitmap'});
}
export async function compatiblePreview(uri,maxSide=2048){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uri)),key=maxSide+':'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  if(cache.has(key))return cache.get(key);if(inflight.has(key))return inflight.get(key);
  const epoch=generation,task=(async()=>{const url='./_heif/'+key;
  let disk;
  try{
    if(heifPhoto(uri)&&globalThis.caches){
      disk=await caches.open('love-heif-v1');
      const hit=await disk.match(url);
      if(hit)return await hit.text();
    }
  }catch{}
  const image=await displayImage(uri);try{const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;if(!w||!h||w*h>80000000)throw Error('图片尺寸过大，请先导出较小的 JPEG');const scale=Math.min(1,maxSide/Math.max(w,h)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/jpeg',.94);canvas.width=canvas.height=1;if(epoch===generation){
   cache.set(key,result);
   if(disk)try{
    const keys=await disk.keys();
    for(const x of keys.slice(0,Math.max(0,keys.length-29)))await disk.delete(x);
    if(epoch===generation)await disk.put(url,new Response(result));
   }catch{}
  }while(cache.size>8)cache.delete(cache.keys().next().value);return result;}finally{image.close?.();}})();
  inflight.set(key,task);try{return await task;}finally{if(inflight.get(key)===task)inflight.delete(key);}
}
export function installPhotoFallback(){
  const attempts=new WeakMap();document.addEventListener('error',async event=>{const image=event.target;if(!(image instanceof HTMLImageElement))return;const uri=image.getAttribute('src')||'';if(!uri.startsWith('data:image/')||attempts.get(image)===uri)return;attempts.set(image,uri);
    try{const preview=await compatiblePreview(uri);if(image.isConnected&&image.getAttribute('src')===uri){attempts.set(image,preview);image.src=preview;image.dataset.compatiblePreview='true';}}catch{if(image.getAttribute('src')===uri)image.alt='此格式暂无法预览，可打开后保存原文件查看';}
  },true);
}

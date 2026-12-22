// Build display sprites once from the original atlases, using the original cut boundaries.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('fs'),path=require('path');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
 const p=await browser.newPage(),root=path.resolve(__dirname,'..');
 await p.route('http://localhost/**',route=>{
  const file=new URL(route.request().url()).pathname.slice(1);
  return file?route.fulfill({path:path.join(root,file)}):route.fulfill({contentType:'text/html',body:'<html></html>'})
 });
 await p.goto('http://localhost/');
 const out=await p.evaluate(async()=>{
 const art={tiger:[],lamb:[],pairs:[]};
 function gap(counts,expected,radius){let best=Math.floor(expected),score=Infinity;for(let i=Math.max(2,Math.floor(expected-radius));i<Math.min(counts.length-2,expected+radius);i++){let n=0;for(let k=-2;k<=2;k++)n+=counts[i+k];const s=n*1000+Math.abs(i-expected);if(s<score){best=i;score=s;}}return best;}
function loadImage(src){return new Promise((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=fail;img.src=src})}
async function loadArt(){
  const image=await loadImage('./assets/mood_atlas.png'),c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const {width:w,height:h}=c,data=ctx.getImageData(0,0,w,h).data,rows=new Array(h).fill(0);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>64)rows[y]++;
  const ys=[0,...[1,2,3,4].map(i=>gap(rows,i*h/5,h/20)),h];for(let row=0;row<5;row++){const columns=new Array(w).fill(0);for(let y=ys[row];y<ys[row+1];y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>64)columns[x]++;const xs=[0,...[1,2,3,4,5].map(i=>gap(columns,i*w/6,w/24)),w];for(let col=0;col<6;col++){let left=xs[col+1],right=xs[col],top=ys[row+1],bottom=ys[row];for(let y=ys[row];y<ys[row+1];y++)for(let x=xs[col];x<xs[col+1];x++)if(data[(y*w+x)*4+3]>64){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}left=Math.max(xs[col],left-2);top=Math.max(ys[row],top-2);right=Math.min(xs[col+1],right+3);bottom=Math.min(ys[row+1],bottom+3);const tile=document.createElement('canvas');tile.width=right-left;tile.height=bottom-top;tile.getContext('2d').drawImage(c,left,top,tile.width,tile.height,0,0,tile.width,tile.height);art[col<3?'tiger':'lamb'][row*3+col%3]=tile.toDataURL('image/webp',.95);}}
  for(const [source,offset] of [['interaction_atlas.png',0],['interaction_reverse_atlas.png',6],['interaction_daily_atlas.png',12],['interaction_couple_atlas.png',18]]){const pairImage=await loadImage('./assets/'+source),pc=document.createElement('canvas');pc.width=pairImage.width;pc.height=pairImage.height;const px=pc.getContext('2d',{willReadFrequently:true});px.drawImage(pairImage,0,0);const pd=px.getImageData(0,0,pc.width,pc.height).data,pr=new Array(pc.height).fill(0);for(let y=0;y<pc.height;y++)for(let x=0;x<pc.width;x++)if(pd[(y*pc.width+x)*4+3]>64)pr[y]++;const py=[0,gap(pr,pc.height/2,pc.height/20),pc.height];for(let row=0;row<2;row++){const counts=new Array(pc.width).fill(0);for(let y=py[row];y<py[row+1];y++)for(let x=0;x<pc.width;x++)if(pd[(y*pc.width+x)*4+3]>64)counts[x]++;const cuts=[0,gap(counts,pc.width/3,pc.width/24),gap(counts,pc.width*2/3,pc.width/24),pc.width];for(let col=0;col<3;col++){const tile=document.createElement('canvas');tile.width=cuts[col+1]-cuts[col];tile.height=py[row+1]-py[row];tile.getContext('2d').drawImage(pc,cuts[col],py[row],tile.width,tile.height,0,0,tile.width,tile.height);art.pairs[offset+row*3+col]=tile.toDataURL('image/webp',.95);}}}

}

 await loadArt();return art;
 });
 const dir=path.join(root,'assets','moods');fs.mkdirSync(dir,{recursive:true});
 for(const [group,items] of Object.entries(out))items.forEach((uri,i)=>{
 if(!uri.startsWith('data:image/webp;'))throw Error('WebP encoder unavailable');
 fs.writeFileSync(path.join(dir,group+i+'.webp'),Buffer.from(uri.split(',')[1],'base64'))
 });
 }finally{await browser.close()}
})();

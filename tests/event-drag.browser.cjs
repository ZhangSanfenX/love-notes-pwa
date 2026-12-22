const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:390,height:800},hasTouch:true,isMobile:true});
  await p.route('http://localhost/**',async route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   if(['event-order.js','app.css','duo.css'].includes(file))return route.fulfill({path:path.join(__dirname,'..',file)});
   return route.fulfill({contentType:'text/html',body:'<meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=app.css><link rel=stylesheet href=duo.css><div id=app><div id=page-scroll><main id=main><div class=filters>全部</div><div id=event-list></div></main></div></div>'});
  });
  await p.goto('http://localhost/');
  await p.evaluate(async()=>{
   const {installEventDrag}=await import('./event-order.js'),list=document.querySelector('#event-list');
   let events=Array.from({length:16},(_,i)=>({id:String(i)}));
   list.innerHTML=events.map(e=>'<button class=event style="height:90px" data-id="'+e.id+'"><span>纪念日 '+e.id+'</span></button>').join('');
   window.saved=[];window.opened=0;
   installEventDrag(list,()=>events,v=>window.saved.push(v.map(e=>e.id)));
   list.onclick=()=>window.opened++;
  });
  const cd=await p.context().newCDPSession(p),touch=(type,y)=>cd.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:y?[{x:150,y}]:[]});
  const first=p.locator('.event').first(),second=p.locator('.event').nth(1);
  const y=Math.round((await first.boundingBox()).y+45);
  assert.equal(await first.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))),false);
  await touch('Start',y);await p.waitForTimeout(470);
  await touch('Move',y+15);await touch('Move',y+106);await p.waitForTimeout(220);
  assert.ok(Math.abs((await first.boundingBox()).y+45-y-106)<7);
  assert.ok((await second.boundingBox()).y<y);
  await touch('Cancel');await p.waitForTimeout(250);
  assert.equal(await p.evaluate(()=>window.saved.length),0);
  await touch('Start',y);await p.waitForTimeout(450);
  await touch('Move',y+200);await p.waitForTimeout(90);await touch('End');await p.waitForTimeout(270);
  assert.deepEqual(await p.evaluate(()=>window.saved[0].slice(0,3)),['1','2','0']);
  assert.equal(await p.evaluate(()=>window.opened),0);
  await p.mouse.move(150,y+200);await p.mouse.down();await p.waitForTimeout(460);await p.mouse.move(150,y,{steps:5});await p.waitForTimeout(100);await p.mouse.up();await p.waitForTimeout(280);
  assert.deepEqual(await p.evaluate(()=>window.saved[1].slice(0,3)),['2','0','1']);
  await touch('Start',y+250);await touch('Move',y+180);await touch('Move',y+60);await touch('End');await p.waitForTimeout(300);
  assert.ok(await p.locator('#page-scroll').evaluate(e=>e.scrollTop>0));
  assert.equal(await p.evaluate(()=>window.saved.length),2);
  console.log('PASS touch drag, animated reflow, cancellation, context menu, mouse and native scrolling');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:390,height:800},hasTouch:true,isMobile:true});
  const errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.stack||String(e)));
  await p.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='localhost')return route.abort();
   const file=u.pathname.slice(1)||'index.html';
   const src=path.join(__dirname,'..',file);
   if(file==='app.js')return route.fulfill({contentType:'text/javascript',body:require('fs').readFileSync(src,'utf8')+`
    window.testing={editTripColors,showMap,editEvent,editStyle,openTarget,route(target){openTarget(target);return [page,mapMode,extra]},simulate(){
     window.calls=[];
     Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail){
      window.finishLocation=()=>window.failLocation?fail():ok({coords:{latitude:31.23,longitude:121.47}})
     }}});
     pair={visits:{110000:{ZYW:[],CSX:[]}},palette:{shared:paletteData()},places:[],avatars:{},moods:{},wishes:[]};
     cloud.state.session={user:{username:'ZYW',id:'test'}};watchedUser='test';
     cloud.sync=async()=>{calls.push('journal');cloud.status='已同步'};
     // Window focus also starts a passive check. Count only forced refreshes here.
     pullPair=async(redraw,force)=>{if(force)calls.push('pair')};
    }};`});
   return route.fulfill({path:src}).catch(()=>route.abort());
  });
  await p.goto('http://localhost/');
  await p.waitForSelector('#page-scroll');
  await p.evaluate(()=>testing.simulate());
  const nav=p.locator('[data-page=map]');
  const selected=i=>p.waitForSelector('[data-act=map'+i+'][aria-pressed=true]');
  const swipe=async(selector,right)=>{
   const el=p.locator(selector).first();await el.scrollIntoViewIfNeeded();
   const box=await el.boundingBox();
   const y=box.y+box.height/2;
   await p.mouse.move(right?65:295,y);await p.mouse.down();
   await p.mouse.move(right?295:65,y,{steps:12});await p.mouse.up();
   await p.waitForTimeout(400)
  };
  await nav.click();await selected(0);
  await p.waitForFunction(()=>!!window.finishLocation);
  const y=await p.evaluate(()=>{
   const rows=document.querySelector('#footRows'),page=document.querySelector('#page-scroll');
   rows.style.minHeight='1800px';page.scrollTop=580;
   return page.scrollTop
  });
  assert.ok(y>400);
  await p.evaluate(fail=>{window.failLocation=fail;finishLocation()},process.argv.includes('--deny'));
  await p.waitForSelector('.chosenPin',{state:'attached'});
  await p.waitForTimeout(400);
  assert.equal(await p.locator('#page-scroll').evaluate(el=>el.scrollTop),y);
  await p.evaluate(()=>{document.querySelector('#footRows').style.minHeight='';document.querySelector('#page-scroll').scrollTop=0});

  await swipe('.mapSwitch',true);await selected(0);
  const touch=await p.context().newCDPSession(p);
  async function touchLeft(selector){
   const box=await p.locator(selector).first().boundingBox();
   const send=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:box.y+box.height/2}]:[]});
   await send('touchStart',285);
   for(let x=265;x>=105;x-=20)await send('touchMove',x);
   await send('touchEnd');
   await selected(1);
  }
  await touchLeft('.mapSwitch');
  await p.waitForSelector('#cityPanel');
  await p.waitForTimeout(300);
  await p.locator('[data-act=map0]').click();await selected(0);
  await touchLeft('.mapBody h2');
  await p.waitForSelector('#cityPanel');
  await p.waitForTimeout(300);
  await p.locator('[data-act=map0]').tap();await selected(0);
  await p.locator('[data-act=map1]').tap();await selected(1);
  await p.waitForSelector('#cityPanel');
  await swipe('.tripViewport',false);
  assert.equal(await p.locator('[data-act=ours]').getAttribute('aria-pressed'),'true');
  await swipe('.tripViewport',true);
  assert.equal(await p.locator('[data-act=mine]').getAttribute('aria-pressed'),'true');
  await swipe('.tripViewport',true);await selected(0);
  await nav.click();await selected(1);await p.waitForSelector('#cityPanel');
  await p.evaluate(()=>document.querySelector('#page-scroll').scrollTop=200);
  await nav.dblclick();await p.waitForTimeout(650);
  await selected(1);
  assert.equal(await p.locator('#page-scroll').evaluate(e=>e.scrollTop),0);
  // The second press starts inside the window, but ends after the single tap deadline.
  await nav.click();await p.waitForTimeout(230);await p.mouse.down();await p.waitForTimeout(230);
  assert.equal(await p.locator('[data-act=map1]').getAttribute('aria-pressed'),'true');
  await p.mouse.up();await p.waitForTimeout(400);
  assert.equal(await p.locator('[data-act=map1]').getAttribute('aria-pressed'),'true');
  for(const key of ['home','together','notes']){
   const tab=p.locator('[data-page='+key+']');await tab.click();
   await p.evaluate(()=>{document.querySelector('#main').style.minHeight='2000px';document.querySelector('#page-scroll').scrollTop=260});
   await p.waitForTimeout(400);await tab.dblclick();await p.waitForTimeout(650);
   assert.equal(await p.locator('#page-scroll').evaluate(e=>e.scrollTop),0)
  }
  await p.evaluate(()=>testing.editEvent());
  const close=p.locator('dialog[open] [aria-label="关闭"]').first();
  const size=await close.boundingBox();assert.ok(size.width>=44&&size.height>=44);
  await close.click();
  assert.deepEqual(errors,[]);
  console.log('PASS map swipe, nested list, dock shortcut, four double taps and close target');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

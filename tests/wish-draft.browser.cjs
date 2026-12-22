const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:320,height:800},hasTouch:true,isMobile:true});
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
     duoRequest=async a=>{calls.push(a);return {kinds:[]}};
     window.showWishes=()=>{openTarget('wishes');render()};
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
  await p.evaluate(()=>showWishes());
  const launch=p.locator('#journal-compose'),d=p.locator('.wishEditor[open]'),input=d.locator('textarea');
  await launch.click();
  assert.ok(await d.locator('h2 svg').isVisible());
  assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.querySelector('.modal-foot').scrollWidth<=el.clientWidth));
  await input.fill('Sunday picnic');
  await d.locator('[data-act=stashWish]').click();
  await launch.click();assert.equal(await input.inputValue(),'Sunday picnic');
  await p.keyboard.press('Escape');
  await launch.click();assert.equal(await input.inputValue(),'Sunday picnic');
  await d.locator('.modal-foot [data-close]').click();
  await launch.click();assert.equal(await input.inputValue(),'');
  assert.equal(await p.evaluate(()=>calls.filter(a=>a.op==='wish').length),0);
  await input.fill('See stars');
  await d.locator('.primary').click();
  await d.waitFor({state:'hidden'});
  await launch.click();assert.equal(await input.inputValue(),'');
  assert.deepEqual(await p.evaluate(()=>calls.filter(a=>a.op==='wish').map(a=>a.name)),['See stars']);
  assert.deepEqual(errors,[]);
  console.log('PASS wish draft, close, discard, send, narrow layout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

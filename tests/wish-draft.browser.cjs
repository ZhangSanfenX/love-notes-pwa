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
     duoRequest=async a=>{
      calls.push(a);
      const w=pair.wishes.find(w=>w.id===a.id);
      if(a.op==='locks')w.locks=a.checked?['ZYW']:[];
      if(a.op==='editWish'){
       if(window.failEdit)throw Error('offline');
       w.name=a.name;w.editedAt=Date.now();w.version=(w.version||0)+1
      }
      return {kinds:new Set(w?['wishes']:[])}
     };
     window.seed=()=>{
      const make=(id,day,done=[],locks=[])=>({id,owner:'CSX',name:id,createdAt:Date.UTC(2026,1,day),done,locks,completedAt:done.length===2?'2026-02-08T00:00:00Z':null});
      pair.wishes=[make('完成',1,['ZYW','CSX']),make('看海',6),make('一起去看星星',2,['CSX'],['CSX'])];
      render()
     };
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
  await p.keyboard.press('Escape');
  await p.evaluate(()=>seed());
  const titles=p.locator('.task strong');
  assert.deepEqual(await titles.allTextContents(),['一起去看星星','看海','完成']);
  assert.match(await p.locator('.taskMeta').last().innerText(),/7 天/);
  await titles.first().click();
  await p.locator('[data-act=editWish]').click();
  assert.match(await p.locator('.wishInfo [role=status]').innerText(),/解除/);
  await p.keyboard.press('Escape');
  const q=p.locator('.wishSearch input');
  await q.fill('看海');assert.equal(await titles.count(),1);
  const apply=p.locator('[data-act=applyWish]'),lock=p.locator('[data-act=lock]'),edit=p.locator('[data-act=editWish]');
  const text=p.locator('.wishInfo textarea');
  await titles.first().click();
  await lock.click();assert.equal(await apply.innerText(),'确认');assert.match(await lock.innerText(),/解除/);
  await lock.click();await edit.click();
  await text.fill('去海边');assert.equal(await apply.innerText(),'更新');
  await text.fill('看海');assert.equal(await apply.innerText(),'确认');
  await text.fill('去海边');
  for(const leave of [
   ()=>p.keyboard.press('Escape'),()=>p.locator('.modal-head [data-close]').click(),
   ()=>p.locator('.modal-foot [data-close]').click(),()=>p.mouse.click(2,2),
   ()=>p.evaluate(()=>document.querySelector('dialog[open]').close())
  ]){
   await leave();
   await p.locator('[data-act=discardWish]').waitFor();
   await p.locator('dialog[aria-label="放弃修改？"] .modal-foot [data-close]').click();
   assert.equal(await text.inputValue(),'去海边')
  }
  await lock.click();assert.equal(await apply.innerText(),'更新');assert.equal(await text.inputValue(),'去海边');
  await apply.click();assert.equal(await p.evaluate(()=>calls.some(x=>x.op==='editWish')),false);
  await lock.click();await p.evaluate(()=>window.failEdit=true);await apply.click();
  assert.equal(await apply.innerText(),'更新');assert.equal(await text.inputValue(),'去海边');
  await p.evaluate(()=>window.failEdit=false);await apply.click();
  assert.equal(await p.evaluate(()=>calls.at(-1).op),'editWish');
  assert.equal(await apply.innerText(),'确认');
  assert.equal(await p.locator('.wishInfo h3').innerText(),'去海边');
  await apply.click();
  await q.fill('去海边');await titles.first().click();await edit.click();await text.fill('discard this');
  await p.keyboard.press('Escape');await p.locator('[data-act=discardWish]').click();
  await titles.first().click();assert.equal(await p.locator('.wishInfo h3').innerText(),'去海边');
  await p.locator('[data-act=del]').click();
  await p.locator('[data-act=confirm]').click();
  assert.equal(await p.evaluate(()=>calls.at(-1).op),'requestDelete');
  await q.fill('');
  const swipe=async selector=>{
   const box=await p.locator(selector).first().boundingBox();
   const y=box.y+20;await p.mouse.move(210,y);await p.mouse.down();
   await p.mouse.move(70,y,{steps:10});await p.mouse.up()
  };
  await swipe('.wishList');
  assert.equal(await titles.count(),2);
  await p.locator('[data-page=home]').click();
  await swipe('#event-list');
  assert.equal(await p.locator('[data-filter].selected').innerText(),'纪念日');
  await p.locator('.eventSearch').click();
  await p.locator('dialog[open] input').fill('XYZ_NOT_FOUND');
  await p.locator('dialog[open] .primary').click();
  assert.equal(await p.locator('#event-list .event').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS wish draft, close, discard, send, narrow layout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

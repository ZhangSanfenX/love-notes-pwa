const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:390,height:940},deviceScaleFactor:2,hasTouch:true,isMobile:true});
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
     window.checkPersonal=()=>{
      bindPersonalSettings();state.customTags=['旅行'];localStorage.setItem('duoAccent','#416ea4');
      cloud.state.session.user={username:'CSX',id:'test2'};bindPersonalSettings();
      const second=[...state.customTags,localStorage.getItem('duoAccent')];
      state.customTags=['节日'];localStorage.setItem('duoAccent','#b95170');
      cloud.state.session.user={username:'ZYW',id:'test'};bindPersonalSettings();
      return [second,[...state.customTags,localStorage.getItem('duoAccent')]]
     };
     window.waiters=[];window.openTestPage=(key)=>{page=key;extra='';render()};
     cloud.request=async (url,method,action)=>{
      if(!url.startsWith('/api/duo?'))return {};
      const color=action?.patch?.accent;
      calls.push(color??'get');
      await new Promise(r=>waiters.push(r));
      return {rev:pair.rev+1,changes:color==null?[]:[{kind:'prefs',item:{accent:color}}]}
     };
     pair={rev:1,prefs:{accent:'#b95170'},visits:{110000:{ZYW:[],CSX:[]}},palette:{shared:paletteData()},places:[],avatars:{},moods:{},wishes:[]};
     cloud.state.session={user:{username:'ZYW',id:'test'}};watchedUser='test';
     cloud.sync=async()=>{calls.push('journal');cloud.status='已同步'};


    }};`});
   return route.fulfill({path:src}).catch(()=>route.abort());
  });
  await p.goto('http://localhost/');
  await p.waitForSelector('#page-scroll');
  await p.evaluate(()=>testing.simulate());
  await p.evaluate(()=>openTestPage('settings'));
  const clickColor=async i=>p.locator('[data-accent]').nth(i).click();
  const accent=()=>p.evaluate(()=>localStorage.duoAccent);
  const release=async()=>{await p.waitForFunction(()=>waiters.length);await p.evaluate(()=>waiters.shift()())};
  await clickColor(1);
  await p.waitForFunction(()=>waiters.length);
  await p.evaluate(()=>[2,3,4,5,6].forEach(i=>document.querySelectorAll('[data-accent]')[i].click()));
  const last=await accent();
  assert.equal(last,'#59667d');
  const latency=await p.evaluate(()=>{
   const t=performance.now();document.querySelector('[data-act=tripColors]').click();
   if(!document.querySelector('dialog[open] .paintGrid'))throw Error('blocked by network');
   return performance.now()-t
  });
  await p.keyboard.press('Escape');
  await release();await p.waitForFunction(()=>waiters.length);
  assert.equal(await accent(),last);
  assert.equal(await p.locator('[data-accent][aria-pressed=true]').getAttribute('data-accent'),last);
  await release();await release();
  await p.waitForTimeout(420);
  assert.equal(await accent(),last);
  assert.deepEqual(await p.evaluate(()=>calls.filter(c=>c!=='get')),['#bc5343',last]);
  await p.locator('[data-act=reset]').first().click();
  assert.equal(await accent(),'');
  await release();
  await p.evaluate(()=>openTestPage('home'));
  const touch=await p.context().newCDPSession(p);
  async function bottomSwipe(right=false){
    const y=await p.locator('#page-scroll').evaluate(el=>el.getBoundingClientRect().bottom-10);
    const send=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
    await send('touchStart',right?65:260);
    for(let i=1;i<=8;i++)await send('touchMove',right?65+i*24:260-i*24);
    await send('touchEnd');await p.waitForTimeout(280)
  }
  await bottomSwipe();assert.equal(await p.locator('[data-filter].selected').innerText(),'纪念日');
  await bottomSwipe();assert.equal(await p.locator('[data-filter].selected').innerText(),'生日');
  await p.evaluate(()=>openTestPage('notes'));
  for(const key of ['private','album','wishes']){
   await bottomSwipe();assert.equal(await p.locator('.duoTabs .selected').getAttribute('data-act'),key)
  }
  await bottomSwipe();assert.equal(await p.locator('.wishTabs .chosen').innerText(),'未完成');
  await bottomSwipe(true);await bottomSwipe(true);assert.equal(await p.locator('.duoTabs .selected').getAttribute('data-act'),'album');
  assert.deepEqual(await p.evaluate(()=>checkPersonal()),[[''],['旅行','#416ea4']]);
  assert.deepEqual(errors,[]);
  console.log('PASS blank area, cached palette in',latency,'ms, theme writes',await p.evaluate(()=>calls));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

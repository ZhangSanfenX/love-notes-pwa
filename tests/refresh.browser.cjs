const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:390,height:800},hasTouch:true,isMobile:true});
  const errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(String(e)));
  await p.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='localhost')return route.abort();
   const file=u.pathname.slice(1)||'index.html';
   const src=path.join(__dirname,'..',file);
   if(file==='app.js')return route.fulfill({contentType:'text/javascript',body:require('fs').readFileSync(src,'utf8')+`
    window.testing={editTripColors,showMap,editEvent,editStyle,openTarget,route(target){openTarget(target);return [page,mapMode,extra]},simulate(){
     window.calls=[];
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
  await p.evaluate(()=>testing.editEvent());
  await p.fill('dialog [name=title]','一起旅行');
  assert.equal(await p.textContent('.eventPreview .card-caption'),'一起旅行');
  await p.click('.eventDesign>summary');
  assert.ok(await p.evaluate(()=>{
    const body=document.querySelector('.event-editor .modal-body'),hero=body.querySelector('.eventPreview');
    body.scrollTop=body.scrollHeight;
    return body.scrollTop>0&&Math.abs(hero.getBoundingClientRect().top-body.getBoundingClientRect().top)<2;
  }));
  await p.click('[data-act=scene1]');
  await p.click('[data-swatch="2"]');
  assert.ok(await p.locator('dialog .card-photo[src*=sample1]').count());
  await p.fill('#card-blur','19');await p.fill('#shade','65');
  assert.equal(await p.locator('dialog .shade').first().evaluate(el=>el.style.opacity),'0.65');
  await p.click('[data-act=remove-photo]');
  assert.equal(await p.locator('#shade').count(),0);
  await p.evaluate(()=>{document.querySelector('dialog[open]').close();testing.simulate()});
  const client=await p.context().newCDPSession(p);
  async function pull(n){
   for(const y of [0,15,n,null])await client.send('Input.dispatchTouchEvent',{type:y===0?'touchStart':y?'touchMove':'touchEnd',touchPoints:y===null?[]:[{x:125,y:190+y}]});
   await p.waitForTimeout(100);
  }
  await pull(40);assert.deepEqual(await p.evaluate(()=>calls),[]);
  await pull(115);assert.deepEqual(await p.evaluate(()=>calls),['journal','pair']);
  assert.deepEqual(await p.evaluate(()=>['visits','places','wishes','shared','moods'].map(testing.route)),
   [['map',1,''],['map',0,''],['notes',0,'wishes'],['notes',0,''],['together',0,'']]);
  await p.evaluate(()=>testing.editStyle({id:'a',date:'2025-01-01',title:'test',type:'纪念日',cardStyle:{scene:0,blur:7,shade:33}}));
  assert.equal(await p.locator('dialog[open] #card-blur').inputValue(),'7');
  assert.equal(await p.locator('dialog[open] #shade').inputValue(),'33');
  assert.equal(await p.locator('dialog[open] .sceneGrid').count(),1);
  await p.evaluate(()=>{document.querySelector('dialog[open]').close();testing.editTripColors()});
  await p.click('[data-act=shade1]');await p.fill('#hex','#abcdef');
  assert.equal(await p.locator('.channel input[type=number]').first().inputValue(),'171');
  await p.fill('#hex','#ff0000');
  assert.equal(await p.locator('[aria-label=H]').inputValue(),'0');
  const dial=await p.locator('.hueDial').boundingBox();
  await p.mouse.move(dial.x+dial.width/2,dial.y+6);await p.mouse.down();
  await p.mouse.move(dial.x+dial.width/2,dial.y+dial.height-6,{steps:6});await p.mouse.up();
  assert.equal(await p.locator('#hex').inputValue(),'#00FFFF');
  assert.equal(await p.locator('.colorLab').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await p.fill('[aria-label=H]','120');
  assert.equal(await p.locator('#hex').inputValue(),'#00FF00');
  await p.fill('[aria-label=B]','255');
  assert.equal(await p.locator('[aria-label=H]').inputValue(),'180');
  await p.evaluate(()=>document.querySelectorAll('dialog[open]')[1].close());
  await p.click('[data-act=shade4]');
  assert.equal(await p.locator('#toneName').inputValue(),'冰川蓝');
  await p.fill('#toneName','云水蓝');
  await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(x=>x.close());testing.route('visits');return testing.showMap()});
  assert.ok(await p.locator('.geoName .province').count()>0);
  assert.ok(await p.locator('.geoName .nation').count()>0);
  const pinch=async(x,y)=>{
   for(const delta of [20,32,48,75,98,0])await client.send('Input.dispatchTouchEvent',{type:delta===20?'touchStart':delta?'touchMove':'touchEnd',touchPoints:delta?[{x:x-delta,y,id:1},{x:x+delta,y,id:2}]:[]});
   await p.waitForTimeout(400)
  };
  await pinch(180,141);
  assert.equal(await p.evaluate(()=>visualViewport.scale),1);
  const zoom=await p.locator('#atlas').boundingBox();
  await pinch(214,zoom.y+172);
  assert.equal(await p.evaluate(()=>visualViewport.scale),1);
  await pinch(195,zoom.y+188);
  await p.waitForSelector('.geoName .cityName');
  await p.locator('.tripViewport').scrollIntoViewIfNeeded();
  const box=await p.locator('.tripViewport').boundingBox();
  for(const x of [282,242,183,110,60,0])await client.send('Input.dispatchTouchEvent',{type:x===282?'touchStart':x?'touchMove':'touchEnd',touchPoints:x?[{x,y:box.y+30}]:[]});
  assert.equal(await p.locator('[data-act=ours]').getAttribute('aria-pressed'),'true');
  await p.waitForSelector('#cityPanel .cityPane:not([inert]) .duoLink');
  await p.click('#cityPanel .cityPane:not([inert]) .duoLink');await p.waitForSelector('[data-act=vote1]');
  const action=p.locator('dialog[open] .modal-foot .primary');
  assert.equal(await action.innerText(),'确认');
  await p.click('[data-act=vote0]');
  assert.equal(await action.innerText(),'更新');
  assert.equal(await p.locator('.loveVisit i').count(),7);
  await p.click('[data-act=vote1]');
  assert.equal(await p.locator('.loveVisit i').count(),0);
  await p.click('[data-act=vote0]');
  await p.click('[data-act=vote0]');
  assert.equal(await p.locator('.loveVisit i').count(),7);
  assert.equal(await p.locator('[data-act=vote0]').getAttribute('aria-pressed'),'true');
  await p.evaluate(()=>{document.querySelector('dialog[open]').close();document.querySelector('#atlas').remove();testing.route('places');return testing.showMap()});
  await p.waitForSelector('.pinPopup');
  await p.locator('#atlas').click({position:{x:65,y:230}});
  await p.waitForSelector('.pinPopup [data-act=pin]');
  assert.equal(await p.locator('dialog[open]').count(),0);
  await p.click('[data-act=lookup]');
  await p.setViewportSize({width:360,height:350});
  await p.fill('#searchCity','西安');
  const option=p.locator('#cityOptions button',{hasText:'西安市'});
  await option.waitFor();
  const area=await option.boundingBox();
  assert.ok(area.y>=0&&area.y+area.height<=350);
  await option.tap();
  await option.waitFor({state:'hidden'});
  assert.equal(await p.inputValue('#searchCity'),'西安市');
  assert.ok(await p.isHidden('#cityOptions'));
  assert.deepEqual(errors,[]);
  console.log('PASS preset controls, theme independence, short pull, full sync');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

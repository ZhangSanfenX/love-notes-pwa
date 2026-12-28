const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:360,height:755},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const errors=[];
  p.setDefaultTimeout(4400);
  p.on('pageerror',e=>errors.push(e.stack));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='localhost')return route.abort();
   const src=path.join(__dirname,'..',u.pathname.slice(1)||'index.html');
   if(u.pathname==='/app.js')return route.fulfill({contentType:'text/javascript',body:require('fs').readFileSync(src,'utf8')+`
    window.testing={journal(){
      cloud.session.user.displayName='ZYW';cloud.sync=async()=>{};
      const id='demo',now=new Date().toISOString();
      cloud.state.items={[id]:{id,scope:'shared',owner:'CSX',author:'CSX',updatedAt:now,responses:[],note:{id,text:'带照片的手记',date:now,mood:0,tiger:false,photos:['./assets/sample0.jpg']}}};
      openTarget('shared');render()
    },get statePair(){return pair},jobs,coordinateLabel,footIndex,newPlace,refreshPlaces(avatars=false){
     pair.places=structuredClone(pair.places);
     atlas.updatePlaces(localPlaces(),avatars)
    },async start(who){
     window.gpsCalls=0;
     Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>{if(window.permissionMode==='unknown')throw Error();return {state:window.permissionMode}}}});
     Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,bad,opts){window.gpsCalls++;window.maxAge=opts.maximumAge;if(window.holdGPS){window.resolveFix=(latitude=31,longitude=110)=>ok({coords:{latitude,longitude}});return}if(window.denied)return bad();ok({coords:{latitude:34.3813,longitude:108.97186}})}}});
     cloud.state.session={user:{username:who,id:who}};watchedUser=who;bindPersonalSettings();
     pair={rev:1,visits:{},places:[],wishes:[],moods:{},avatars:{},prefs:{},palette:{shared:paletteData()}};
     pullPair=async()=>{};window.queries=0;cloud.request=async(path,method,args)=>{
      if(path==='/api/search-place'){
       if(args.nearby){
        window.lastNear=args.near;
        if(window.delayNearby)return new Promise(resolve=>window.finishNearby=()=>resolve({rows:[{name:'旧位置',coords:args.near}]}));
        return {rows:['星光咖啡馆','图书馆','图书馆','湖畔公园','约一杆台球俱乐部','家佳乐便利店'].map(name=>({name,coords:args.near}))}}
       window.queries++;
       if(args.query==='北京大学'){
        if(args.nationwide)return new Promise(resolve=>window.finishWide=()=>resolve({source:'amap',nationwide:true,rows:[{name:'北京大学',coords:[39.99,116.31]}]}));
        return {source:'amap',supplement:true,rows:[{name:'附近的学校',coords:[34.38,108.97]}]}
       }
      }
      return {mode:'ready',source:'amap',rows:[{name:'陕西科技大学西安校区，未央区',coords:[34.38,108.97]}]}};
     openTarget('places');render();
    }};
   `});
   return route.fulfill({path:src}).catch(()=>route.abort())
  });
  const start=async(who='ZYW',mode='prompt')=>{
   await p.goto('http://localhost/');await p.waitForSelector('#page-scroll');
   await p.evaluate(([u,mode])=>{window.permissionMode=mode;return testing.start(u)},[who,mode]);await p.waitForSelector('[data-act=lookup]');
   await p.evaluate(()=>testing.footIndex())
  };
  const shot=n=>p.screenshot({path:path.join(__dirname,'../../.tools/'+n+'217.png')});
  const act=name=>p.locator('[data-act="'+name+'"]').last().click();
  const fab=()=>p.click('#journal-compose');
  const name=p.locator('.footEditor [name=name]');
  await start();
  const checkPin=async label=>{
   await p.waitForSelector('.pinPopup b:has-text("'+label+'")');
   assert.equal(await p.evaluate(()=>window.gpsCalls),0)
  };
  await checkPin('陕西科技大学西安校区');
  await act('gps');await p.waitForFunction(()=>window.gpsCalls===1);
  for(const mode of ['prompt','denied','unknown']){
   await start('ZYW',mode);await checkPin('上次定位');
   await act('gps');await p.waitForFunction(()=>window.gpsCalls===1);
   assert.equal(await p.evaluate(()=>window.maxAge),0)
  }
  await start('CSX');await checkPin('陕西科技大学西安校区');
  await start('ZYW','granted');await p.waitForFunction(()=>window.gpsCalls===1);
  assert.equal(await p.evaluate(()=>testing.coordinateLabel([-0.5,-179.999999999])),'W 180°00′00.0″ · S 0°30′00.0″');
  await fab();await act('useCurrent');await p.waitForSelector('.nearNames button');
  assert.equal(await p.evaluate(()=>window.gpsCalls),2);
  assert.equal(await p.evaluate(()=>window.maxAge),0);
  assert.equal(await name.inputValue(),'');assert.equal(await p.locator('.nearNames button').count(),5);
  const strip=p.locator('.nearNames'),rect=await strip.boundingBox();
  const x=rect.x+rect.width-15,y=rect.y+18;
  await shot('nearby');
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(rect.x+6,y,{steps:9});await p.mouse.up();
  assert.equal(await name.inputValue(),'');
  assert.ok(await strip.evaluate(el=>el.scrollLeft>0));
  await strip.evaluate(el=>el.scrollLeft=0);
  const touch=await p.context().newCDPSession(p);
  for(let i=0;i<=12;i++)await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:x-i*19,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForFunction(()=>{const s=document.querySelector('.nearNames');return s.scrollWidth-s.scrollLeft-s.clientWidth<=1&&s.firstChild.offsetTop===s.lastChild.offsetTop});
  await shot('nearbyEnd');await p.locator('.nearNames button').last().tap();assert.equal(await name.inputValue(),'家佳乐便利店');
  await p.locator('.nearNames button').first().click();assert.equal(await name.inputValue(),'星光咖啡馆');
  await p.locator('.nearNames button').nth(1).click();assert.equal(await name.inputValue(),'图书馆');
  await name.fill('第一个地点');assert.ok(await p.locator('.nearNames').isHidden());
  assert.equal(await p.textContent('.pinCoord'),'E 108°58′18.7″\nN 34°22′52.7″');
  await shot('edit');
  await p.setInputFiles('.footEditor input[type=file]',path.join(__dirname,'../assets/sample0.jpg'));
  await p.waitForSelector('.orderPhotos img');
  assert.equal(await p.locator('.orderPhotos img').evaluate(img=>getComputedStyle(img).pointerEvents),'none');
  await act('stashFoot');await p.waitForSelector('.footEditor',{state:'detached'});
  await start('CSX');await fab();await p.waitForSelector('[data-act=useCurrent]');
  await start();await fab();await act('draft0');assert.equal(await name.inputValue(),'第一个地点');
  assert.ok(await strip.isHidden());await name.fill('');await p.waitForSelector('.nearNames button');await name.fill('第一个地点');
  assert.equal(await p.locator('.orderPhotos img').count(),1);
  await act('stashFoot');await fab();await act('create');await act('searchInstead');
  await p.fill('#searchCity','西安');await p.fill('.placeSearch [type=search]','陕西科技大学');await p.click('.placeSearch .primary');
  await p.click('#found .result');await p.waitForSelector('.footEditor');assert.equal(await name.inputValue(),'陕西科技大学西安校区');
  await p.waitForSelector('.nearNames button');
  assert.deepEqual(await p.evaluate(()=>window.lastNear),[34.38,108.97]);
  await act('moveFoot');await shot('adjust');await act('findPin');
  assert.equal(await p.locator('[data-act=searchMap]').count(),0);
  await p.fill('#searchCity','西安');await p.fill('.placeSearch [type=search]','陕西科技大学');await p.click('.placeSearch .primary');
  await p.click('#found .result');await act('usePin');assert.equal(await name.inputValue(),'陕西科技大学西安校区');assert.equal(await p.evaluate(()=>window.queries),1);
  await act('moveFoot');await p.locator('.footPicker').click({position:{x:80,y:125}});await act('usePin');
  assert.equal(await name.inputValue(),'');
  assert.match(await p.textContent('.pinCoord'),/^E [^·]+\nN [^·]+$/);
  await p.waitForSelector('.nearNames button');
  assert.notDeepEqual(await p.evaluate(()=>window.lastNear),[34.38,108.97]);
  await name.fill('第二个地点');
  await act('moveFoot');await p.locator('.footPicker').click({position:{x:195,y:180}});await act('usePin');
  assert.equal(await name.inputValue(),'第二个地点');assert.ok(await strip.isHidden());
  await act('stashFoot');await fab();await act('create');
  await p.evaluate(()=>window.holdGPS=true);
  await act('useCurrent');await p.waitForSelector('.locPulse');await name.fill('正在写');
  await p.evaluate(()=>window.resolveFix(34.3813,108.97186));
  await p.waitForSelector('.pinCoord');
  assert.equal(await name.inputValue(),'正在写');assert.ok(await p.locator('.nearNames').isHidden());
  await name.fill('');await p.waitForSelector('.nearNames button');
  await p.click('.footEditor .modal-foot [data-close]');await fab();await act('create');await act('useCurrent');
  await p.waitForSelector('.locPulse');await name.fill('正在写');
  await shot('gettingGPS');await act('findPlace');
  await p.fill('#searchCity','西安');await p.fill('.placeSearch [type=search]','陕西科技大学');await p.click('.placeSearch .primary');
  await p.click('#found .result');await p.evaluate(()=>{window.resolveFix();window.holdGPS=false});
  assert.equal(await name.inputValue(),'正在写');assert.match(await p.textContent('.pinCoord'),/^E 108/);
  await p.click('.footEditor .modal-foot [data-close]');await fab();await act('create');
  await p.evaluate(()=>window.denied=true);await act('useCurrent');await p.waitForSelector('.locStatus:has-text("未能")');
  await shot('noGPS');await name.fill('待定位');
  await p.click('.footEditor .modal-foot .primary');await act('choose');
  await act('stashFoot');await fab();await act('draft0');assert.equal(await name.inputValue(),'待定位');
  await p.evaluate(()=>window.holdGPS=true);await act('retryGPS');await p.waitForSelector('.locPulse');
  await name.fill('');await act('pickPlace');await act('usePin');
  await p.waitForSelector('.nearNames button');
  const selected=await p.textContent('.pinCoord');
  await p.evaluate(()=>{window.resolveFix();window.holdGPS=false});
  assert.equal(await p.textContent('.pinCoord'),selected);
  await act('stashFoot');await fab();
  await p.waitForSelector('.draftCount:has-text("3 / 3")');await p.waitForSelector('.draftOpen img',{timeout:4000});assert.match(await p.textContent('.footShelf'),/足迹草稿 3/);await shot('shelf');
  assert.doesNotMatch(await p.textContent('.footShelf'),/[°′″]|· 0 张照片/);
  assert.match(await p.textContent('.footShelf'),/1 张照片/);
  await p.evaluate(()=>window.denied=false);
  await act('create');await act('searchInstead');
  await p.fill('.placeSearch [type=search]','北京大学');await p.click('.placeSearch .primary');
  await p.click('#found .result');await p.waitForSelector('.footEditor');
  assert.equal(await p.locator('[data-act=publishNow]').count(),0);
  assert.equal(await name.inputValue(),'附近的学校');
  await p.evaluate(()=>window.finishWide());
  assert.equal(await name.inputValue(),'附近的学校');
  await name.fill('第四条未保存');await act('stashFoot');
  await p.waitForSelector('[data-act=publishNow]');await shot('full');
  await p.click('dialog[aria-label=暂存已满] .modal-foot [data-close]');
  assert.equal(await name.inputValue(),'第四条未保存');
  await act('stashFoot');await act('manageDrafts');await act('remove0');await act('confirm');
  await p.waitForSelector('.draftCount:has-text("2 / 3")');assert.equal(await p.locator('.draftOpen').count(),2);
  await act('storeHere');await fab();await p.waitForSelector('.draftOpen:has-text("第四条未保存")');
  await p.click('dialog[open] .modal-foot [data-close]');
  if(await p.locator('.leaflet-popup-close-button').count())await p.locator('.leaflet-popup-close-button').first().click();
  await p.locator('#atlas').click({position:{x:140,y:185}});await act('pin');
  await p.waitForSelector('.nearNames button');
  await name.fill('满额直接发布');await p.locator('.rateStar').first().click();
  await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true}));
  await act('stashFoot');await act('publishNow');await p.waitForSelector('.footEditor',{state:'detached'});await fab();
  await p.waitForSelector('.draftCount:has-text("3 / 3")');
  await act('clear');await act('confirm');await p.locator('.footShelf').waitFor({state:'detached'});await fab();await p.waitForSelector('[data-act=useCurrent]');
  await p.evaluate(()=>{window.denied=false;Object.defineProperty(navigator,'onLine',{get:()=>false})});
  await act('useCurrent');await name.fill('离线手记');await p.locator('.rateStar').first().click();await act('stashFoot');
  await fab();await act('draft0');await p.click('.footEditor .modal-foot .primary');
  await p.waitForSelector('.footEditor',{state:'detached'});await fab();
  await p.waitForSelector('[data-act=useCurrent]');
  assert.equal(await p.evaluate(()=>testing.jobs.pending().length),2);
  await p.click('dialog[open] .modal-head [data-close]');
  await p.evaluate(async()=>{
   Object.defineProperty(navigator,'onLine',{get:()=>true,configurable:true});
   window.delayNearby=true;
   await testing.newPlace([31,110])
  });
  await p.waitForFunction(()=>!!window.finishNearby);
  await p.evaluate(()=>window.delayNearby=false);
  await act('moveFoot');await p.locator('.footPicker').click({position:{x:55,y:105}});await act('usePin');
  await p.waitForSelector('.nearNames button');await p.evaluate(()=>window.finishNearby());
  assert.doesNotMatch(await strip.textContent(),/旧位置/);
  await p.click('.footEditor .modal-foot [data-close]');
  await p.evaluate(()=>testing.newPlace([31,111],'已有名称',{id:'saved',name:'已有名称',score:4,photos:[]}));
  assert.equal(await name.inputValue(),'已有名称');assert.ok(await strip.isHidden());
  await name.fill('');await p.waitForSelector('.nearNames button');
  assert.deepEqual(await p.evaluate(()=>window.lastNear),[31,111]);
  if(process.env.HEIC_TEST_FILE){
   await p.setInputFiles('.footEditor input[type=file]',process.env.HEIC_TEST_FILE);
   await p.waitForFunction(()=>document.querySelector('.footEditor .footThumb img')?.naturalWidth>0);
   await p.locator('.footEditor .footThumb').first().click();
   await p.waitForFunction(()=>document.querySelector('.film img')?.naturalWidth>0);
   assert.match(await p.getAttribute('[data-gallery-save]','href'),/^data:image\/heic;/)
  }
  await p.evaluate(()=>{document.querySelector('.footEditor').close()});
  await start();
  await p.waitForSelector('#footRows',{state:'attached'});
  await p.evaluate(()=>{
   Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true});
   testing.statePair.places=[{id:'demo',coords:[34.38,108.97],name:'地点',owner:'CSX',photos:['./assets/sample0.jpg'],comments:[],likes:['CSX'],score:5}];
   testing.refreshPlaces()
  });
  const like=p.locator('#footRows .likeFoot');
  await like.evaluate(el=>el.scrollIntoView({block:'center'}));
  await p.evaluate(async()=>{window.originalImage=document.querySelector('#footRows img[alt^="足迹照片"]');await originalImage.decode()});
  for(const value of ['true','false']){
   await like.click();await p.waitForFunction(v=>document.querySelector('#footRows .likeFoot').getAttribute('aria-pressed')===v,value);
   assert.ok(await p.evaluate(()=>originalImage.isConnected),'like must preserve the photo node');
   assert.equal(await like.locator('.loveBurst i').count(),value==='true'?7:0);
   if(value==='true'){
    await p.evaluate(()=>{window.burst=document.querySelector('.loveBurst');testing.refreshPlaces()});
    assert.ok(await p.evaluate(()=>burst.isConnected));
    await like.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await p.waitForTimeout(420);await shot('likeBeat');
    const box=await like.boundingBox();
    await p.screenshot({path:path.join(__dirname,'../../.tools/heartbeat.png'),clip:{x:box.x-12,y:box.y-78,width:182,height:124}})
   }
   const count=await like.textContent();
   assert.match(count,value==='true'?/^♥ (322|314|520|701|71|999|279)$/:/^♡ 1$/);
   await p.evaluate(()=>testing.refreshPlaces(true));
   assert.equal(await like.textContent(),count);
   assert.equal(await like.locator('.loveBurst').count(),0);
   assert.ok(await p.evaluate(()=>originalImage.isConnected),'sync must preserve the photo node')
  }
  await act('commentFootdemo');
  const detailLike=p.locator('dialog[open] .likeFoot');
  await detailLike.click();await p.waitForSelector('dialog[open] .likeFoot[aria-pressed=true]');
  assert.equal(await like.getAttribute('aria-pressed'),'true');
  assert.equal(await detailLike.locator('.loveBurst i').count(),7);
  assert.equal(await like.locator('.loveBurst').count(),0);
  await p.click('dialog[open] .modal-head [data-close]');
  await p.evaluate(()=>{testing.statePair.places[0].comments=[{owner:'CSX',text:'喜欢'}];testing.refreshPlaces()});
  assert.ok(await p.evaluate(()=>originalImage.isConnected));
  assert.match(await p.textContent('#footRows .footComment'),/喜欢/);
  await like.click();await p.waitForSelector('#footRows .likeFoot[aria-pressed=false]');
  await p.evaluate(()=>{testing.statePair.places[0].likes=[];testing.refreshPlaces()});
  await like.click();await p.waitForSelector('#footRows .likeFoot[aria-pressed=true]');
  assert.equal(await like.locator('.loveBurst').count(),0);
  await p.evaluate(()=>{testing.statePair.places[0].photos=['./assets/sample1.jpg'];testing.refreshPlaces()});
  assert.ok(await p.evaluate(()=>!originalImage.isConnected),'changed photos must update');
  await p.evaluate(()=>{
   testing.statePair.places=[{id:'mine',coords:[34,108],name:'湖边',owner:'ZYW',photos:[],comments:[],likes:['CSX'],score:5}];testing.refreshPlaces(true)
  });
  const positions=()=>like.evaluate(el=>[...el.parentElement.querySelectorAll('.plain')].map(b=>b.getBoundingClientRect().x));
  const beforeLike=await positions();assert.equal(beforeLike.length,2);
  await like.click();await p.waitForSelector('#footRows .likeFoot[aria-pressed=true]');
  assert.deepEqual(await positions(),beforeLike);
  await p.evaluate(()=>testing.journal());
  await p.waitForSelector('[data-cloud-photo]');
  await p.evaluate(async()=>{window.pic=document.querySelector('[data-cloud-photo]');await pic.decode()});
  await p.click('[data-response]');
  await p.fill('dialog[open] textarea','测试回应');
  await p.click('dialog[open] .modal-foot .primary');
  await p.waitForSelector('#cloud-list :text("测试回应")');
  await p.waitForTimeout(450);
  assert.ok(await p.evaluate(()=>pic.isConnected&&pic===document.querySelector('[data-cloud-photo]')),'reply must keep the photo');
  await p.click('[data-fold]');
  await p.waitForSelector('.compact-note');
  await p.click('[data-fold]');
  await p.waitForSelector('[data-cloud-photo]');
  await act('album');
  await p.waitForSelector('.albumContents img');
  await act('shared');
  await p.waitForSelector('[data-cloud-photo]');
  await p.evaluate(async()=>{
   const {openPhotoGallery}=await import('./photo-gallery.js');
   openPhotoGallery((title,body,foot)=>{const d=document.createElement('dialog');d.innerHTML=body+foot;document.body.append(d);d.showModal();return d},['./assets/sample0.jpg','./assets/sample1.jpg'])
  });
  await p.waitForFunction(()=>document.querySelectorAll('.film img').length===2);
  await p.mouse.move(260,350);await p.mouse.down();await p.mouse.move(75,350,{steps:8});await p.mouse.up();
  await p.waitForFunction(()=>document.querySelector('[data-gallery-save]')?.href.endsWith('sample1.jpg'));
  await p.waitForTimeout(300);await p.keyboard.press('ArrowLeft');
  await p.waitForFunction(()=>document.querySelector('[data-gallery-save]')?.href.endsWith('sample0.jpg'));
  assert.deepEqual(errors,[]);console.log('PASS drafts, restart, photo, accounts, GPS, manual fallback, search name, DMS, capacity, removal')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

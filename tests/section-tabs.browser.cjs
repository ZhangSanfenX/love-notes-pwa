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
     duoRequest=async a=>{calls.push(a);return {kinds:new Set()}};
     window.seed=()=>{
      const make=(id,day,done=[],locks=[])=>({id,owner:'CSX',name:id,createdAt:Date.UTC(2026,1,day),done,locks,completedAt:done.length===2?'2026-02-08T00:00:00Z':null});
      pair.wishes=[make('完成',1,['ZYW','CSX']),make('看海',6),make('一起去看星星',2,['CSX'],['CSX'])];
      render()
     };
     window.pastSample=()=>{const w=pair.wishes.at(-1);w.createdAt=946684800000;w.editedAt=946774800000;w.completedAt='2000-01-15T20:30:00Z';render()};
     window.sample=()=>{
       const make=(name,owner,day,done=[],edit=false)=>({id:name,owner,name,done,locks:[],createdAt:new Date(new Date().getFullYear(),10,day,19,20).getTime(),editedAt:edit?new Date(new Date().getFullYear(),10,day+1,10,35).getTime():null,completedAt:done.length===2?new Date(new Date().getFullYear(),10,day+12,20,30).toISOString():null});
       pair.wishes=[make('一起看一场海边的日出','ZYW',1),make('在初雪那天，拍一张合照','CSX',4,[],true),make('给彼此写一封手写信','CSX',8,['CSX']),make('牵手去看一场演唱会','ZYW',10,['ZYW','CSX'],true)];
       pair.moods[today()]={ZYW:{mood:0,tiger:true,text:'开心'},CSX:{mood:4,tiger:false,text:'今天也在认真地想你'}};
       cloud.status='已同步';render()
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
  await p.evaluate(()=>sample());
  const shot=async(name,el=p)=>el.screenshot({path:path.join(__dirname,'../../.tools/'+name+'.png'),animations:'disabled'});
  async function checkTabs(name,height){
   for(const theme of ['dark','light']){
    await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    await p.waitForTimeout(300);
    const result=await p.locator('.segments').evaluateAll(bars=>bars.map(bar=>{
     const plate=bar.querySelector('.tabPlate'),on=bar.querySelector('[aria-pressed=true]'),off=bar.querySelector('[aria-pressed=false]');
     const rect=on.getBoundingClientRect(),bgRect=plate.getBoundingClientRect();
     if(Math.abs(rect.left-bgRect.left)>1||Math.abs(rect.width-bgRect.width)>1||on.offsetWidth-off.offsetWidth>1)throw Error('Misaligned tabs: '+bar.className);
     const ctx=document.createElement('canvas').getContext('2d');
     function lum(c){
      ctx.fillStyle=c;ctx.fillRect(0,0,1,1);
      const rgb=[...ctx.getImageData(0,0,1,1).data].slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
      return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722
     }
     const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
     const bg=lum(getComputedStyle(bar).backgroundColor),sel=lum(getComputedStyle(plate).backgroundColor);
     return {active:contrast(lum(getComputedStyle(on).color),sel),inactive:contrast(lum(getComputedStyle(off).color),bg),track:getComputedStyle(bar).backgroundColor,plate:getComputedStyle(plate).backgroundColor}
    }));
    for(const row of result)assert.ok(row.active>=4.5&&row.inactive>=4.5&&row.track!==row.plate,JSON.stringify(row));
    console.log(name,theme,result.map(r=>[r.active.toFixed(1),r.inactive.toFixed(1)]));
    await p.screenshot({path:path.join(__dirname,'../../.tools/'+name+'-'+theme+'.png'),clip:{x:0,y:0,width:390,height}})
   }
  }
  await checkTabs('notes',338);
  await shot('wishes-view');await shot('tabs-view',p.locator('.duoTabs'));
  const cards=p.locator('.task');
  for(let i=0;i<4;i++)await shot('wish-state-'+i,cards.nth(i));
  assert.doesNotMatch(await cards.first().innerText(),/最后修改/);
  assert.doesNotMatch(await p.locator('.wishList').innerText(),/最后修改|[0-9]:[0-9]/);
  assert.match(await cards.nth(1).innerText(),/创建：\d{4}-11-04/);
  assert.match(await cards.last().innerText(),/完成：\d{4}-11-22/);
  for(const width of [320,360,390,430,680]){
   await p.setViewportSize({width,height:940});
   const lines=await p.locator('.wishDates').evaluateAll(rows=>rows.map(row=>Math.round(row.offsetHeight/parseFloat(getComputedStyle(row).lineHeight))));
   assert.ok(lines.every(n=>n<=(width>=390?1:2)),JSON.stringify({width,lines}));
   if(width===320)await shot('wish-narrow',cards.last())
  }
  await p.setViewportSize({width:390,height:940});
  await p.evaluate(()=>pastSample());
  await p.setViewportSize({width:320,height:940});
  assert.ok(await cards.last().locator('.wishDates').evaluate(row=>row.offsetHeight<=2*parseFloat(getComputedStyle(row).lineHeight)+3&&row.scrollWidth<=row.clientWidth));
  await p.evaluate(()=>sample());
  await p.setViewportSize({width:390,height:940});
  const more=cards.last().locator('[data-act=more]');
  assert.ok(await more.evaluate(b=>b.offsetWidth>=39&&b.offsetHeight>=42&&getComputedStyle(b,'::before').width==='3px'));
  await more.click();
  const history=await p.locator('.wishHistory').innerText();
  assert.match(history,/最后修改：[\s\S]*11-11 10:35/);
  assert.match(history,/11-22 20:30/);
  await shot('wish-detail',p.locator('dialog[open]'));
  await p.keyboard.press('Escape');
  const touch=await p.context().newCDPSession(p);
  async function swipe(selector,right=false){
   const el=p.locator(selector).first();await el.scrollIntoViewIfNeeded();
   const rect=await el.boundingBox(),y=rect.y+Math.min(26,rect.height/2);
   const send=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
   await send('touchStart',right?90:300);
   for(let i=1;i<=8;i++)await send('touchMove',right?90+i*26:300-i*26);
   await send('touchEnd');await p.waitForTimeout(330)
  }
  const active=async name=>assert.equal(await p.locator('.duoTabs .selected').innerText(),name);
  await swipe('.task');assert.equal(await p.locator('.wishTabs .chosen').innerText(),'未完成');
  await swipe('.task',true);await active('心愿单');
  await swipe('.task',true);await active('相册');
  await swipe('.albumMonth,.help',true);await active('日记本');
  await swipe('.duoTabs',true);await active('共享本');
  await swipe('.journal-sticky');await active('日记本');
  await swipe('.duoTabs');await active('相册');
  await swipe('.duoTabs');await active('心愿单');
  async function motion(bar,content,keys){
   const result=await p.evaluate(({bar,content,keys})=>{
    const find=q=>document.querySelector(q),rect=q=>find(q).getBoundingClientRect();
    const y=rect(bar).top;
    return keys.map(key=>{
     const start=rect(bar+' .tabPlate').left;
     find(bar+' '+key).click();
     const plate=find(bar+' .tabPlate'),panel=find(content);
     const animations=[plate.getAnimations()[0],panel.sectionAnimation];
     if(!animations.every(Boolean))throw Error('Missing animation '+key);
     const timing=animations.map(a=>a.effect.getTiming());
     if(timing[0].duration!==timing[1].duration||timing[0].easing!==timing[1].easing)throw Error('Mismatched timing');
     const pos=t=>{
      animations.forEach(a=>{a.pause();a.currentTime=t});
      return rect(bar+' .tabPlate').left
     };
     const first=pos(0),mid=pos(90),end=pos(240);
     const target=rect(bar+' [aria-pressed=true]');
     if(Math.abs(first-start)>1||Math.abs(end-target.left)>1||Math.abs(rect(bar).top-y)>1||mid<Math.min(first,end)-1||mid>Math.max(first,end)+1)throw Error('Offset '+JSON.stringify({first,start,mid,end,target}));
     pos(60);
     return key
    })
   },{bar,content,keys});
   assert.equal(result.length,keys.length);
   await p.evaluate(()=>document.getAnimations().forEach(a=>{if(a.playState==='paused')a.finish()}))
  }
  await motion('.duoTabs','.notePane',['[data-act=album]','[data-act=shared]','[data-act=wishes]']);
  await motion('.wishTabs','.wishList',['[data-act=wf2]','[data-act=wf1]','[data-act=wf0]']);
  await p.locator('[data-page=home]').click();
  await motion('.eventTabs','#event-list',['[data-filter="大事记"]','[data-filter="生日"]','[data-filter="全部"]']);
  await shot('anniversary-tabs',p.locator('.eventTools'));await shot('filters-view',p.locator('.eventTabs'));
  await swipe('.eventTabs');assert.equal(await p.locator('[data-filter].selected').innerText(),'纪念日');
  await p.locator('[data-filter="大事记"]').click();
  await checkTabs('events',174);
  await p.locator('[data-page=together]').click();
  await p.locator('[data-person=CSX]').click();
  await shot('mood-view',p.locator('dialog[open]'));
  await p.locator('dialog [data-act=edit]').click();
  await p.locator('dialog[open] [name=text]').fill('01234567890123456');
  assert.equal((await p.locator('dialog[open] [name=text]').inputValue()).length,14);
  assert.deepEqual(errors,[]);
  console.log('PASS touch navigation, dates and mood');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

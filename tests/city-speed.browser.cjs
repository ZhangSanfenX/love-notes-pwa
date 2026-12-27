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
    window.startTest=async()=>{
      cloud.state.session={user:{username:'ZYW',id:'test'}};watchedUser='test';
      pair={rev:1,visits:{110000:{ZYW:[],CSX:[]}},places:[],wishes:[],moods:{},avatars:{},prefs:{},palette:{shared:paletteData()}};
      pullPair=async()=>{};
      window.ops=[];
      window.pending=()=>jobs.pending().length;
      window.resume=()=>jobs.flush();
      cloud.request=async(url,method,a)=>{
        if(!a)return {rev:pair.rev,changes:[]};
        ops.push(a);
        await new Promise(ok=>setTimeout(ok,350));
        if(window.fail)throw Error('模拟超时');
        const item=structuredClone(pair.visits[a.code]||{});
        if(a.op==='travel')item.votes={ZYW:a.choice};
        else if(a.remove){delete item.ZYW;delete item.votes}
        else item.ZYW=[];
        return {rev:pair.rev+1,changes:[{kind:'visits',id:a.code,item}]}
      };
      page='map';mapMode=1;sharedCities=true;
      await showMap();
      window.original=atlas;
      window.checkPosition=async save=>{
       const i=features.findIndex(f=>+f.properties.adcode===110000);
       const root=readingRoot();
       root.scrollTop=190;
       const y=root.scrollTop;
       document.querySelector('.cityPane:not([inert]) [data-act=city'+i+']').click();
       const d=document.querySelector('dialog[open]');
       if(save){
        d.querySelector('[data-act=vote0]').click();
        d.querySelector('.modal-foot .primary').click()
       }else d.close();
       await new Promise(r=>setTimeout(r,520));
       return y>100&&root.scrollTop===y&&atlas.getBounds().contains(cityAreas[i].getBounds().getCenter())
      };
      window.notesTest=()=>{
       cloud.state.items={};cloudUi.openShared();extra='';
       for(let i=0;i<100;i++)cloud.state.items['n'+i]={owner:'test',author:'ZYW',scope:'shared',updatedAt:new Date(Date.now()-i*60000).toISOString(),responses:[],note:{id:'n'+i,mood:0,tiger:true,date:'2026-11-22T08:00',text:'test'+i,photos:[]}};
       page='notes';render()
      };
      window.placeTest=async()=>{
       page='map';mapMode=0;render();
       const p={id:'p1',coords:[34,109],text:'abc',score:4,owner:'ZYW',photos:[],comments:[],name:'West'};
       const p2={...p,id:'p2',name:'East'};
       atlas.updatePlaces([p,p2]);const row=document.querySelector('.footprint');
       atlas.updatePlaces([p,{...p2,text:'after'}]);
       return row===document.querySelector('.footprint')&&document.querySelector('#footRows').textContent.includes('after')
      };

      window.runCity=async(op)=>{
       const i=features.findIndex(f=>+f.properties.adcode===110000);
       city(i);
       const dialog=document.querySelector('dialog[open]');
       const t=performance.now();
       const closed=new Promise(ok=>dialog.onclose=()=>ok(Math.round(performance.now()-t)));
       const sent=send({...op,code:'110000'},dialog);
       const ms=await closed;
       await sent;
       return {ms,same:atlas===original,confirmed:!!pair.visits[110000]?.ZYW,visible:!!visits[i][0],state:travelState(i)}
      }
    };`});
   return route.fulfill({path:src}).catch(()=>route.abort());
  });
  await p.goto('http://localhost/');
  await p.waitForSelector('#page-scroll');
  await p.evaluate(()=>startTest());
  const run=op=>p.evaluate(op=>runCity(op),op);
  assert.ok(await p.evaluate(()=>checkPosition(false)));
  assert.ok(await p.evaluate(()=>checkPosition(true)));
  const vote=await run({op:'travel',choice:'together'});
  console.log(vote);
  assert.ok(vote.ms<300&&vote.same);
  assert.equal(vote.state,'等对方确认');
  const remove=await run({op:'visit',remove:true});
  assert.ok(!remove.visible&&remove.confirmed&&remove.same);
  const add=await run({op:'visit'});
  assert.ok(add.visible&&add.confirmed&&add.same);
  await p.waitForFunction(()=>pending()===0);
  await p.evaluate(()=>window.fail=true);
  const rollback=await run({op:'visit',remove:true});
  assert.ok(!rollback.visible&&rollback.confirmed&&rollback.same);
  await p.waitForTimeout(450);assert.equal(await p.evaluate(()=>pending()),1);
  await p.evaluate(async()=>{window.fail=false;await resume()});
  assert.equal(await p.evaluate(()=>pending()),0);
  assert.ok(await p.evaluate(()=>placeTest()));
  await p.evaluate(()=>notesTest());
  await p.waitForSelector('[data-fold=n1]');
  const first=await p.locator('[data-note-anchor]').first().elementHandle();
  await p.click('[data-fold=n1]');
  assert.ok(await first.evaluate(el=>el.isConnected));
  assert.equal(await p.locator('[data-fold=n1]').getAttribute('data-open'),'true');
  await p.click('[data-fold=n1]');
  assert.equal(await p.locator('[data-fold=n1]').getAttribute('data-open'),'false');
  assert.deepEqual(errors,[]);
  console.log('PASS vote, remove, add, offline retention and retry');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

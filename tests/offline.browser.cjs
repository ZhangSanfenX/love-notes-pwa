const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:375,height:780},hasTouch:true,isMobile:true});
  const errors=[];
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>errors.push(String(e)));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='localhost')return route.abort();
   const file=u.pathname.slice(1)||'index.html',src=path.join(__dirname,'..',file);
   if(file==='app.js')return route.fulfill({contentType:'text/javascript',body:require('fs').readFileSync(src,'utf8')+`
    Object.defineProperty(navigator,'onLine',{get:()=>!!window.connected});
    window.testing={jobs,moodExcerpt,legacy:()=>new Promise((ok,bad)=>{
     const job=structuredClone(jobs.pending().find(j=>j.action.op==='mood'));
     delete job.action.savedAt;job.error='请检查填写的内容和日期';
     const tx=db.transaction('data','readwrite');
     tx.objectStore('data').put(job,job.key);
     tx.oncomplete=()=>ok(job.created);tx.onabort=()=>bad(tx.error)
    }),settings(){page='settings';render()},newPlace,editStyle,editMood,today,async login(name='ZYW'){
     cloud.state.session={user:{username:name,id:name}};watchedUser=name;bindPersonalSettings();await jobs.load();
     pair={rev:1,visits:{},places:[],wishes:[],moods:{},avatars:{},prefs:{},palette:{shared:paletteData()}};
     page='together';render()
    },async upload(){
     window.calls=[];window.connected=true;
     cloud.request=async(url,method,a)=>{
      if(url.includes('media='))return {exists:true};
      if(a)calls.push(a);
      return {rev:1,changes:[]}
     };
     await jobs.flush();return calls
    }};
    `});
   return route.fulfill({path:src}).catch(()=>route.abort());
  });
  async function start(){
   await p.goto('http://localhost/');await p.waitForSelector('#page-scroll');
   await p.evaluate(()=>testing.login())
  }
  const shot=async name=>p.screenshot({path:path.join(__dirname,'../../.tools/'+name+'.png')});
  await start();
  await p.locator('.days button:not(.now)').first().click();
  assert.equal(await p.locator('dialog[open]').count(),0);
  await p.click('.days .now');await p.click('dialog[open] [data-close]');
  await p.click('[data-act=moodToday]');
  await p.click('[data-person=ZYW]');
  const note='今天想和你分享一件可爱的小事。'.repeat(25);
  await p.fill('dialog [name=text]',note);
  await p.click('dialog .modal-foot .primary');
  await p.waitForSelector('.moodWhen');
  await p.click('.days .now');await shot('mood216');
  assert.equal(await p.textContent('.moodStory p'),note.slice(0,71)+'…');
  assert.equal(await p.evaluate(()=>testing.moodExcerpt('心'.repeat(70)+'👩‍❤️‍👨呀')),'心'.repeat(70)+'👩‍❤️‍👨…');
  assert.equal(await p.evaluate(()=>testing.moodExcerpt('心'.repeat(71))),'心'.repeat(71));
  await p.click('.moodStory .plain:visible');
  assert.equal(await p.textContent('.moodStory p.expanded'),note);
  await p.click('dialog [data-close]');
  await p.evaluate(()=>testing.newPlace([34,108],'西安'));
  await p.locator('.rateStar').nth(4).click();
  await p.setInputFiles('input[type=file]',['sample0.jpg','sample1.jpg','sample2.jpg','sample3.jpg'].map(f=>path.join(__dirname,'../assets',f)));
  await p.waitForSelector('.orderPhotos img');
  assert.equal(await p.locator('.reviewGrid').count(),0);
  await p.locator('.orderPhotos .footThumb').first().tap();await p.click('.lightbox [data-close]');
  const photos=p.locator('.orderPhotos img');
  await p.locator('.orderPhotos').scrollIntoViewIfNeeded();
  const boxes=await photos.evaluateAll(a=>a.map((x,i)=>{x.dataset.testId=i;return x.getBoundingClientRect().toJSON()}));
  await p.mouse.move(boxes[1].x+25,boxes[1].y+45);await p.mouse.down();await p.waitForTimeout(380);
  await p.mouse.move(boxes[3].x+25,boxes[3].y+45,{steps:10});
  await p.waitForTimeout(240);
  const shifted=await photos.evaluateAll(a=>a.map(x=>x.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs(shifted[2].x-boxes[1].x)<2&&Math.abs(shifted[3].y-boxes[2].y)<2);
  await p.mouse.up();
  assert.deepEqual(await photos.evaluateAll(a=>a.map(x=>x.dataset.testId)),['0','2','3','1']);
  await p.waitForTimeout(220);
  await shot('sorted216');
  const client=await p.context().newCDPSession(p);
  const touch=(type,k)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:k==null?[]:[{x:boxes[k].x+30,y:boxes[k].y+28}]});
  await touch('touchStart',0);await p.waitForTimeout(390);await touch('touchMove',1);await p.waitForTimeout(90);
  await touch('touchCancel');await p.waitForTimeout(250);
  assert.deepEqual(await photos.evaluateAll(a=>a.map(x=>x.dataset.testId)),['0','2','3','1']);
  await touch('touchStart',0);await p.waitForTimeout(730);
  assert.equal(await p.locator('.orderPhotos .held').count(),1);
  assert.equal(await p.evaluate(()=>getSelection().toString()),'');
  assert.ok(await p.locator('.orderPhotos .held').evaluate(el=>!el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))));
  await touch('touchMove',1);await p.waitForTimeout(180);await touch('touchEnd');
  assert.deepEqual(await photos.evaluateAll(a=>a.map(x=>x.dataset.testId)),['2','0','3','1']);
  await p.click('dialog[open] .modal-foot .primary');await p.waitForSelector('.orderPhotos',{state:'detached'});
  const timestamp=await p.evaluate(()=>testing.legacy());
  await start();
  assert.equal(await p.evaluate(()=>testing.jobs.pending().length),2);
  assert.ok((await p.textContent('.twins')).includes(note.slice(0,12)));
  await p.evaluate(()=>testing.login('CSX'));assert.equal(await p.evaluate(()=>testing.jobs.pending().length),0);
  await p.evaluate(()=>testing.login());
  await p.evaluate(()=>testing.settings());
  await p.click('[data-act=cardColors]');await shot('colors216');await p.click('[data-act=tint0]');
  await p.fill('#hex','#403168');await p.click('dialog[open]:has(#hex) .primary');await p.click('[data-act=save]');
  await p.waitForFunction(()=>testing.jobs.pending().length===3);
  const result=await p.evaluate(()=>testing.upload());
  assert.deepEqual(result.map(x=>x.op).sort(),['mood','place','prefs']);
  assert.equal(result[0].text,note);assert.equal(result[0].savedAt,timestamp);assert.ok(result.find(x=>x.op==='place').photos.every(x=>x.startsWith('media:')));
  assert.equal(result.find(x=>x.op==='prefs').patch.cardColors[0].toLowerCase(),'#403168');
  assert.equal(await p.evaluate(()=>testing.jobs.pending().length),0);
  assert.deepEqual(errors,[]);console.log('PASS 2.1.7');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

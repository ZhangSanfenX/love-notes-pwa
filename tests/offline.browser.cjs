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
    window.testing={jobs,settings(){page='settings';render()},newPlace,editStyle,editMood,today,async login(name='ZYW'){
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
  await p.click('.days .now');await shot('mood215');
  await p.click('.moodStory .plain:visible');
  assert.equal(await p.textContent('.moodStory p.expanded'),note);
  await p.click('dialog [data-close]');
  await p.evaluate(()=>testing.newPlace([34,108],'西安'));
  await p.locator('.rateStar').nth(4).click();
  await p.setInputFiles('input[type=file]',['sample0.jpg','sample1.jpg'].map(f=>path.join(__dirname,'../assets',f)));
  await p.click('.reviewGrid img');await p.click('.lightbox [data-close]');
  await p.click('[data-act=apply]');await p.waitForSelector('.orderPhotos img');
  await p.locator('.orderPhotos img').first().tap();await p.click('.lightbox [data-close]');
  const photos=p.locator('.orderPhotos img'),src=await photos.first().getAttribute('src');
  const boxes=await photos.evaluateAll(a=>a.map(x=>x.getBoundingClientRect().toJSON()));
  await p.mouse.move(boxes[0].x+20,boxes[0].y+40);await p.mouse.down();await p.waitForTimeout(400);
  await p.mouse.move(boxes[1].x+20,boxes[1].y+40);await p.mouse.up();
  assert.ok(await photos.last().getAttribute('src')===src);
  await p.click('dialog[open] .modal-foot .primary');await p.waitForSelector('.orderPhotos',{state:'detached'});
  await start();
  assert.equal(await p.evaluate(()=>testing.jobs.pending().length),2);
  assert.ok((await p.textContent('.twins')).includes(note.slice(0,12)));
  await p.evaluate(()=>testing.login('CSX'));assert.equal(await p.evaluate(()=>testing.jobs.pending().length),0);
  await p.evaluate(()=>testing.login());
  await p.evaluate(()=>testing.settings());
  await p.click('[data-act=cardColors]');await shot('colors215');await p.click('[data-act=tint0]');
  await p.fill('#hex','#403168');await p.click('dialog[open]:has(#hex) .primary');await p.click('[data-act=save]');
  await p.waitForFunction(()=>testing.jobs.pending().length===3);
  const result=await p.evaluate(()=>testing.upload());
  assert.deepEqual(result.map(x=>x.op).sort(),['mood','place','prefs']);
  assert.equal(result[0].text,note);assert.ok(result.find(x=>x.op==='place').photos.every(x=>x.startsWith('media:')));
  assert.equal(result.find(x=>x.op==='prefs').patch.cardColors[0].toLowerCase(),'#403168');
  assert.equal(await p.evaluate(()=>testing.jobs.pending().length),0);
  assert.deepEqual(errors,[]);console.log('PASS 2.1.5');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

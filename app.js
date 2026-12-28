import {applyLike,likeLabel} from './foot-likes.js';
import {createOutbox} from './outbox.js';
import {chooseDate,installDates} from './pretty-date.js';
installDates(sheet);
import {compatiblePreview,installPhotoFallback,displaySource,heifPhoto,mediaPreview} from './compatible-photos.js';
import {ResilientStorage,LocalRecoveryError} from './resilient-storage.js';
import {detailDuration,durationText} from './detail-duration.js';
import {loadEmojiCatalog} from './emoji-catalog.js';
import {openEmojiPicker} from './emoji-picker.js';
import {noteDrafts,noteDraftKey,attachNoteDraft,markNoteCompose} from './note-drafts.js';
import {originalFile} from './original-photos.js';
import {openPhotoGallery} from './photo-gallery.js';
import {orderedEvents,installEventDrag} from './event-order.js';
import {journalFilter,matchesJournal,searchControls,mountSearch,highlight,keywordHit,searchReveal,suppressSearchReveal,installCompose} from './journal-search.js';
import {CalendarSync} from './calendar-sync.js';
import {captureReading,restoreReading,captureCalendarReading,restoreCalendarReading,readingRoot,installViewport} from './live-ui.js';
import {syncDelay} from './sync-policy.js';
import {coverPhoto} from './image-blur.js';
import {fromSolar,toSolar,months,lunarText,dateLabel,MONTH_NAMES} from './lunar.js';
import {CloudJournal} from './cloud.js';
import {cloudInterface} from './cloud-ui.js';
import {MOODS,THEMES,COLORS,DEFAULTS,clone,today,validDate,count,prepare,key,initial,validate,reminders,calendar} from './core.js';

import {ic} from './icons.js';
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`;
const DB='zyw-csx-lovenotes';let db,storage,state,page='together',filter='全部',search='',registration,installPrompt,refreshOnUpdate=false;
let cloud,cloudUi,liveTimer,cloudRefreshTimer,cloudDirty=false,watchedUser,lastReadingScroll=0,touchReading=false,interactionRelease;const repairViewport=installViewport();
const sprites=(group,n)=>Array.from({length:n},(_,i)=>'./assets/moods/'+group+i+'.webp');
const art={tiger:sprites('tiger',15),lamb:sprites('lamb',15),pairs:sprites('pairs',24)};
const pet=(tiger,mood=0)=>(mood>=15?art.pairs[mood-15]:art[tiger?'tiger':'lamb'][mood])||'./assets/couple.png';
const sticker=s=>s?.sticker==='none'?'':s?.sticker?.startsWith('pair:')?pet(true,15+ +s.sticker.split(':')[1]+(Math.max(1,Math.min(4,s.stickerVariant||1))-1)*6):s?.sticker?.includes(':')?pet(s.sticker.startsWith('tiger'),+s.sticker.split(':')[1]):'./assets/couple.png';
const featured=()=>state.events.find(e=>e.id===state.featured)||state.events[0];
const field=(label,content)=>`<label class="field"><span>${label}</span>${content}</label>`;
const toggle=(label,name,checked)=>`<label class="toggle"><span>${label}</span><input type="checkbox" name="${name}" ${checked?'checked':''}></label>`;
const button=(label,action,classes='')=>`<button type="button" class="${classes}" data-act="${action}">${label}</button>`;
function toast(s){const t=$('#toast');t.textContent=s;t.style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.style.display='none',4200);}
function bind(root,action,fn){root.querySelectorAll(`[data-act="${action}"]`).forEach(b=>b.onclick=fn);}
function sheet(title,body,footer='<button type="button" data-close>关闭</button>'){
  const dialog=document.createElement('dialog');dialog.setAttribute('aria-label',title);dialog.innerHTML=`<form><div class="modal-head row between"><h2>${esc(title)}</h2><button class="plain" type="button" aria-label="关闭" data-close>×</button></div><div class="modal-body">${body}</div><div class="modal-foot row between">${footer}</div></form>`;
  document.body.append(dialog);dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});dialog.showModal();return dialog;
}
function confirmAction(title,message,fn){const d=sheet(title,`<p>${esc(message)}</p>`,`${button('保留','keep')} ${button('确认','confirm','primary')}`);bind(d,'keep',()=>d.close());bind(d,'confirm',async()=>{try{await fn();d.close();}catch(e){toast(e.message);}});}
const WORKSPACE='lovenotes-storage-workspace-v1',WORKSPACE_HISTORY='lovenotes-storage-history-v1';
function workspaceName(){try{const name=localStorage.getItem(WORKSPACE);return /^zyw-csx-lovenotes-recovery-[a-f0-9-]{36}$/.test(name||'')?name:DB;}catch{return DB;}}
function workspaceHistory(){try{return JSON.parse(localStorage.getItem(WORKSPACE_HISTORY)||'[]').filter(name=>name===DB||/^zyw-csx-lovenotes-recovery-[a-f0-9-]{36}$/.test(name));}catch{return [];}}
function rememberWorkspace(name){return new Promise((resolve,reject)=>{const request=indexedDB.open('lovenotes-workspace-registry',1);request.onupgradeneeded=()=>request.result.createObjectStore('meta');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const registry=request.result,tx=registry.transaction('meta','readwrite');tx.objectStore('meta').put(name,'active');tx.oncomplete=()=>{registry.close();resolve();};tx.onabort=()=>{registry.close();reject(tx.error);};};});}
function openDb(name=workspaceName()){return new Promise((resolve,reject)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('data');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('无法打开本地存储，请退出无痕模式后重试'));});}
async function freshCloudRecovery(){
  const name=DB+'-recovery-'+crypto.randomUUID(),fresh=await openDb(name);
  try{const safe=new ResilientStorage(fresh);await safe.write('root',initial());await safe.write('cloudJournal',{session:null,items:{},pending:{},responsePending:{}});}finally{fresh.close();}
  const history=workspaceHistory();history.push(workspaceName());localStorage.setItem(WORKSPACE_HISTORY,JSON.stringify(history));localStorage.setItem(WORKSPACE,name);await rememberWorkspace(name).catch(()=>{});location.reload();
}
async function previousWorkspace(){const history=workspaceHistory(),previous=history.pop();if(!previous)return;history.push(workspaceName());localStorage.setItem(WORKSPACE_HISTORY,JSON.stringify(history));localStorage.setItem(WORKSPACE,previous);await rememberWorkspace(previous).catch(()=>{});location.reload();}
function readDb(){return storage.read('root',initial());}
async function commit(next){let before=state;await storage.write('root',structuredClone(next));state=next;widgets();applyTheme();if(before&&me())savePrefs(before,next);}
async function act(fn,done,calendarChange=true){try{const next=structuredClone(state);await fn(next);await commit(next);done?.();if(calendarChange&&cloud?.calendar?.enabled){cloud.calendar.last=0;cloud.sync();}}catch(e){toast(e.message||'操作未完成，请重试');}}
function applyTheme(){paintAccent();const dark=state.appearance==='dark'||(state.appearance==='system'&&matchMedia('(prefers-color-scheme:dark)').matches);if(!applyTheme.initialized||document.documentElement.dataset.theme!==(dark?'dark':'light')){window.LoveNative?.bars?.(dark);document.documentElement.dataset.theme=dark?'dark':'light';applyTheme.initialized=true}$('meta[name=theme-color]').content=dark?'#17181f':'#f8f6f5';}
function loadImage(src){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=async()=>{image.onerror=null;try{image.src=await compatiblePreview(src);}catch{reject(Error('无法预览此图片，请先在相册中导出为 JPG 或 PNG'));}};image.src=src;});}
function card(e,style={},square=false){style=withScene(style);
  const v=e?count(e):{n:'♡',unit:'给我们的日子一个名字'},image=sticker(style),layout=+style.layout||0;
  return `<div class="love-card layout-${layout} ${square?'square':''} ${style.photo?'has-photo':paleInk(style)?'deepTone':'lightTone'}" style="background:${cardTone(style)}">${style.photo?`<img class="card-photo" style="filter:blur(${Math.max(0,Math.min(30,+style.blur||0))*.32}px);transform:scale(1.04)" alt="我们的照片" src="${esc(style.photo)}"><div class="shade" style="opacity:${Math.min(.8,Math.max(.15,(+style.shade||40)/100))}"></div>`:''}<span class="watermark">♥</span><div class="card-inner"><div class="card-caption">${esc(e?.title||'故事，从心动那天开始')}</div><div class="card-number">${esc(v.n)}<small>${e?'天':''}</small></div><div class="card-date">${e?esc(dateLabel(e))+'　'+esc(v.unit):'把每一次心动，都好好收藏'}</div><div class="card-signature">${esc(state.names||'ZYW♥CSX')} / LOVE NOTES</div></div>${image?`<img class="card-sticker ${style.sticker?.includes(':')?'single':''}" alt="${style.sticker==='none'?'':'虎羊插画'}" src="${image}">`:''}</div>`;
}
function render(){
  heroObserver?.disconnect();installCompose(null);applyTheme();shell();
  const reader=readingRoot(),hold=()=>{clearTimeout(interactionRelease);touchReading=true;},release=()=>{clearTimeout(interactionRelease);interactionRelease=setTimeout(()=>{touchReading=false;if(cloudDirty){clearTimeout(cloudRefreshTimer);cloudRefreshTimer=setTimeout(flushCloudView,280);}},120);};reader.onscroll=()=>{lastReadingScroll=performance.now();if(cloudDirty){clearTimeout(cloudRefreshTimer);cloudRefreshTimer=setTimeout(flushCloudView,280);}};for(const event of ['pointerdown','touchstart'])reader.addEventListener(event,hold,{passive:true});for(const event of ['pointerup','touchend','pointercancel','touchcancel'])reader.addEventListener(event,release,{passive:true});document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>tapDock(b.dataset.page));bind(document,'settings',()=>{previous=page;page='settings';render();scrollPage(0);});({together:dashboard,map:showMap,home:renderHome,cards:renderCards,notes:renderNotes,settings:renderSettings})[page]();if(page==="settings")preferences();paintStorageNotice();
}
let eventQuery='';
function renderHome(step=0){
  if(typeof step!=='number')step=0;
  const main=$('#main'),e=featured(),prevTab=tabPosition($('.eventTabs',main));
  fab('记录',()=>editEvent());main.innerHTML=`<button class="duoLink" data-act="cards">纪念卡与小组件 ${ic('right')}</button><div class="filters eventTabs">${['全部','纪念日','生日','倒数日','大事记',...(state.customTags||[])].map(f=>`<button data-filter="${esc(f)}" class="${filter===f?'selected':''}">${esc(f)}</button>`).join('')}</div><p class="help">长按卡片可拖动排序</p><div id="event-list"></div><p class="footer-quote">“平凡的一天，因为有你，变得特别。”</p>`;
  const bar=$('.filters',main),tabs=[...bar.children];
  const search=document.createElement('button');search.className='eventSearch';search.type='button';
  search.innerHTML=searchGlyph+(eventQuery?'已筛选':'搜索');search.onclick=()=>{
   const d=form('搜索纪念日','<input name="q" aria-label="关键词" placeholder="名称、日期或分类">',v=>{eventQuery=v.q.trim();d.close();renderHome();scrollPage(0)},'搜索');
   const field=$('input',d);field.value=eventQuery;field.focus();
   $('.modal-foot',d).insertAdjacentHTML('afterbegin',button('清除','clear','plain'));
   bind(d,'clear',()=>{eventQuery='';d.close();renderHome();scrollPage(0)})
  };
  const tools=document.createElement('div');tools.className='eventTools';
  main.prepend(tools);tools.append($('.duoLink',main),search);
  const events=orderedEvents(state.events).filter(x=>(filter==='全部'||x.type===filter||x.tag===filter)&&matchesText([x.title,x.date,dateLabel(x),x.type,x.tag,x.note],eventQuery));
  $('#event-list').innerHTML=events.length?events.map(x=>{const v=count(x),im=withScene(x.cardStyle).photo||sticker(x.cardStyle);return `<button class="event" data-id="${esc(x.id)}">${im?`<img style="filter:blur(${withScene(x.cardStyle).photo?(+x.cardStyle.blur||0)*.07:0}px) brightness(${withScene(x.cardStyle).photo?1-(+x.cardStyle.shade||40)/100:1})" class="pet ${withScene(x.cardStyle).photo?'event-photo':''}" alt="" src="${esc(im)}">`:'<span class="heart" style="font-size:30px">♡</span>'}<div class="grow"><div class="event-title">${esc(x.title)}</div><div class="event-date">${esc(dateLabel(x))} · ${esc(x.type)}${x.annual?' · 每年':''}</div></div><div class="event-count"><strong>${v.n}</strong><small>${esc(v.unit)}</small></div></button>`;}).join(''):`<div class="empty"><img src="./assets/couple.png" alt="小老虎和小羊抱爱心"><h3>把第一次，和每一次都收好</h3><p>恋爱纪念、彼此生日、下一次见面……<br>从一个特别的日子开始吧。</p>${button('＋ 添加第一个日子','new-event','primary full')}</div>`;
  const list=$('#event-list'),index=tabs.findIndex(b=>b.dataset.filter===filter);
  if(!events.length&&eventQuery)list.innerHTML='<p class="help">没有匹配的日子</p>';
  if(index>=0)bar.scrollLeft=Math.max(0,tabs[index].offsetLeft-bar.clientWidth/2+tabs[index].offsetWidth/2);
  const reader=readingRoot();
  reader.classList.add('sectionReader','eventReader');
  swipeSection(reader,delta=>tabs[index+delta]?.click());
  slideIn(list,step);
  markTab(bar,prevTab);
  bar.classList.toggle('scrollTags',tabs.length>5);
  bind(main,'cards',()=>{page='cards';render()});bind(main,'new-event',()=>editEvent());bind(main,'hero-style',()=>e?editStyle(e):editEvent());bind(main,'hero',()=>e?eventDetail(e):editEvent());main.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{if(filter===b.dataset.filter)return;filter=b.dataset.filter;renderHome(tabs.indexOf(b)-index);scrollPage(0);});main.querySelectorAll('.event').forEach(b=>b.onclick=()=>eventDetail(state.events.find(x=>x.id===b.dataset.id)));installEventDrag($('#event-list'),()=>state.events,events=>act(s=>s.events=events,()=>{const y=readingRoot().scrollTop;renderHome();scrollPage(y);toast('顺序已保存')}),toast);
}
function renderDuration(node,control,e,mode){
 const parts=[0,1,2,3].map(i=>detailDuration(e,i));
 node.classList.add('stableCount');
 node.innerHTML=parts.map((group,i)=>'<span class="countLine" aria-hidden="'+(mode!==i)+'">'+group.map(p=>'<span>'+esc(p.n)+'</span><small>'+p.u+'</small>').join('')+'</span>').join('');
 const widest=Math.max(...Array.from(node.children,x=>x.getBoundingClientRect().width));
 if(widest>node.clientWidth&&node.clientWidth){
  const factor=(node.clientWidth-1)/widest;
  for(const x of node.children)x.style.transform='scale('+factor+')';
 }
 control.setAttribute('aria-label',e.title+'，'+durationText(parts[mode])+'，轻点切换计数'+(control.classList.contains('homeHero')?'，长按查看详情':''));
}
let heroId,heroMode=0,heroObserver;
function setupHero(el,e){
 heroObserver?.disconnect();
 el.tabIndex=0;el.setAttribute('role','button');
 if(!e){el.onclick=()=>editEvent();el.onkeydown=v=>{if(['Enter',' '].includes(v.key)){v.preventDefault();el.click()}};return}
 if(heroId!==e.id){heroId=e.id;heroMode=0}
 const draw=()=>renderDuration(el.querySelector('.card-number'),el,e,heroMode);
 draw();heroObserver=new ResizeObserver(draw);heroObserver.observe(el);
 el.title='轻点切换计数，长按查看详情';el.setAttribute('aria-keyshortcuts','Shift+Enter');
 let timer,skip=false,start;
 const cancel=()=>{clearTimeout(timer);start=null};
 el.onpointerdown=v=>{
  if(!v.isPrimary||v.button!==0){cancel();skip=true;return}
  skip=false;start=[v.clientX,v.clientY];el.setPointerCapture(v.pointerId);
  timer=setTimeout(()=>{cancel();skip=true;if(el.isConnected)eventDetail(e)},520)
 };
 el.onpointermove=v=>{if(start&&Math.hypot(v.clientX-start[0],v.clientY-start[1])>10){skip=true;cancel()}};
 el.onpointerup=el.onlostpointercapture=cancel;
 el.onpointercancel=()=>{skip=true;cancel()};
 el.oncontextmenu=el.ondragstart=v=>v.preventDefault();
 el.onclick=()=>{if(!skip){heroMode=(heroMode+1)%4;draw()}skip=false};
 el.onkeydown=v=>{if(['Enter',' '].includes(v.key)){v.preventDefault();if(v.repeat)return;skip=false;if(v.shiftKey)eventDetail(e);else el.click()}}
}
function eventDetail(e){
  let mode=0;const useCard=(state.anniversaryDetailStyle||'card')==='card',v=count(e);
  const upcoming=reminders({events:[e]}).filter(r=>r.date>today()).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const d=sheet(e.title,`${useCard?'<p class="detail-eyebrow">♡ 值得记住的日子</p>':''}<div class="detail-counter ${useCard?'detail-hero':'detail-plain'}" role="button" tabindex="0" aria-label="切换计数方式">${useCard?card(e,e.cardStyle):'<span class="detail-number"></span>'}</div><p class="detail-mode">天数模式 · 轻点${useCard?'卡片':'数字'}切换 ↻<span>仅在详情页生效</span></p>${upcoming?`<section class="detail-expect"><p>下一份小期待</p><strong>${esc(upcoming.labels.join(' · '))}</strong><p>${esc(upcoming.date)}</p></section>`:''}<section class="detail-about"><h3>关于这一天</h3><p>${esc(dateLabel(e))} · ${esc(e.type)}${e.calendar==='lunar'?'<br>对应公历 '+esc(e.date):''}<br>${e.inclusive?'包含本日：当天计为第 1 天':'不包含本日：当天计为第 0 天'}<br>${esc(v.unit)}</p></section>${e.note?`<section><h3>想记住的话</h3><p class="note-text">${esc(e.note)}</p></section>`:''}<div class="stack">${button('定制纪念日卡片','style')}${button('设为首页','feature')}</div>`,`${button('关闭','close')}${button('编辑这一天','edit','primary')}`);
  d.classList.add('anniversary-detail');const counter=d.querySelector('.detail-counter');
  const node=counter.querySelector(useCard?'.card-number':'.detail-number');
  const draw=()=>{renderDuration(node,counter,e,mode);d.querySelector('.detail-mode').textContent=['天数','周数','月数','年数'][mode]+'模式 · 轻点'+(useCard?'卡片':'数字')+'切换 ↻'};
  counter.onclick=()=>{mode=(mode+1)%4;draw();};counter.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();counter.click();}};draw();const observer=new ResizeObserver(draw);observer.observe(counter);d.addEventListener('close',()=>observer.disconnect(),{once:true});
  bind(d,'close',()=>d.close());bind(d,'edit',()=>{d.close();editEvent(e);});bind(d,'style',()=>{d.close();editStyle(e);});bind(d,'feature',()=>act(s=>s.featured=e.id,()=>{d.close();render();toast('已经放在首页啦');}));
}
function milestoneEditor(container,draft,library,changed=()=>{}){
  const draw=()=>{container.innerHTML=draft.milestoneOptions.map(o=>`<div class="milestone-row row"><label class="toggle grow"><span>${o.value}${o.unit==='day'?' 天':' 年'}</span><input type="checkbox" data-key="${key(o)}" ${o.enabled?'checked':''}></label><button type="button" data-pin="${key(o)}">${library.some(x=>key(x)===key(o)&&x.pinned)?'★ 默认':'☆ 设默认'}</button><button type="button" class="plain danger" aria-label="删除 ${o.value}${o.unit==='day'?'天':'年'}" data-del="${key(o)}">×</button></div>`).join('')+`<div class="row" style="margin-top:15px"><input aria-label="自定义里程数" id="milestone-value" type="number" min="1" max="365000" placeholder="如 520" inputmode="numeric"><select aria-label="天或年" id="milestone-unit" style="width:85px"><option value="day">天</option><option value="year">年</option></select>${button('添加','add-milestone')}</div><p class="help">新加的里程默认开启；“设默认”会用于今后新建的日子。</p><div class="error" role="alert"></div>`;
    container.querySelectorAll('[data-key]').forEach(input=>input.onchange=()=>{draft.milestoneOptions.find(o=>key(o)===input.dataset.key).enabled=input.checked;changed();});
    container.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{draft.milestoneOptions=draft.milestoneOptions.filter(o=>key(o)!==b.dataset.del);changed();draw();});
    container.querySelectorAll('[data-pin]').forEach(b=>b.onclick=()=>{const o=draft.milestoneOptions.find(x=>key(x)===b.dataset.pin),p=library.find(x=>key(x)===key(o));if(p)p.pinned=!p.pinned;else if(library.length<60)library.push({...o,pinned:true});else return toast('默认库最多 60 项');draw();changed();});
    bind(container,'add-milestone',()=>{const value=+$('#milestone-value',container).value,unit=$('#milestone-unit',container).value;if(!Number.isInteger(value)||value<1||value>(unit==='year'?100:365000)){$('.error',container).textContent=unit==='year'?'请输入 1 至 100 年':'请输入 1 至 365000 天';return;}const found=draft.milestoneOptions.find(o=>o.unit===unit&&o.value===value);if(found)found.enabled=true;else{if(draft.milestoneOptions.length>=60)return toast('每个日子最多 60 个里程选项');draft.milestoneOptions.push({unit,value,enabled:true});}draw();changed();});
  };draw();
}
function editEvent(existing){
  const e=existing?clone(existing):{id:uid(),title:'',type:'纪念日',date:today(),inclusive:false,annual:false,note:'',remind:true,advance:true,milestoneOn:true,milestoneAdvance:true};const library=clone(state.milestoneLibrary||DEFAULTS);prepare(e,library);e.cardStyle??={scene:5};
  const d=sheet(existing?'编辑这一天':'收藏一个特别的日子',`${field('日子的名字',`<input name="title" required maxlength="40" placeholder="例如：我们在一起啦" value="${esc(e.title)}">`)}<div class="grid2">${field('分类',`<select name="type">${['纪念日','生日','倒数日','大事记'].map(t=>`<option ${t===e.type?'selected':''}>${t}</option>`).join('')}</select>`)}${field('历法',`<select name="calendar"><option value="solar">公历（默认）</option><option value="lunar" ${e.calendar==='lunar'?'selected':''}>农历</option></select>`)}${field('日期 · 公历',`<input name="date" type="date" min="1900-01-01" max="2199-12-31" required value="${e.date}">`)}</div><div id="lunar-fields"></div><p class="help" id="calendar-hint"></p>${toggle('包含本日 · 当天算第 1 天','inclusive',e.inclusive)}<p class="help">关闭时从第 0 天算起。</p>${toggle('每年重复（按下一次日期倒数）','annual',e.annual)}<details class="eventDesign"><summary>卡片背景与配色</summary></details><details class="eventAlerts"><summary>提醒与里程碑</summary>${toggle('日期当天提醒','remind',e.remind)}${toggle('提前 3 天提醒','advance',e.advance)}<p class="help">纪念日与生日每年提醒，倒数日按目标日期提醒。</p><div id="milestone-section">${toggle('一键开启常用里程碑','milestoneMaster',e.milestoneMaster)}<p class="help" id="milestone-summary"></p><details><summary>详细调节与里程管理</summary><div id="milestone-editor"></div></details><div id="milestone-notify">${toggle('里程碑当天提醒','milestoneOn',e.milestoneOn)}${toggle('里程碑提前 3 天提醒','milestoneAdvance',e.milestoneAdvance)}</div></div></details>${field('写给这一天的话',`<textarea name="note" maxlength="5000" placeholder="想留住的细节……">${esc(e.note)}</textarea>`)}<p class="error" role="alert"></p>`,`${button(existing?'删除':'取消',existing?'delete':'cancel',existing?'danger':'')}<button class="primary" type="submit">保存</button>`);
  d.classList.add('card-editor','event-editor');
  const body=$('.modal-body',d),preview=document.createElement('div'),box=document.createElement('section');
  preview.className='eventPreview';body.children[0].after(preview);
  box.className='pickScene';$('.eventDesign',body).append(box);
  const showImage=()=>{
    const f=$('form',d).elements;
    const sample={...e,title:f.title.value.trim(),date:f.date.value||e.date,type:f.type.value,inclusive:f.inclusive.checked,annual:f.annual.checked};
    try{preview.innerHTML=card(sample,e.cardStyle)}catch{preview.innerHTML=card(e,e.cardStyle)}
  };
  body.addEventListener('input',ev=>{if(!box.contains(ev.target))showImage()});
  body.addEventListener('change',showImage);
  scenePicker(box,e.cardStyle,showImage);showImage();if(state.customTags?.length){$('#calendar-hint',d).insertAdjacentHTML('afterend',field('标签','<select name=tag><option value="">无</option>'+state.customTags.map(t=>'<option '+(t===e.tag?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select>'))}
  const form=$('form',d);let lunarChoice=e.calendar==='lunar'?clone(e.lunar):null;
  const showCalendar=()=>{const isLunar=form.elements.calendar.value==='lunar',container=$('#lunar-fields',d);form.elements.date.closest('.field').classList.toggle('hide',isLunar);form.elements.date.required=!isLunar;form.elements.date.disabled=isLunar;container.innerHTML='';if(isLunar){try{lunarChoice??=fromSolar(form.elements.date.value);}catch(err){form.elements.calendar.value='solar';toast(err.message);return showCalendar();}const draw=()=>{const rows=months(lunarChoice.year);let selected=rows.find(r=>r.month===lunarChoice.month&&r.leap===lunarChoice.leap)||rows.find(r=>r.month===lunarChoice.month&&!r.leap)||rows[0];lunarChoice={...lunarChoice,month:selected.month,leap:selected.leap,day:Math.min(lunarChoice.day,selected.days)};container.innerHTML=`${field('农历年份',`<input name="lunarYear" type="number" min="1900" max="2199" value="${lunarChoice.year}" required>`)}<div class="grid2">${field('农历月份',`<select name="lunarMonth">${rows.map((r,i)=>`<option value="${i}" ${r===selected?'selected':''}>${r.leap?'闰':''}${MONTH_NAMES[r.month-1]}</option>`).join('')}</select>`)}${field('农历日',`<select name="lunarDay">${Array.from({length:selected.days},(_,i)=>`<option value="${i+1}" ${lunarChoice.day===i+1?'selected':''}>${i+1} 日</option>`).join('')}</select>`)}</div>`;const update=()=>{form.elements.date.value=toSolar(lunarChoice);$('#calendar-hint',d).textContent='对应公历 '+form.elements.date.value+'。无对应闰月时按普通月，小月无三十时按廿九；累计天数按实际日期。';};update();form.elements.lunarYear.onchange=()=>{const y=+form.elements.lunarYear.value;if(!Number.isInteger(y)||y<1900||y>2199){form.elements.lunarYear.setCustomValidity('农历年份须为 1900—2199');return;}form.elements.lunarYear.setCustomValidity('');lunarChoice.year=y;draw();};form.elements.lunarMonth.onchange=()=>{const row=rows[+form.elements.lunarMonth.value];Object.assign(lunarChoice,{month:row.month,leap:row.leap});draw();};form.elements.lunarDay.onchange=()=>{lunarChoice.day=+form.elements.lunarDay.value;update();};};draw();}else $('#calendar-hint',d).textContent='默认按公历；切换历法保留同一天。';};
  form.elements.calendar.onchange=()=>{if(form.elements.calendar.value==='lunar')lunarChoice=null;showCalendar();};form.elements.date.onchange=()=>{lunarChoice=null;};showCalendar();
  const summary=()=>{$('#milestone-summary',d).textContent=`已备好 ${e.milestoneOptions.filter(x=>x.enabled).length} 项 · 总开关关闭也会保留细调选择。`;$('#milestone-notify',d).classList.toggle('hide',!form.elements.milestoneMaster.checked);};
  milestoneEditor($('#milestone-editor',d),e,library,summary);summary();form.elements.milestoneMaster.onchange=summary;
  form.elements.type.onchange=()=>{form.elements.annual.checked=form.elements.type.value==='生日';$('#milestone-section',d).classList.toggle('hide',!['纪念日','大事记'].includes(form.elements.type.value));};$('#milestone-section',d).classList.toggle('hide',!['纪念日','大事记'].includes(e.type));
  bind(d,'cancel',()=>d.close());bind(d,'delete',()=>confirmAction('删除这个日子？','删除后同步卡片会改用其他日子；已导入系统日历的项目需自行删除。',()=>act(s=>{s.events=s.events.filter(x=>x.id!==e.id);},()=>{d.close();render();})));
  form.onsubmit=async ev=>{ev.preventDefault();e.title=form.elements.title.value.trim();e.date=form.elements.date.value;e.calendar=form.elements.calendar.value;if(e.calendar==='lunar')e.lunar=clone(lunarChoice);else delete e.lunar;e.type=form.elements.type.value;if(form.elements.tag)e.tag=form.elements.tag.value;e.note=form.elements.note.value;for(const k of ['inclusive','annual','remind','advance','milestoneMaster','milestoneOn','milestoneAdvance'])e[k]=form.elements[k].checked;if(!e.title||!validDate(e.date))return $('.error',d).textContent='请填写日子的名字和有效日期';await act(s=>{const i=s.events.findIndex(x=>x.id===e.id);if(i<0)s.events.push(e);else s.events[i]=e;s.milestoneLibrary=library;},()=>{d.close();render();toast('已经收藏好啦 · 可在设置中导入日历提醒');});};
}
function chooseMood(tiger,mood,callback){return openEmojiPicker({sheet,pet,MOODS,esc},tiger,mood,callback);}

const localExpansion=new Map();
function scrollPage(y){const root=readingRoot();if(root)root.scrollTop=y;}
function refreshNotes(preserve=true){if(page!=='notes')return;const saved=preserve?captureReading():null;if(saved?.y>0&&saved.expanded&&saved.key){if(saved.key.startsWith('local:'))localExpansion.set(saved.key.slice(6),true);else cloudUi?.preserveOpen(saved.key);}const main=mainEl();
 const keep=preserve&&me()&&main?.journalOwner===accountId()&&(
  extra==='wishes'&&!!$('.wishBoard',main)||
  extra==='album'&&main.albumUnchanged?.()||
  !extra&&cloudUi?.refreshList()
 );
 if(!keep)renderNotes();restoreReading(saved);if(!preserve)scrollPage(0);$('#main')?.setAttribute('aria-busy','false');}
function flushCloudView(){if(page!=='notes'||!cloudDirty)return;if(touchReading||performance.now()-lastReadingScroll<250){clearTimeout(cloudRefreshTimer);cloudRefreshTimer=setTimeout(flushCloudView,280);return;}if(!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea')){cloudDirty=false;refreshNotes();}}
function updateCloudView(kind='data'){if(kind==='status'&&!cloud?.busy)queueMicrotask(checkConflicts);cloudUi?.updateStatus();if(watchedUser!==cloud?.session?.user.id){wishDraft='';wishQuery='';document.querySelector('dialog.wishEditor[open]')?.close();footDrafts.clear();draftAccount=null;footStart=null;document.querySelectorAll("dialog.footOwned").forEach(d=>d.close());if(!me())for(let u of people){caches.delete('duo-photos-'+u);idbPair(u,null)}watchedUser=cloud?.session?.user.id;bindPersonalSettings();pair=null;selectedMoodDate='';jobs.load().then(()=>{if(jobs.pending().length){render();jobs.flush()}}).catch(tip);pairCheck=0;mediaMemory.clear();extra="";if(me())pullPair(true);else if(page==='settings')setTimeout(render,0);armLiveSync(true,true);}if(kind==='status')return;cloudDirty=true;if(page==='notes')$('#main')?.setAttribute('aria-busy','true');clearTimeout(cloudRefreshTimer);cloudRefreshTimer=setTimeout(flushCloudView,90);}
function armLiveSync(immediate=false,force=false){clearTimeout(liveTimer);if(storage?.needsReview||document.visibilityState!=='visible'||!navigator.onLine||!cloud?.session)return;liveTimer=setTimeout(async()=>{await cloud.probe(force);armLiveSync();},immediate?Math.max(0,5000-(Date.now()-cloud.lastProbe)):syncDelay(page==='notes',cloud.probeFailures));}
function collapseNotes(){if(extra)return;suppressSearchReveal();localExpansion.clear();cloudUi?.resetExpansion();act(s=>s.journalCollapsed=true,()=>renderNotes());}
function journalBase(){if(cloudUi?.active()){cloudUi.render($('#main'));return;}const main=$('#main');main.innerHTML=`<div class="journal-heading section"><h2>小小的爱只为你</h2>${button('全部收起 ⌃','collapse-all','fold-all')}</div><div class="journal-sticky">${searchControls(esc)}</div><div id="notes-list" style="margin-top:20px"></div>`;const draw=()=>{const notes=state.notes.filter(n=>matchesJournal(n,journalFilter)).slice().sort((a,b)=>Date.parse(b.modifiedAt||b.date.replace(' ','T'))-Date.parse(a.modifiedAt||a.date.replace(' ','T')));$('#notes-list').innerHTML=notes.length?notes.map((n,index)=>{const open=localExpansion.has(n.id)?localExpansion.get(n.id):searchReveal()||index===0&&!state.journalCollapsed;return open?`<article class="panel" data-note-anchor="local:${esc(n.id)}"><div class="row note-head"><img class="pet ${keywordHit(MOODS[n.mood])?'mood-hit':''}" src="${pet(n.tiger!==false,n.mood)}" alt="${MOODS[n.mood]}"><div class="grow"><h3 style="margin:0 0 7px">${highlight(MOODS[n.mood])}的一天</h3><span class="small muted">${highlight(n.date.replace('T',' '))}</span></div><div class="note-fold-row"><button type="button" data-local-fold="${esc(n.id)}" data-latest="${index===0}" data-open="true">收起 ⌃</button></div></div><p class="note-text">${highlight(n.text)}</p>${n.photos?.length?`<div class="note-photos">${n.photos.map((p,i)=>`<img data-note="${esc(n.id)}" data-photo="${i}" ${mediaAttr(p)} alt="日记照片 ${i+1}" loading="lazy">`).join('')}</div>`:''}<div class="note-actions row between"><span class="small muted">♡ 平凡的小事，也值得珍藏</span><button type="button" data-edit="${esc(n.id)}">编辑</button></div></article>`:`<article class="panel compact-note" data-note-anchor="local:${esc(n.id)}"><button type="button" class="compact-toggle" data-local-fold="${esc(n.id)}" data-latest="${index===0}" data-open="false" aria-expanded="false"><img class="pet ${keywordHit(MOODS[n.mood])?'mood-hit':''}" src="${pet(n.tiger!==false,n.mood)}" alt="${MOODS[n.mood]}"><span class="grow"><span class="small muted">${highlight(MOODS[n.mood])} · ${highlight(n.date.replace('T',' '))}</span><span class="one-line">${highlight(n.text||'珍藏的照片')}</span></span><span>⌄</span></button></article>`;}).join(''):`<div class="empty"><img src="./assets/couple.png" alt="虎羊抱心"><h3>${journalFilter.query||journalFilter.from||journalFilter.until?'没有找到这段回忆':'今天，想给未来留点什么？'}</h3><p>一句碎碎念、一张照片、一点小心动。<br>这里都替你好好收着。</p></div>`;main.querySelectorAll('[data-local-fold]').forEach(b=>b.onclick=()=>{const y=readingRoot()?.scrollTop||0;localExpansion.set(b.dataset.localFold,b.dataset.open!=='true');draw();scrollPage(y);});main.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editNote(state.notes.find(n=>n.id===b.dataset.edit)));main.querySelectorAll('[data-photo]').forEach(im=>im.onclick=()=>openPhotoGallery(sheet,state.notes.find(n=>n.id===im.dataset.note).photos,+im.dataset.photo));bind(main,'new-note',()=>editNote());};mountSearch(main,()=>{localExpansion.clear();draw();});installCompose(()=>editNote());markNoteCompose(!!noteDrafts.get(cloud?.session?.user.id||'local',noteDraftKey('local'),'note'));draw();bind(main,'collapse-all',collapseNotes);cloudUi?.mountBar(main);}
function editNote(existing){const user=cloud?.session?.user.id||'local',draftKey=noteDraftKey('local',existing?.id),draft=noteDrafts.get(user,draftKey,'note');const original=existing?clone(existing):{id:uid(),text:'',date:today()+'T'+new Date().toTimeString().slice(0,5),mood:0,tiger:cloud?.session?.user.username!=='CSX',photos:[]};original.photos||=[];const n=draft?clone(draft.note):clone(original);n.photos||=[];
  const d=sheet(existing?'编辑这页日常':'写一页我们的日常',`${field('记录时间 · 自动记录',`<p class="help note-record-time">${esc(n.date.replace('T',' '))}</p>`)}${field('今天发生了什么？',`<textarea name="text" maxlength="5000" style="min-height:150px" placeholder="慢慢说，我在听。">${esc(n.text)}</textarea>`)}<h3>今天的心情</h3><button type="button" class="row full" data-act="mood"></button><h3 class="sheet-title">一起珍藏的照片 · 最多 9 张</h3><div id="note-photos" class="grid2"></div><div style="margin-top:14px">${button('＋ 从系统相册添加照片','add-photo','full')}</div><p class="help">在系统选图界面可切换相册。原图保存在本机，暂存不会上传。</p><p class="error" role="alert"></p>`,`${button('取消','cancel')}${button('暂存返回','stash-note')}${existing?button('删除','delete','danger'):''}<button class="primary" type="submit">收藏这一天</button>`);
  const gate=attachNoteDraft(d,{sheet,button,refresh:refreshNotes,toast},{user,key:draftKey,base:{note:original},read:()=>({note:{...n,text:$('[name=text]',d).value},selectionStart:$('[name=text]',d).selectionStart,selectionEnd:$('[name=text]',d).selectionEnd})});if(draft)$('[name=text]',d).setSelectionRange(draft.selectionStart??n.text.length,draft.selectionEnd??n.text.length);
  const draw=()=>{$('[data-act=mood]',d).innerHTML=`<img src="${pet(n.tiger,n.mood)}" style="width:58px;height:58px;object-fit:contain" alt="">${MOODS[n.mood]} · ${n.tiger?'小老虎':'小羊'} ▾`;$('#note-photos',d).innerHTML=n.photos.map((p,i)=>`<div class="photo-tile"><img ${mediaAttr(p)} alt="照片 ${i+1}"><button type="button" aria-label="移除照片 ${i+1}" data-remove="${i}">×</button></div>`).join('');d.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{n.photos.splice(+b.dataset.remove,1);draw();});};draw();bind(d,'mood',()=>chooseMood(n.tiger,n.mood,(who,mood)=>{n.tiger=who;n.mood=mood;draw();}));
  bind(d,'add-photo',async()=>{await addJournalPhotos(d,n,draw);});
  bind(d,'delete',()=>confirmAction('删除这页日常？','这篇心情和照片会从本机记录中移除。',()=>act(s=>s.notes=s.notes.filter(x=>x.id!==n.id),()=>{gate.finish();refreshNotes();})));
  $('form',d).onsubmit=async ev=>{ev.preventDefault();const f=ev.target;n.text=f.elements.text.value.trim();if(existing)n.modifiedAt=new Date().toISOString();if(!n.text&&!n.photos.length)return $('.error',d).textContent='留下一句话或一张照片吧';if(!validDate(n.date.slice(0,10)))return;await act(s=>{const i=s.notes.findIndex(x=>x.id===n.id);if(i<0)s.notes.push(n);else s.notes[i]=n;},()=>{gate.finish();refreshNotes();toast('今天的小幸福，已收藏');});};
}
async function addJournalPhotos(d,n,draw){
 const buttons=Array.from(d.querySelectorAll('.modal-foot button,[data-act=photo],[data-act=add-photo]')).filter(b=>!b.disabled);
 const error=d.querySelector('.error');
 if(error)error.textContent='';
 try{
  buttons.forEach(b=>b.disabled=true);
  const remaining=9-n.photos.length;
  if(!remaining)throw Error('一篇最多 9 张照片');
  const files=await chooseFile('image/*',true);
  if(!files?.length)return;
  if(files.length>remaining)throw Error('还可以添加 '+remaining+' 张照片，请重新选择。');
  const added=[];
  for(const f of files)added.push(await originalFile(f));
  if(d.open){n.photos.push(...added);draw()}
 }catch(e){if(error)error.textContent=e.message;else toast(e.message)}
 finally{buttons.forEach(b=>b.disabled=false)}
}
function chooseFile(accept,multiple=false){return new Promise(resolve=>{const input=document.createElement('input');input.type='file';input.multiple=multiple;input.accept=accept==='image/*'?'image/*,.heic,.heif,.avif':accept;input.hidden=true;document.body.append(input);input.onchange=()=>{resolve(multiple?[...input.files]:input.files?.[0]);input.remove();};input.oncancel=()=>{resolve(null);input.remove();};input.click();});}
async function imageFromFile(file){if(file.size>35*1024*1024)throw Error('这张照片超过 35 MB，请先缩小后再选择');return loadImage(await originalFile(file));}
async function cropPhoto(ratio,callback){
  try{const file=await chooseFile('image/*');if(!file)return;const image=await imageFromFile(file);const d=sheet('把这一刻，放进画框','<p class="help">拖动取景 · 双指缩放，也可使用下方滑杆。</p><canvas class="crop-canvas" aria-label="拖动照片调整裁剪位置"></canvas>'+field('照片缩放','<input id="zoom" aria-label="照片缩放" type="range" min="1" max="4" value="1" step="0.01">'),`${button('取消','cancel')}${button('用这张照片','use','primary')}`);
    const canvas=$('canvas',d);canvas.width=1000;canvas.height=Math.round(1000/ratio);const ctx=canvas.getContext('2d');let zoom=1,ox=0,oy=0;const base=Math.max(canvas.width/image.width,canvas.height/image.height);
    const draw=()=>{const w=image.width*base*zoom,h=image.height*base*zoom;ox=Math.max(-(w-canvas.width)/2,Math.min((w-canvas.width)/2,ox));oy=Math.max(-(h-canvas.height)/2,Math.min((h-canvas.height)/2,oy));ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,(canvas.width-w)/2+ox,(canvas.height-h)/2+oy,w,h);};draw();
    $('#zoom',d).oninput=ev=>{zoom=+ev.target.value;draw();};const pointers=new Map();let distance=0;
    canvas.onpointerdown=ev=>{canvas.setPointerCapture(ev.pointerId);pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});distance=0;};canvas.onpointermove=ev=>{if(!pointers.has(ev.pointerId))return;const previous=pointers.get(ev.pointerId);pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});if(pointers.size===1){const scale=canvas.width/canvas.getBoundingClientRect().width;ox+=(ev.clientX-previous.x)*scale;oy+=(ev.clientY-previous.y)*scale;}else{const [p,q]=[...pointers.values()];const next=Math.hypot(p.x-q.x,p.y-q.y);if(distance){zoom=Math.max(1,Math.min(4,zoom*next/distance));$('#zoom',d).value=zoom;}distance=next;}draw();};canvas.onpointerup=canvas.onpointercancel=ev=>{pointers.delete(ev.pointerId);distance=0;};
    bind(d,'cancel',()=>d.close());bind(d,'use',()=>{callback(canvas.toDataURL('image/jpeg',.88));d.close();});
  }catch(e){toast(e.message);}
}
function cardPalette(){
 return COLORS.map((base,i)=>{
  const value=state.cardColors?.[i];
  return /^#[a-f0-9]{6}$/i.test(value)?value:base
 })
}
function cardTone(style){return cardPalette()[style.theme]||cardPalette()[0]}
function paleInk(style){
 const hex=cardTone(style);
 const [r,g,b]=hex.slice(1).match(/../g).map(x=>Math.pow((parseInt(x,16)/255+.055)/1.055,2.4));
 return .2126*r+.7152*g+.0722*b<.18
}
function editCardPalette(after){
 const colors=cardPalette(),d=sheet('纪念日卡片配色','<section class="toneShelf"></section><p class=help>只跟随你的账号。使用这些底色的卡片会一起更新。</p>',button('恢复默认','reset')+button('保存配色','save','primary'));
 const box=$('.toneShelf',d);
 function draw(){
  box.innerHTML=colors.map((c,i)=>button('<i style="background:'+c+'"></i><span>'+THEMES[i]+'<small>'+c.toUpperCase()+'</small></span>','tint'+i,'toneSlot')).join('');
  colors.forEach((c,i)=>bind(box,'tint'+i,()=>colorEditor(THEMES[i],c,(hex,child)=>{colors[i]=hex;child.close();draw()},'使用此色',COLORS.map((color,n)=>({color,name:THEMES[n]})))))
 }
 draw();bind(d,'reset',()=>{colors.splice(0,colors.length,...COLORS);draw()});
 bind(d,'save',()=>act(v=>{v.cardColors=colors.slice()},()=>{d.close();after?.();if(page==='settings')render();toast('卡片配色已保存')},false))
}
function styleControls(container,style,ratio,changed){
  const draw=()=>{container.innerHTML=`<h3 class="sheet-title">卡片排版</h3><div class="option-grid">${['心动横排','居中纪念','手帐票根'].map((name,i)=>`<button type="button" data-layout="${i}" class="${(+style.layout||0)===i?'selected':''}">${name}</button>`).join('')}</div><h3 class="sheet-title">可爱的表情</h3><div class="option-grid">${button('虎羊抱心','couple')}${button('小老虎','tiger')}${button('小羊','lamb')}</div><div style="margin-top:7px">${button('不显示表情','none','full')}</div><section data-image-controls></section>`;
    scenePicker($('[data-image-controls]',container),style,changed,ratio,true);container.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{style.layout=+b.dataset.layout;changed();draw();});for(const who of ['couple','none'])bind(container,who,()=>{style.sticker=who;changed();draw();});for(const who of ['tiger','lamb'])bind(container,who,()=>chooseMood(who==='tiger',(style.sticker?.startsWith('pair:')?15+(Math.max(1,Math.min(4,style.stickerVariant||1))-1)*6:0)+ +(style.sticker?.split(':')[1]||0),(tiger,mood)=>{style.sticker=mood>=15?'pair:'+((mood-15)%6):`${tiger?'tiger':'lamb'}:${mood}`;style.stickerVariant=mood>=15?Math.floor((mood-15)/6)+1:1;changed();draw();}));
  };draw();
}
function editStyle(e){const style=clone(e.cardStyle||{}),d=sheet('定制纪念日卡片','<p class="help">首页与开启同步的纪念卡会一起更新。</p><div id="style-preview"></div><div id="style-controls"></div>',`${button('取消','cancel')}${button('保存卡片样式','save','primary')}`);d.classList.add('card-editor');const dock=document.createElement('div');dock.className='style-preview-dock';dock.append($('#style-preview',d));d.querySelector('form').insertBefore(dock,d.querySelector('.modal-body'));const draw=()=>$('#style-preview',d).innerHTML=card(e,style);draw();styleControls($('#style-controls',d),style,5/3,draw);bind(d,'cancel',()=>d.close());bind(d,'save',()=>act(s=>{const current=s.events.find(x=>x.id===e.id);if(!current)throw Error('这个日子已删除');current.cardStyle=style;},()=>{d.close();render();toast('纪念日卡片已更新');}));}
function resolveStyle(config,e){return config.sync?e?.cardStyle||{}:config.ownStyle||config;}
function renderCards(){
  const main=$('#main');if(!state.events.length){main.innerHTML=`<div class="empty"><img src="./assets/couple.png" alt="虎羊抱心"><h3>先收藏一个特别的日子吧</h3><p>给纪念日换上喜欢的底色、表情或照片。</p>${button('＋ 添加纪念日','new-event','primary full')}</div>`;bind(main,'cards',()=>{page='cards';render()});bind(main,'new-event',()=>editEvent());return;}
  let config=clone(state.widgetDefault||{sync:true}),square=false;if(!state.events.some(e=>e.id===config.event))config.event=featured().id;
  main.innerHTML=`<div class="grid2">${button('横幅纪念卡','wide','selected')}${button('方形纪念卡','square')}</div><div class="preview-wrap" style="margin-top:16px" id="card-preview"></div><div class="panel">${field('选择日子',`<select id="card-event">${state.events.map(e=>`<option value="${esc(e.id)}" ${e.id===config.event?'selected':''}>${esc(e.title)}</option>`).join('')}</select>`)}${toggle('与纪念日卡片同步','sync',config.sync)}<div id="card-controls"></div>${button('保存纪念卡设置','save-card','primary full')}</div><div class="panel stack"><h3>把喜欢的日子留在身边</h3>${button('保存 / 分享这张纪念卡','share-card')}${button('添加到 iPhone 主屏幕 · 使用帮助','install-help')}<p class="help">纪念卡可以保存为图片或用作壁纸。网页版无法提供 iPhone 原生桌面小组件；图中的天数是导出时的快照。</p></div>`;
  if(window.LoveNative){let box=main.querySelector('[data-act="install-help"]').parentElement;box.innerHTML=button('添加到安卓桌面','pin','full');bind(box,'pin',()=>LoveNative.pin(!square))}
  const event=()=>state.events.find(e=>e.id===config.event),draw=()=>$('#card-preview').innerHTML=card(event(),resolveStyle(config,event()),square),controls=()=>{const target=$('#card-controls');if(config.sync){target.innerHTML=`<p class="help">正在跟随这个纪念日的卡片样式。</p>${button('定制这张纪念日卡片','edit-linked','full')}`;bind(target,'edit-linked',()=>editStyle(event()));}else{config.ownStyle||=clone(event()?.cardStyle||{});styleControls(target,config.ownStyle,square?1:2,draw);}};
  $('#card-event').onchange=ev=>{config.event=ev.target.value;draw();controls();};$('[name=sync]').onchange=ev=>{if(!ev.target.checked&&!config.ownStyle)config.ownStyle=clone(resolveStyle(config,event()));config.sync=ev.target.checked;draw();controls();};bind(main,'wide',()=>{square=false;$('[data-act=wide]').classList.add('selected');$('[data-act=square]').classList.remove('selected');draw();controls();});bind(main,'square',()=>{square=true;$('[data-act=square]').classList.add('selected');$('[data-act=wide]').classList.remove('selected');draw();controls();});bind(main,'save-card',()=>act(s=>s.widgetDefault=config,()=>toast('纪念卡设置已保存')));bind(main,'share-card',()=>exportCard(event(),resolveStyle(config,event()),square));bind(main,'install-help',installHelp);draw();controls();
}
async function exportCard(e,style,square){style=withScene(style);
  try{const c=document.createElement('canvas');c.width=1200;c.height=square?1200:650;const ctx=c.getContext('2d');ctx.fillStyle=cardTone(style);ctx.fillRect(0,0,c.width,c.height);
    if(style.photo){const im=coverPhoto(await loadImage(style.photo),c.width,c.height,style.blur||0);ctx.drawImage(im,0,0,c.width,c.height);ctx.fillStyle=`rgba(0,0,0,${(style.shade||40)/100})`;ctx.fillRect(0,0,c.width,c.height);}const color=style.photo||paleInk(style)?'#ffffff':'#251c22',center=+style.layout===1;ctx.fillStyle=color;ctx.textAlign=center?'center':'left';const x=center?600:90,y=square?220:160;ctx.font='38px -apple-system, sans-serif';ctx.fillText(e.title,x,y,center?1050:750);ctx.font=`${+style.layout===2?'normal':'500'} 160px ${+style.layout===2?'Georgia':'sans-serif'}`;ctx.fillText(''+count(e).n,x,y+195,center?1050:750);ctx.font='28px sans-serif';ctx.fillText(dateLabel(e)+'  '+count(e).unit,x,y+260,center?1050:720);ctx.font='21px sans-serif';ctx.fillText('ZYW ♥ CSX / LOVE NOTES',x,center?y+320:c.height-70,center?1050:700);const src=sticker(style);if(src){const im=await loadImage(src),boxW=center?320:350,boxH=center?300:340,scale=Math.min(boxW/im.width,boxH/im.height);ctx.drawImage(im,center?600-im.width*scale/2:810,center?c.height-boxH-25:200,im.width*scale,im.height*scale);}if(+style.layout===2){ctx.strokeStyle=style.photo?'#fff9':'#b69b8a';ctx.setLineDash([7,10]);ctx.beginPath();ctx.moveTo(40,35);ctx.lineTo(40,c.height-35);ctx.stroke();}
    const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));const file=new File([blob],'我们的纪念卡.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'我们的纪念卡'});return;}catch(err){if(err.name==='AbortError')return;}}download(blob,file.name);toast('纪念卡已生成，可保存到照片或设为壁纸');
  }catch(err){toast('纪念卡生成失败：'+err.message);}
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function installHelp(){const standalone=matchMedia('(display-mode:standalone)').matches||navigator.standalone;const d=sheet('把恋爱手记放在主屏幕',`<div class="status">${standalone?'✓ 已从主屏幕打开':'当前在浏览器中打开'}<br>${navigator.onLine?'已联网':'当前离线'} · ${navigator.serviceWorker.controller?'离线程序已就绪':'首次打开请联网等待离线程序准备'}</div><ol class="install-help"><li>在 iPhone 的 <strong>Safari</strong> 打开本站。</li><li>轻点分享按钮，选择“添加到主屏幕”；如有“作为网页 App 打开”，请开启。</li><li>确认添加后，从桌面的爱心图标打开。</li></ol><p class="help">首次打开需联网，离线程序就绪后可在断网时记日子和日记。Safari 与主屏幕版可能使用独立存储，建议安装后再正式记录；切换前可导出备份。</p><p class="help">iPhone 桌面小组件需原生 App；提醒请在设置中导出日历。系统清理网站数据、移除网页 App 或更换手机可能丢失记录，请定期备份。</p><p class="help">iPhone 图标固定使用“心里的虎羊”。已安装的桌面图标不保证随程序自动刷新；换图标前先导出备份，再从 Safari 添加新的网页 App，确认数据已恢复后再处理旧入口。</p>${installPrompt?button('安装到这台设备','install','primary full'):''}`);bind(d,'install',async()=>{await installPrompt.prompt();installPrompt=null;d.close();});}
function renderSettings(){const main=$('#main');main.innerHTML=`<div class="install"><strong>只属于这台手机的小世界</strong><br>纪念日与本地旧日记保存在本机。登录后的云端日记经权限校验后同步到坚果云；共享本双方可见，私人日记不分享给另一应用账号。</div><div class="panel"><div class="row"><img src="./assets/tiger-lamb-heart-180.png" alt="心里的虎羊软件图标" width="88" height="88" style="border-radius:20px"><div><h3>软件图标 · 心里的虎羊</h3><p class="help">iPhone 版固定使用这张图标。</p></div></div><p class="help">功能更新无需重新添加到主屏幕。若桌面仍显示旧图标，请先导出备份，再用 Safari 重新添加网页 App，确认记录恢复后再移除旧入口。</p></div><div class="panel"><h3>外观与称呼</h3>${field('外观',`<select id="appearance"><option value="system">跟随系统</option><option value="light">浅色 · 奶油日光</option><option value="dark">深色 · 玫瑰夜色</option></select>`)}${field('纪念日详情样式',`<select id="anniversary-detail-style"><option value="card">卡片模式</option><option value="default">文字模式</option></select>`)}<p class="help">仅改变详情页；首页与列表仍显示天数。轻点详情卡片或数字切换计数方式。</p>${field('通知里怎么称呼对方',`<input id="names" maxlength="20" placeholder="宝宝" value="${esc(state.partnerName||'宝宝')}">`)}${button('保存称呼','save-names','full')}</div><div class="panel stack"><h3>让重要的日子，不被错过</h3><p class="help">已设好 <span data-reminder-count>…</span> 个未来日期（未来 10 年内）。纯 GitHub Pages 不能在关闭网页后自行定时推送。将提醒导入 iPhone 日历，由系统执行当天与提前 3 天的提醒；需允许日历通知。</p>${button('导出 iPhone 日历提醒（.ics）','calendar','primary full')}${button('里程管理 · 常用默认项','milestones')}<p class="help">导出后在“文件”中打开 .ics，添加到单独的“恋爱手记”日历。若当前 iOS 仅预览文件，可用日历账户的导入功能，或把文件在电脑日历中导入后同步到手机。修改或删除日期后需删除旧日历项目再重新导入。生日与年度日期导出未来 10 年；2 月 29 日在平年按 2 月 28 日。</p></div><div class="panel stack"><h3>给回忆一份备份</h3><p class="help">完整备份包含纪念日、心情和照片。可导入本 PWA 的 JSON 备份，也可导入安卓版导出的 ZIP。PWA 备份尚不能直接导回安卓 App。</p>${button('导出本地完整备份','backup','primary full')}${button('从备份恢复 · JSON / Android ZIP','restore')}<p class="help">恢复将替换本机现有记录，建议先导出一份。</p></div><div class="panel stack"><h3>安装与离线</h3>${button('添加到主屏幕 · 安装帮助','install-help')}${button('检查程序更新','update')}${button('申请持久保存本机数据','persist')}<p class="help">系统是否持久保留由浏览器决定，不能代替备份。更新程序不会主动清空数据。</p></div><p class="footer-quote">ZYW<span class="heart">♥</span>CSX的恋爱手记 · PWA 2.1.7<br>愿每一个普通日子，都有被爱的证据。</p>`;
  if(workspaceHistory().length){const panel=document.createElement('section');panel.className='panel stack';panel.innerHTML='<h3>本机恢复记录</h3><p class="help">当前使用恢复后的手记。恢复前的本机资料仍保留，切换只用于核对或导出，不会自动合并两边内容。</p>'+button('查看恢复前的本机资料','previous-workspace');main.append(panel);bind(panel,'previous-workspace',()=>confirmAction('切换查看恢复前的资料？','两边数据均保留，不会自动合并。若旧资料仍不可读取，可在恢复页返回上次打开的手记。',previousWorkspace));}
  $('#anniversary-detail-style').value=state.anniversaryDetailStyle||'card';$('#anniversary-detail-style').onchange=ev=>act(s=>s.anniversaryDetailStyle=ev.target.value,()=>toast('详情样式已保存'),false);
  $('#appearance').value=state.appearance||'system';$('#appearance').onchange=ev=>act(s=>s.appearance=ev.target.value,render,false);bind(main,'save-names',()=>!me()?toast('请先登录账号'):act(s=>s.partnerName=$('#names').value.trim()||'宝宝',()=>{$('#names').value=state.partnerName;toast('已经记住啦')},false));bind(main,'install-help',installHelp);bind(main,'calendar',()=>{if(!r.length)return toast('请先编辑一个日子，开启日期或里程碑提醒');download(new Blob([calendar(state)],{type:'text/calendar;charset=utf-8'}),'恋爱手记提醒.ics');toast('日历文件已生成，请打开后导入系统日历');});bind(main,'backup',()=>{download(new Blob([JSON.stringify({format:'lovenotes-pwa',version:1,exported:new Date().toISOString(),data:state},null,2)],{type:'application/json'}),`恋爱手记备份-${today()}.json`);toast('请妥善保存备份，其中包含照片和日记');});bind(main,'restore',importBackup);bind(main,'milestones',manageDefaults);bind(main,'persist',async()=>{try{toast(await navigator.storage?.persist?.()?'已获得本机持久保存许可，仍建议定期备份':'浏览器暂未允许持久保存，请定期导出备份');}catch{toast('当前浏览器不提供持久保存，请定期备份');}});bind(main,'update',checkUpdate);
}
function manageDefaults(){const library=clone(state.milestoneLibrary||DEFAULTS),draft={milestoneOptions:library.map(o=>({unit:o.unit,value:o.value,enabled:!!o.pinned}))};const d=sheet('管理常用里程','<p class="help">开关决定是否作为新日子的默认项。删除或关闭不会改写已有日子的提醒。</p><div id="default-editor"></div>',`${button('取消','cancel')}${button('保存默认项','save','primary')}`);milestoneEditor($('#default-editor',d),draft,library);bind(d,'cancel',()=>d.close());bind(d,'save',()=>act(s=>s.milestoneLibrary=draft.milestoneOptions.map(o=>({unit:o.unit,value:o.value,pinned:o.enabled})),()=>{d.close();render();toast('常用默认项已保存');}));
  // In the global library the switch itself is the default flag; no redundant star button.
  const style=document.createElement('style');style.textContent='#default-editor [data-pin]{display:none}';d.append(style);
}
async function importBackup(){
  try{const file=await chooseFile('.json,.zip,application/json,application/zip');if(!file)return;if(file.size>80*1024*1024)throw Error('备份超过 80 MB，请在安卓版减少照片后重试');let next;
    if(file.name.toLowerCase().endsWith('.zip')){
      if(!window.fflate)await loadLibrary('./vendor/fflate.js');const bytes=new Uint8Array(await file.arrayBuffer());let total=0;
      const files=fflate.unzipSync(bytes,{filter:entry=>{total+=entry.originalSize;if(total>110*1024*1024||entry.originalSize>25*1024*1024)throw Error('解压后的备份过大');if(!/^memory\.json$|^photo_[a-fA-F0-9-]{36}\.jpg$/.test(entry.name))throw Error('备份内含不支持的文件');return true;}});
      if(!files['memory.json'])throw Error('没有找到手记数据');const envelope=JSON.parse(fflate.strFromU8(files['memory.json']));if(envelope.format!=='tiger-lamb-backup'||envelope.version!==1)throw Error('不是安卓版手记备份');next=envelope.data;const photos={};for(const [name,data]of Object.entries(files))if(name!=='memory.json'){let binary='';for(let i=0;i<data.length;i+=32768)binary+=String.fromCharCode(...data.subarray(i,i+32768));photos[name]='data:image/jpeg;base64,'+btoa(binary);}const remap=(v,depth=0)=>{if(depth>20)throw Error('备份结构过深');if(Array.isArray(v))return v.map(x=>remap(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,remap(x,depth+1)]));if(typeof v==='string'&&/^photo_.*\.jpg$/.test(v)){if(!photos[v])throw Error('备份缺少照片');return photos[v];}return v;};next=remap(next);
    }else{const envelope=JSON.parse(await file.text());if(envelope.format!=='lovenotes-pwa'||envelope.version!==1)throw Error('不是本应用的 JSON 备份');next=envelope.data;}
    validate(next);for(const e of next.events)prepare(e,next.milestoneLibrary||DEFAULTS);next.appearance||='system';next.milestoneLibrary||=clone(DEFAULTS);
    confirmAction('恢复这份备份？',`包含 ${next.events.length} 个日子、${next.notes.length} 篇心情，将替换这台设备的现有记录。`,async()=>{await commit(next);render();toast('回忆都回来啦');});
  }catch(e){toast('未恢复：'+e.message);}
}
async function checkUpdate(){if(!registration)return toast('离线程序正在准备，请联网后再试');try{await registration.update();if(registration.waiting)showUpdate();else if(registration.installing){const worker=registration.installing;const ready=()=>{if(worker.state==='installed'&&registration.waiting)showUpdate();else if(worker.state==='redundant')toast('新版暂未下载完整，请保持联网后重试');};worker.addEventListener('statechange',ready);ready();toast('新版正在准备，下载完成后会提示更新');}else toast('已检查更新，当前没有待安装的新版');}catch{toast('暂时无法检查更新，请确认网络连接');}}
function showUpdate(){if(document.querySelector('[data-update-dialog]'))return;const d=sheet('有新版手记可以使用','<p>先保存正在编辑的内容，再更新程序。本机记录会保留。</p>',`${button('稍后','later')}${button('立即更新','update-now','primary')}`);d.dataset.updateDialog='true';bind(d,'later',()=>d.close());bind(d,'update-now',()=>{refreshOnUpdate=true;registration.waiting?.postMessage('ACTIVATE_UPDATE');d.close();});}
async function prepareOffline(){if(window.LoveNative)return;
  if(registration)return;
    if('serviceWorker'in navigator){navigator.serviceWorker.addEventListener('message',ev=>{if(ev.data?.type==='SHARED_CHANGED'&&ev.data.recipient===cloud?.session?.user.id){armLiveSync(true,true);pullPair(true,true);}if(cloudUi&&cloud?.session&&['OPEN_TARGET','OPEN_DUO','OPEN_SHARED'].includes(ev.data?.type)){
 const target=ev.data.target||(ev.data.type==='OPEN_DUO'?'moods':'shared');
 if(!$('dialog[open]')){openTarget(target);render();scrollPage(0)}
 armLiveSync(true,true);pullPair(true,true);
}});const controlled=!!navigator.serviceWorker.controller;let refreshing=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(refreshing)return;if(controlled||refreshOnUpdate){refreshing=true;location.reload();}else toast('离线程序已准备好，可添加到主屏幕使用');});registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});cloud?.renewPush();if(registration.waiting&&controlled)showUpdate();registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&controlled)showUpdate();});});}
}
async function exportRecovery(){try{if(!storage)throw Error('浏览器数据库尚不可访问，请保留当前站点数据');const data=await storage.exportReadable();download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'本机恢复副本-'+today()+'.json');toast('已导出可读取内容；不含登录令牌，请妥善保存');}catch(e){toast(e.message);}}
function paintStorageNotice(){
  document.querySelector('.storage-notice')?.remove();if(!storage?.needsReview&&!storage?.warnings.length)return;
  const notice=document.createElement('aside');notice.className='storage-notice';notice.setAttribute('role','status');notice.innerHTML=storage.needsReview?`<strong>已从本机恢复副本读取</strong><p>原损坏记录仍保留。请先与正常设备核对并导出备份，保存和自动同步已暂停。</p><div>${button('导出可读取内容','export-readable')}${button('确认后恢复保存与同步','approve-recovery')}</div>`:`<strong>建议先导出本机备份</strong><p>${esc(storage.warnings[0])} 本地恢复副本不能替代云端同步或外部备份。</p>${button('导出可读取内容','export-readable')}`;
  $('#page-scroll')?.prepend(notice);bind(notice,'export-readable',exportRecovery);bind(notice,'approve-recovery',()=>confirmAction('确认恢复保存与同步？','请先核对手机上的记录并导出备份。本机恢复副本可能早于最后一次编辑；确认后重新允许保存与同步，不清除损坏的原记录。',async()=>{await storage.approveRecovery();paintStorageNotice();armLiveSync(true,true);toast('已恢复保存与同步');}));
}
function showStartupProblem(error){
  state=undefined;cloud=undefined;cloudUi=undefined;clearTimeout(liveTimer);
  const damaged=error instanceof LocalRecoveryError||error.name==='NotReadableError';
  $('#app').innerHTML=`<main class="startup-recovery"><h1>${damaged?'本机存储需要恢复':'暂时没有打开手记'}</h1><p>${esc(error.message||'读取暂未完成')}</p><p>${damaged?'已停止自动同步，不会把读取失败当作云端删除。请保留网站数据，先从正常设备导出完整备份。':'请保持联网后重试；无需先清除网站数据。'}</p><div class="stack">${button('重新读取','retry-start')}${storage?button('导出可读取的本地副本','export-readable'):''}${damaged?button('保留原资料，从云端恢复','fresh-cloud'):''}${workspaceHistory().length?button('返回上次打开的手记','previous-workspace'):''}${button('检查程序更新','update-start')}</div><p class="help">恢复导出仅包含仍可读取的部分，不含登录令牌，不能保证补回已经丢失的文件。不要将不完整副本直接替换正常设备的数据。</p></main>`;
  bind(document,'retry-start',()=>location.reload());bind(document,'export-readable',exportRecovery);bind(document,'update-start',async()=>{try{await prepareOffline();await checkUpdate();}catch(e){toast('更新暂未完成，请确认网络连接');}});
  bind(document,'fresh-cloud',()=>confirmAction('保留原资料并重新登录恢复？','将建立独立的本机恢复空间，原资料保留。重新登录后可下载已上传的内容；未上传的旧纪录或待发内容不会自动合并，也不能保证找回。建议先导出可读取部分及手机完整备份。',freshCloudRecovery));bind(document,'previous-workspace',previousWorkspace);
}
async function boot(){
  try{
 const catalog=loadEmojiCatalog().catch(()=>null);
 db=await openDb();
 rememberWorkspace(db.name).catch(()=>{});
 storage=new ResilientStorage(db);state=await readDb();state.events||=[];state.notes||=[];cloud=await new CloudJournal(db,updateCloudView).load();await nativeStart();await catalog;cloud.calendar=new CalendarSync(cloud,()=>state,async next=>{validate(next);const savedPage=page,saved=page==='home'?captureCalendarReading():{y:readingRoot()?.scrollTop||0};await commit(next);if(page!=='notes'&&page!=='map'&&page===savedPage){if(page==='home'){const sorting=$('#event-list.sorting');if(sorting)sorting.addEventListener('orderend',()=>{if(sorting.isConnected){const pos=readingRoot().scrollTop;renderHome();scrollPage(pos)}},{once:true});else{renderHome();restoreCalendarReading(saved);}}else{render();scrollPage(saved.y);}}});cloudUi=cloudInterface({cloud,mediaAttr,refreshAll,accountChanged:()=>{render();pullPair(true,true)},avatar,foldAll:()=>!!state.journalCollapsed,collapseAll:collapseNotes,captureReading,restoreReading,scrollTop:()=>readingRoot()?.scrollTop||0,scrollTo:scrollPage,sheet,button,field,esc,pet,MOODS,chooseMood,chooseFile,imageFromFile,originalFile,addJournalPhotos,gallery:(photos,index)=>openPhotoGallery(sheet,photos,index),toast,today,localNotes:()=>state.notes,refresh:refreshNotes,confirm:confirmAction,exportCloud:data=>{download(new Blob([JSON.stringify({format:'lovenotes-cloud-readable-backup',version:1,data},null,2)],{type:'application/json'}),'云端日记缓存备份-'+today()+'.json');toast('备份包含私人内容，请妥善保存；不含登录令牌');}});watchedUser=cloud.session?.user.id;bindPersonalSettings();await jobs.load().catch(tip);if(me()){try{pair=await idbPair(me());if(pair?.prefs?.partnerName&&!state.partnerName)state.partnerName=pair.prefs.partnerName}catch{}}pullPair(true).catch(()=>{});const url=new URL(location.href);
 if(url.searchParams.has('target')||url.searchParams.has('shared')){
  if(cloud.session)openTarget(url.searchParams.get('target')||'shared');
  url.searchParams.delete('target');url.searchParams.delete('shared');history.replaceState(null,'',url);
 }
 render();installPullSync();prepareOffline().catch(()=>{});cloud.renewPush();armLiveSync(true,true);matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>applyTheme());

  }catch(e){showStartupProblem(e);}
}
window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();installPrompt=ev;});
const doubleTapWindow=270;
let dockTap=null,dockTimer;
mapGestures($('#app'));
const quietMotion=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
function resetDock(){clearTimeout(dockTimer);dockTap=null}
// Reserve a possible double tap on contact, before the click on finger release.
document.addEventListener('pointerdown',e=>{
 const key=e.target.closest('[data-page]')?.dataset.page;
 if(!key||!e.isPrimary||e.button!==0||key!==dockTap?.key||performance.now()-dockTap.at>=doubleTapWindow){
  resetDock();return
 }
 clearTimeout(dockTimer);
 dockTap.second=e.pointerId
},true);
document.addEventListener('pointercancel',e=>{if(dockTap?.second===e.pointerId)resetDock()},true);
document.addEventListener('pointerup',e=>{
 if(dockTap?.second!==e.pointerId)return;
 const held=dockTap;
 // A release outside the button can end without a click.
 dockTimer=setTimeout(()=>{if(dockTap===held)resetDock()},450)
},true);
window.addEventListener('blur',resetDock);
function tapDock(key){
 const now=performance.now(),same=page===key;
 const twice=same&&dockTap?.key===key&&(dockTap.second!=null||now-dockTap.at<doubleTapWindow);
 resetDock();
 if(twice){
  if(key==='notes')collapseNotes();
  readingRoot().scrollTo({top:0,behavior:quietMotion()?'instant':'smooth'})
 }else{
  dockTap={key,at:now};
  if(!same){
   if(key==='notes'){extra='';cloudUi?.openShared()}
   if(key==='map'){mapMode=0;views[0]=null}
   page=key;render();scrollPage(0);
   if(me())pullPair()
  }else if(key==='map'){
   const from=mapMode;
   dockTimer=setTimeout(()=>{
    if(page==='map'&&from===mapMode&&!$('dialog[open]'))switchMap(1-from)
   },doubleTapWindow)
  }
 }
 const icon=$('nav [data-page="'+key+'"] svg');
 if(icon&&!quietMotion()){
  icon.getAnimations().forEach(a=>a.cancel());
  icon.animate([{transform:'scale(.86)'},{transform:'translateY('+(twice?-6:-3)+'px) scale(1.12)',offset:.4},{transform:'none'}],{duration:twice?420:310,easing:'ease-out'})
 }
 armLiveSync(!same,true)
}
document.addEventListener('visibilitychange',()=>{repairViewport();if(document.visibilityState==='visible'){cloud?.renewPush();if(cloudDirty&&!document.querySelector('dialog[open]')){cloudDirty=false;refreshNotes();}armLiveSync(true,true);}else{resetDock();touchReading=false;clearTimeout(liveTimer);}});
document.addEventListener('focusout',()=>{if(cloudDirty){clearTimeout(cloudRefreshTimer);cloudRefreshTimer=setTimeout(flushCloudView,280);}});
document.addEventListener('close',()=>{repairViewport();if(cloudDirty)setTimeout(()=>{if(!document.querySelector('dialog[open]')){cloudDirty=false;refreshNotes();}},100);},true);
let shownDay=today();setInterval(()=>{if(state&&document.visibilityState==='visible'&&shownDay!==today()&&!document.querySelector('dialog[open]')){if(!selectedMoodDate||selectedMoodDate===shownDay){month=new Date();selectedMoodDate=''}shownDay=today();if(page==='notes')refreshNotes();else{const saved=captureReading();render();restoreReading(saved);}}},30000);
window.addEventListener('online',()=>{cloud?.renewPush(true);reconnect();});window.addEventListener('offline',()=>clearTimeout(liveTimer));window.addEventListener('pageshow',()=>{repairViewport();armLiveSync(true,true);});
document.addEventListener('pointerdown',()=>storage?.requestPersistence(),{once:true});
let pair=null,extra='',previous='together',month=new Date(),geo,atlas,views=[],mapMode=0,albumFilter=0;
const people=['ZYW','CSX'],me=()=>cloud?.session?.user.username.toUpperCase(),mainEl=()=>$('#main'),tip=(s)=>toast(s.message||s);
const accents=[['莓果粉','#b95170'],['珊瑚橘','#bc5343'],['琥珀茶','#99602c'],['雾海蓝','#416ea4'],['鸢尾紫','#7558a3'],['桑葚红','#963f63'],['暮云灰','#59667d']];
// Bind the local defaults before the first cloud preference upload on a new account.
function bindPersonalSettings(){
 const id=cloud?.session?.user.id;
 if(!state)return;
 if(!id){delete state.cardColors;delete state.partnerName;delete state.partnerOwner;return}
 const owner=state.tagsOwner||state.calendarOwner||cloud.state.calendar?.user;
 if(owner&&owner!==id){
  state.localTagSets??={};
  state.localTagSets[owner]=state.customTags||[];
  state.customTags=state.localTagSets[id]||[];
  filter='全部'
 }
 if(state.partnerOwner!==id){
  delete state.cardColors;delete state.partnerName;
  state.partnerOwner=id;
 }
 state.tagsOwner=id;
 const old=localStorage.getItem('duoAccentOwner')||owner;
 if(old&&old!==id){
  localStorage.setItem('duoAccent:'+old,localStorage.getItem('duoAccent')||'');
  localStorage.setItem('duoAccent',localStorage.getItem('duoAccent:'+id)||'')
 }
 localStorage.setItem('duoAccentOwner',id);
 paintAccent()
}
function markAccent(){
 const value=localStorage.getItem('duoAccent')||accents[0][1];
 const input=$('#tint');if(input)input.value=value;
 document.querySelectorAll('[data-accent]').forEach(b=>{const pressed=String(value===b.dataset.accent);if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)});
}
function paintAccent(){
 markAccent();
 const style=document.documentElement.style,c=localStorage.getItem('duoAccent')||'';
 if(style.getPropertyValue('--accent')===c)return;
 if(/^#[a-f0-9]{6}$/i.test(c))style.setProperty('--accent',c);
 else style.removeProperty('--accent')
}
function avatar(u){u=String(u).toUpperCase();const pending=u===me()&&queued('avatar').at(-1);const src=pending?pending.action.src:pair?.avatars?.[u];return '<span class="avatar '+(u==='ZYW'?'blue':'rose')+'">'+(src?'<img alt="" src="'+esc(src)+'">':'')+'</span>'}
function fab(label,fn){installCompose(fn);let b=$('#journal-compose');b.setAttribute('aria-label',label);$('.compose-label',b).textContent=label}
function shell(){
 if(atlas){atlas.remove();atlas=null}
 const items=[['together','我们俩','home'],['home','纪念日','date'],['map','足迹图','map'],['notes','唠唠本','book']],title=page==='together'?(me()==='ZYW'?'CSX <span class="coupleHeart">♥</span> ZYW':'ZYW <span class="coupleHeart">♥</span> CSX'):items.find(x=>x[0]===page)?.[1]|| (page==='cards'?'纪念卡与小组件':'设置');
 $('#app').innerHTML='<header class="row app-header">'+(['settings','cards'].includes(page)?button(ic('left'),'back','plain'):'')+'<h1 class=grow>'+title+'</h1>'+button(ic(document.documentElement.dataset.theme==='dark'?'sun':'moon'),'theme','plain')+(page==='settings'?'':button(ic('settings'),'settings','plain'))+'</header><div id=page-scroll><main id=main></main></div><nav>'+items.map(([k,n,i])=>'<button data-page="'+k+'" class="'+(page===k||page==='cards'&&k==='home'?'active':'')+'">'+ic(i)+n+'</button>').join('')+'</nav>';
 $('#app').classList.toggle('footPage',page==='map');
 bind($('#app'),'back',()=>{page=page==='cards'?'home':previous;render()});
 bind($('#app'),'theme',()=>act(s=>s.appearance=document.documentElement.dataset.theme==='dark'?'light':'dark',render,false));
 for(const [k,n] of [['back','返回'],['theme','切换日夜'],['settings','设置与备份']])$('[data-act='+k+']')?.setAttribute('aria-label',n)
}
let tapAt=0,tapTitle;
document.addEventListener('click',e=>{let t=e.target.closest('.app-header h1,.modal-head h2');if(!t)return;let now=performance.now();if(tapTitle===t&&now-tapAt<500){(t.closest('dialog')?.querySelector('.modal-body')||readingRoot()).scrollTo({top:0,behavior:'smooth'});tapAt=0}else{tapAt=now;tapTitle=t}});
const accountId=()=>cloud?.session?.user?.id;
const localOps=new Set(['place','editPlace','comment','likePlace','mood','visit','travel','wish','avatar']);
const jobs=createOutbox(()=>db,accountId,async(a,id)=>{
 if(cloud.authRequired)throw Error('请登录');
 await packMedia(a);
 if(id!==accountId())throw Error('账号已切换');
 await duoRequest(a)
},job=>{
 if(job.error&&jobs.pending().includes(job))toast('有一条本地记录未同步，请在设置中处理');
 refreshLocal(job.action)
});
function queued(op){return jobs.pending().filter(j=>j.action.op===op)}
function refreshLocal(a){
 if(!state||!mainEl())return;
 if(a.code){atlas?.updateCities?.([a.code]);return}
 if(page==='map'&&!mapMode&&atlas?.updatePlaces){
  if(['place','editPlace','deletePlace','likePlace','comment','avatar'].includes(a.op))atlas.updatePlaces(localPlaces(),a.op==='avatar');
  return
 }
 if(page==='together'&&a.op==='mood'){
  const y=readingRoot().scrollTop;dashboard();scrollPage(y);return
 }
 if(page==='notes'&&extra==='album'&&a.op!=='avatar'){
  if(['place','editPlace','deletePlace'].includes(a.op))refreshNotes();
  return
 }
 if(page==='notes'&&extra==='wishes'&&!['wish','avatar'].includes(a.op))return;
 if(page==='settings'&&a.op!=='avatar')return;
 if(a.op==='avatar'||page==='notes'&&extra==='wishes'){
  const y=readingRoot().scrollTop;render();scrollPage(y)
 }
}
function localMood(date){
 const row={...pair?.moods?.[date]};
 for(const {action:a} of queued('mood'))if(a.date===date&&(!a.savedAt||!(row[me()]?.savedAt>a.savedAt)))row[me()]=a;
 return row
}
function localPlaces(){
 const list=[...(pair?.places||[])];
 for(const {action:a,created,error} of jobs.pending()){
  const i=list.findIndex(p=>p.id===a.id),old=list[i];
  if(a.op==='place'||a.op==='editPlace'){
   const item={owner:me(),createdAt:created,comments:[],...old,...a,id:a.id||a.operationId,pending:true,error};
   if(i<0)list.unshift(item);else list[i]=item;
  }else if(old&&a.op==='comment'){
   list[i]={...old,comments:[...old.comments,{owner:me(),text:a.text,pending:true}]}
  }else if(old&&a.op==='likePlace'){
   list[i]={...old};applyLike(list[i],me(),a)
  }
 }
 return list
}
function pendingPanel(){
 const list=jobs.pending().slice();
 const names={place:'新增足迹',editPlace:'编辑足迹',likePlace:'足迹点赞',comment:'足迹评论',visit:'城市打卡',travel:'同行确认',mood:'我的心情',avatar:'头像',wish:'心愿',prefs:'卡片配色'};
 const d=sheet('本机待同步',list.map(({action:a,error},i)=>'<section class="panel"><b>'+names[a.op]+'</b><p class="pendingCopy">'+esc([a.date,a.name,a.text].filter(Boolean).join(' · '))+'</p><small>'+esc(error||'联网后自动上传')+'</small>'+(a.photos?.length?button('查看照片','photos'+i,'plain'):'')+(error?button('移除此条','drop'+i,'plain'):'')+'</section>').join('')||'已经同步',button('关闭','back')+button('立即重试','retry','primary'));
 bind(d,'back',()=>d.close());
 bind(d,'retry',async()=>{d.close();jobs.flush();toast('正在检查待同步记录')});
 list.forEach((j,i)=>{
  bind(d,'photos'+i,()=>viewMedia(j.action.photos,0));
  bind(d,'drop'+i,()=>confirmAction('移除未同步记录？','只会移除这条本地更改，无法撤销。',async()=>{await jobs.remove(j);d.close();pendingPanel()}))
 })
}

let pairCheck=0,pairPending=null,pairFailures=0;
async function pullPair(redraw=true,force=false){
 if(!me()){pair=null;return}
 if(!navigator.onLine||cloud.authRequired)return;
 jobs.flush();
 if(pairPending?.user===me())return pairPending.promise;
 if(!force&&(pair||pairFailures)&&Date.now()-pairCheck<5000)return;
 const task={user:me(),promise:readPair(redraw)};pairPending=task;
 try{await task.promise}finally{if(pairPending===task)pairPending=null}
}
let pairQueue=Promise.resolve();
function duoRequest(action){
 const owner=me();
 if(action)action.operationId??=crypto.randomUUID();
 const perform=async()=>{
  if(!owner||me()!==owner)throw Error('账号已切换');
  const base=pair?.rev||0;
  let cursor=base,more=false,changes=[];
  do{
   const data=await cloud.request('/api/duo?'+(pair?.palette?.shared?'':'palette=1&')+'rev='+cursor,action?'POST':'GET',action);
   if(owner!==me())throw Error('账号已切换');
   action=undefined;
   if(!data.changes||data.rev<cursor||data.more&&data.rev===cursor)throw Error('同步服务版本不匹配');
   changes.push(...data.changes);cursor=data.rev;more=data.more
  }while(more);
  if(!changes.length&&pair)return {rev:cursor};
  const result={rev:cursor,partial:true};
  for(const {kind,id,item} of changes){
   if(kind==='prefs'){result.prefs=item;continue}
   if(kind==='places'||kind==='wishes'){
    const list=result[kind]??=[...(pair?.[kind]||[])];
    const pos=list.findIndex(x=>x.id===id);
    if(!item){if(pos>=0)list.splice(pos,1)}
    else if(pos>=0)list[pos]=item;else list.unshift(item);
   }else{
    result[kind]??={...pair?.[kind]};result[kind][id]=item
   }
  }
  if(result.places)result.places.sort((a,b)=>b.createdAt-a.createdAt);
  if(result.wishes)result.wishes.sort(wishOrder);
  if(!pair){for(const key of ['visits','moods','avatars'])result[key]??={};for(const key of ['places','wishes'])result[key]??=[]}
  const kinds=new Set(changes.map(x=>x.kind));
  if(result.places&&page==='notes'&&extra==='album'&&pair?.places){
   const previous=new Map(pair.places.map(p=>[p.id,p]));
   if(result.places.length===previous.size&&result.places.every(p=>{
    const old=previous.get(p.id);
    return old&&old.createdAt===p.createdAt&&old.photos.length===p.photos.length&&old.photos.every((src,i)=>src===p.photos[i])&&String(old.photoTimes)===String(p.photoTimes)
   }))kinds.delete('places')
  }
  if(owner===me()){
   const prefsChanged=await receive(result);
   if(!prefsChanged)kinds.delete('prefs')
  }
  return {rev:cursor,changed:true,kinds}
 };
 const run=pairQueue.then(perform,perform);pairQueue=run.catch(()=>{});return run
}
async function readPair(redraw){let id=me();try{
 const pending=localStorage.getItem(accentKey(id));
 if(pending!==null){
  localStorage.setItem('duoAccent',pending);paintAccent();
  flushAccent()
 }
 let v=await duoRequest();pairCheck=Date.now();pairFailures=0;if(id!==me())return;
 if(pair&&!pair.prefs&&!storage.needsReview&&!initializingPrefs.has(id)){
  initializingPrefs.add(id);
  const patch=Object.fromEntries(prefKeys.filter(k=>state[k]!=null).map(k=>[k,clone(state[k])]));
  patch.accent=localStorage.getItem('duoAccent')||'';
  try{patch.favorites=JSON.parse(localStorage.getItem('lovenotes-emoji-favorites-v1')||'[]')}catch{}
  syncPrefs(patch).finally(()=>initializingPrefs.delete(id))
 }
 if(!v.changed||!redraw||!needsPairRender(v.kinds))return;if(redraw&&!document.querySelector('dialog[open]')&&['together','notes','map','settings'].includes(page)){let y=readingRoot().scrollTop;render();scrollPage(y)}}catch(e){if(id!==me())return;pairCheck=Date.now();pairFailures++;if(redraw&&!pair&&pairFailures===1)tip(e)}}
setInterval(()=>{if(me()&&!document.hidden&&navigator.onLine&&!document.querySelector('dialog[open]')&&(!pairFailures||Date.now()-pairCheck>=Math.min(300000,20000*2**pairFailures)))pullPair()},45000);
function reconnect(){
 if(!cloud?.session||document.hidden||!navigator.onLine||cloud.authRequired)return;
 armLiveSync(true,true);
 pullPair(true);
}
window.addEventListener('focus',reconnect);
navigator.connection?.addEventListener?.('change',reconnect);
window.addEventListener('love-network-change',reconnect);
function needsPairRender(kinds){
 if(!kinds)return false;
 const any=(...types)=>types.some(t=>kinds.has(t));
 if(kinds.has('prefs'))return true;
 if(page==='map')return !mapMode&&!atlas?.updatePlaces&&any('places','avatars');
 if(page==='notes')return any('avatars')||extra==='wishes'&&any('wishes')||extra==='album'&&any('places');
 if(page==='settings')return any('avatars');
 return page==='together'&&any('avatars','moods')
}
async function send(a,d,{keepOpen=false,localCommit}={}){
 if(!me())return openLogin();
 if(d?.dataset.saving)return;
 const id=me();
 if(d){d.dataset.saving='yes';d.setAttribute('aria-busy','true')}
 try{
  if(localOps.has(a.op)){
   await jobs.add(a,localCommit);
   if(me()!==id)return;
   if(d&&!keepOpen){d.dataset.saved='yes';d.close()}
   refreshLocal(a);
   if(!navigator.onLine)toast('已存本机，联网后自动同步');
   return true
  }
  await packMedia(a);
  const result=await duoRequest(a);
  if(me()!==id)return;
  if(!keepOpen){if(d)d.dataset.saved='yes';d?.close()}
  if(needsPairRender(result.kinds)){let y=readingRoot().scrollTop;render();scrollPage(y)}
  return true
 }catch(e){
 if(!d?.open)return tip(e);
 let error=$('.sendFailure',d);if(!error){error=document.createElement('p');error.className='sendFailure';error.setAttribute('role','alert');$('.modal-body',d).append(error)}
 error.textContent=e.message||'未能保存，请重试';error.scrollIntoView({block:'nearest'})
}finally{if(d){delete d.dataset.saving;d.removeAttribute('aria-busy')}}}
function form(title,html,submit,label='保存'){let d=sheet(title,html,'<button type=button data-close>取消</button><button class=primary>'+label+'</button>');$('form',d).onsubmit=async e=>{e.preventDefault();let b=$('.modal-foot .primary',d);b.disabled=true;try{await submit(Object.fromEntries(new FormData(e.target)),d)}catch(e){tip(e)}finally{b.disabled=false}};return d}
function openLogin(){
 if(page!=='settings'){previous=page;page='settings';render();scrollPage(0)}
 cloudUi.login()
}
let selectedMoodDate='';
function moodExcerpt(text){
 const pieces=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(text):text;
 let cut=0,n=0;
 for(const part of pieces){
  if(n++===71)return text.slice(0,cut).replace(/\s+/gu,' ').trimEnd()+'…';
  cut+=(part.segment??part).length
 }
 return text
}
function dashboard(){
 let e=featured(),day=today(),year=month.getFullYear(),m=month.getMonth(),offset=(new Date(year,m,1).getDay()+6)%7,days=new Date(year,m+1,0).getDate(),moods={...pair?.moods};
 for(const {action:a} of queued('mood'))moods[a.date]=localMood(a.date);
 const prefix=year+'-'+String(m+1).padStart(2,'0')+'-';
 const selected=[selectedMoodDate,day].find(x=>x.startsWith(prefix))||prefix+'01';
 const editable=selected<=day&&Date.parse(day)-Date.parse(selected)<=259200000;
 const pending=queued('mood').some(j=>j.action.date===selected);
 const caption=selected===day?'今天':selected.slice(5).replace('-',' 月 ')+' 日';

 const emoji=(x,s)=>x?'<img width="'+s+'" height="'+s+'" src="'+pet(x.tiger,x.mood)+'" alt="'+esc(MOODS[x.mood])+'">':'';
 mainEl().innerHTML='<div data-act=hero class=homeHero>'+card(e,e?.cardStyle)+'</div>'+(!me()?button('前往设置登录','login','primary full'):'')+(selected!==day||pending?'<div class="row moodWhen between"><b>'+caption+(pending?' · 待同步':'')+'</b>'+(selected!==day?button('回到今天','moodToday','plain'):'')+'</div>':'')+'<div class=twins>'+people.map((u,i)=>{let x=moods[selected]?.[u];return '<button data-person="'+u+'"><span class=row>'+avatar(u)+u+(u===me()&&editable?'<small>编辑</small>':'')+'</span><span class="row between"><span><b>'+esc(x?MOODS[x.mood]:u===me()&&editable?'记心情':'待记录')+'</b><small>'+esc(x?.text&&x.text!==MOODS[x.mood]?x.text.slice(0,90):'')+'</small></span>'+emoji(x,53)+'</span></button>'}).join('')+'</div><section class="panel calendar"><div class="row between"><h3>心情日历</h3><div class=row>'+button(ic('left'),'prev','plain')+button(year+' 年 '+(m+1)+' 月','jumpMonth','plain')+button(ic('right'),'next','plain')+'</div></div><div class=days>'+[...'一二三四五六日'].map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat(offset)+Array.from({length:days},(_,i)=>{let date=year+'-'+String(m+1).padStart(2,'0')+'-'+String(i+1).padStart(2,'0');return '<button data-day="'+date+'" class="'+(date===selected?'now':'')+'" aria-pressed="'+(date===selected)+'"'+(date===day?' aria-current="date"':'')+'>'+(i+1)+'<span>'+people.map(u=>emoji(moods[date]?.[u],17)).join('')+'</span></button>'}).join('')+'</div></section>';
 setupHero(mainEl().querySelector('.homeHero'),e);bind(mainEl(),'login',openLogin);
 function select(date){
  const [y,mo]=date.split('-').map(Number);
  selectedMoodDate=date;month=new Date(y,mo-1,1);dashboard()
 }
 bind(mainEl(),'moodToday',()=>select(day));
 bind(mainEl(),'jumpMonth',()=>chooseDate(sheet,{value:selected,onPick:select}));
 for(const [a,n] of [['prev',-1],['next',1]])bind(mainEl(),a,()=>{selectedMoodDate='';month=new Date(year,m+n,1);dashboard()});
 mainEl().querySelectorAll('[data-day],[data-person]').forEach(b=>b.onclick=()=>{
  if(!me())return openLogin();
  if(b.dataset.day&&b.dataset.day!==selected)return select(b.dataset.day);
  if(b.dataset.person===me()&&editable)return editMood(selected);
  const d=sheet(selected,people.map(u=>{
   const x=moods[selected]?.[u],message=x?.text&&x.text!==MOODS[x.mood]?x.text:'';
   return '<section class="moodStory"><div class="row moodDetail dayMood">'+avatar(u)+'<b>'+u+'</b><div class=grow>'+esc(x?MOODS[x.mood]:'未记录')+'</div>'+emoji(x,53)+'</div>'+(message?'<p>'+esc(message)+'</p>'+button('展开全文','expand'+u,'plain'):'')+'</section>'
  }).join('')+(editable?button('记录我的心情','edit','full'):''));
  for(const el of d.querySelectorAll('.moodStory p')){
   const more=el.nextElementSibling;
   const full=el.textContent,short=moodExcerpt(full);
   more.hidden=short===full;
   el.textContent=short;more.setAttribute('aria-expanded','false');
   more.onclick=()=>{
    const open=el.classList.toggle('expanded');
    el.textContent=open?full:short;
    more.textContent=open?'收起':'展开全文';more.setAttribute('aria-expanded',open);
    if(!open)el.closest('.moodStory').scrollIntoView({block:'nearest'})
   }
  }
  bind(d,'edit',()=>{d.close();editMood(selected)})
 })
}
function editMood(date){
 if(date>today()||Date.parse(today())-Date.parse(date)>259200000)return toast('仅可记录今天和前三天的心情');
 let x=localMood(date)[me()]||{mood:0,tiger:me()==='ZYW',text:''},mood=x.mood,tiger=x.tiger;
 let d=form('我的心情 · '+date,button('','pick','full')+'<div class=quick>'+[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14].map(i=>button('<img src="'+pet(me()==='ZYW',i)+'">'+MOODS[i],'quick'+i,'plain')).join('')+'</div>'+field('今日想说','<textarea name=text rows=5 placeholder="比如，想抱抱你">'+esc(x.text===MOODS[x.mood]?'':x.text)+'</textarea>'),(v,d)=>send({op:'mood',date,mood,tiger,text:v.text.trim()||MOODS[mood]},d));
 const draw=()=>{$('[data-act=pick]',d).innerHTML='<img width=70 src="'+pet(tiger,mood)+'">'+MOODS[mood]+'  ▾'};draw();for(let i=0;i<15;i++)bind(d,'quick'+i,()=>{mood=i;tiger=me()==='ZYW';draw()});bind(d,'pick',()=>chooseMood(tiger,mood,(t,m)=>{tiger=t;mood=m;draw()}));
}
const mapSwatches=[['冰川蓝','#5589b9'],['暖蜂蜜','#e5b54e'],['玫瑰粉','#db7892'],['靛青','#596ab2'],['雾紫','#9584cb'],['杏橙','#db8853'],['孔雀青','#30889a']];
const mapNames=['ZYW','CSX','都去过','一起去过'];
function paletteData(){
 return pair?.palette?.shared||{version:0,slots:[...mapSwatches.slice(0,3),['同行','#8364bd'],...mapSwatches].map(([,color])=>({color}))}
}
function tripColors(){return paletteData().slots.slice(0,4).map(x=>x.color)}
function colorEditor(title,initial,apply,label='保存',presets=[],editable=false){
 const rows=['RGB','HSL'].map((group,j)=>'<section class=channels><strong>'+group+'</strong>'+(j?'<div class="hueLayout"><div class="hueDial" role="slider" aria-label="色相环" tabindex="0" aria-valuemin="0" aria-valuemax="360"><i></i><b></b></div><div>':'')+[...group].map((k,i)=>{
  const max=j?(i?100:360):255,unit=j?(i?'%':'°'):'';
  return '<label class=channel>'+k+'<input aria-label="'+k+' 滑杆" type=range min=0 max='+max+'><input aria-label="'+k+'" type=number inputmode=numeric min=0 max='+max+' required><small>'+unit+'</small></label>'
 }).join('')+(j?'</div></div>':'')+'</section>').join('');
 const name=editable?'<label>色名<input id=toneName maxlength=12 required value="'+esc(title)+'"></label>':'';
 const d=form(editable?'编辑色块':title,'<div class=colorLab><div class=colorSample></div><div class=colorCodes>'+name+'<label>HEX<input id=hex maxlength=7 autocomplete=off required pattern="#?[a-fA-F0-9]{6}"></label></div><div class="palette chooser">'+presets.map((x,i)=>button('','p'+i,'tone')).join('')+'</div>'+rows+'</div>',async()=>{
  const name=$('#toneName',d)?.value.trim();
  if(editable&&!name)return $('#toneName',d).focus();
  await apply(value,d,name)
 },label);
 const hex=$('#hex',d),channels=[...d.querySelectorAll('.channel')];
 let value,hsl=[0,0,0];
 function update(rgb,source,keepHsl=false){
  value='#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
  if(source!==hex)hex.value=value.toUpperCase();
  if(!keepHsl){
   const [r,g,b]=rgb.map(n=>n/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo,l=(hi+lo)/2;
   const h=delta?60*(hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta):hsl[0];
   hsl=[Math.round((h+360)%360)%360,delta?Math.round(100*delta/(1-Math.abs(2*l-1))):0,Math.round(l*100)]
  }
  const sample=$('.colorSample',d);
  sample.style.background=value;sample.textContent=value.toUpperCase();
  sample.style.color=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>150?'#191923':'white';
  const numbers=[...rgb,...hsl];
  const [h,s,l]=hsl;
  dial.style.setProperty('--angle',h+'deg');
  dial.style.setProperty('--tone',value);
  dial.setAttribute('aria-valuenow',h);
  dial.querySelector('b').textContent=h+'°';
  const gradients=rgb.map((_,i)=>[0,255].map(stop=>'rgb('+rgb.map((v,k)=>i===k?stop:v).join(',')+')').join(','));
  gradients.push('#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00',
    'hsl('+h+',0%,'+l+'%),hsl('+h+',100%,'+l+'%)',
    '#000,hsl('+h+','+s+'%,50%),#fff');
  channels.forEach((el,i)=>el.style.setProperty('--ramp','linear-gradient(90deg,'+gradients[i]+')'));
  channels.forEach((el,i)=>el.querySelectorAll('input').forEach(x=>{if(source!==x)x.value=numbers[i]}));
 }
 function set(color,source){update(color.match(/[a-f0-9]{2}/ig).map(n=>parseInt(n,16)),source)}
 hex.oninput=()=>{if(/^#?[a-f0-9]{6}$/i.test(hex.value))set(hex.value,hex)};
 channels.forEach((el,i)=>el.querySelectorAll('input').forEach(x=>x.oninput=()=>{
  if(!x.validity.valid||!x.value)return;
  if(i<3){const rgb=value.slice(1).match(/../g).map(n=>parseInt(n,16));rgb[i]=+x.value;return update(rgb,x)}
  hsl[i-3]=+x.value;
  const [h,s,light]=hsl,l=light/100,a=s/100*Math.min(l,1-l);
  update([0,8,4].map(n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))))}),x,true)
 }));
 const dial=$('.hueDial',d),hue=$('input[type=range]',channels[3]);
 function setHue(deg){hue.value=deg;hue.dispatchEvent(new Event('input'))}
 function turn(e){
  const r=dial.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
  if(Math.hypot(x,y)>r.width*.2)setHue(Math.round((Math.atan2(x,-y)*180/Math.PI+360)%360))
 }
 dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);turn(e)};
 dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))turn(e)};
 dial.onkeydown=e=>{
  const step={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key];
  if(step){e.preventDefault();setHue((hsl[0]+step*(e.shiftKey?10:1)+360)%360)}
 };
 presets.forEach(({color,name},i)=>{const b=$('[data-act=p'+i+']',d);b.style.setProperty("--swatch",color);b.title=b.ariaLabel=name||mapSwatches[i][0];b.onclick=()=>set(color)});
 set(initial)
}
async function editTripColors(check=true){
 if(!me())return openLogin();
 const user=me(),d=sheet('环游中国配色','<p class="help">正在读取共享配色…</p>');
 let shown;
 function refresh(){
  if(!d.open||user!==me()||d.dataset.saving)return;
  const current=pair?.palette?.shared;
  if(!current){
   $('.modal-body',d).innerHTML='<p class="help">共享配色未加载，请检查网络后重试。</p>'+button('重新加载','reload','full');
   bind(d,'reload',async()=>{await pullPair(false,true);refresh()});return
  }
  if(shown===current.version)return;
  shown=current.version;paintTripColors(d)
 }
 if(pair?.palette?.shared)refresh();
 if(check)await pullPair(false,!pair?.palette?.shared);
 refresh()
}
function paintTripColors(d){
 const {slots,version}=paletteData();
 const title=i=>i<4?mapNames[i]:slots[i].name||mapSwatches[i-4][0];
 const chip=(x,i)=>button('<i style="background:'+x.color+'">'+(x.owner?'<b>'+x.owner[0]+'</b>':'')+'</i><span>'+esc(title(i))+'</span>','shade'+i,'paint');
 const requests=slots.map((x,i)=>x.pending?'<article class=review><strong>'+esc(title(i))+' · '+(me()==='CSX'?'ZYW 申请修改':'等待 CSX 审核')+'</strong><div class=compare><span style="background:'+x.color+'"></span>→<span style="background:'+x.pending+'"></span></div><small>'+(x.pendingName?esc(x.pendingName)+' · ':'')+x.color+' → '+x.pending+'</small>'+(me()==='CSX'?'<div class="filters mapTabs">'+button('保留原色','no'+i)+button('通过','yes'+i,'primary')+'</div>':'')+'</article>':'').join('');
 $('.modal-body',d).innerHTML=requests+'<h3>地图颜色 · 双方共享</h3><div class=paintGrid>'+slots.slice(0,4).map(chip).join('')+'</div><h3>共享色板</h3><div class=paintGrid>'+slots.slice(4).map((x,i)=>chip(x,i+4)).join('')+'</div><p class=help>轻点色块修改 · 角标是最后修改人</p>';
 slots.forEach((x,index)=>{
  const request=me()==='ZYW'&&x.owner==='CSX';
  bind(d,'shade'+index,()=>colorEditor(title(index),x.color,async(color,editor,name)=>{
   if(color===x.color&&(index<4||name===title(index)))return editor.close();
   if(index<4&&tripColors().includes(color))return toast('四种地图颜色需要不同');
   await send({op:'palette',index,version,color,name},editor);
   if(!editor.open){d.close();editTripColors(false)}
  },request?'提交给 CSX 审核':'保存',index<4?slots.slice(4):[],index>=4));
  for(const approve of [true,false])bind(d,(approve?'yes':'no')+index,async()=>{
   await send({op:'review',approve,index,version},d);if(!d.open)editTripColors(false)
  })
 })
}
function editAvatar(){
  const portraits=Array.from({length:6},(_,i)=>'./assets/portrait'+i+'.jpg');
  const d=sheet('我的头像','<div class=avatarGrid>'+portraits.map((src,i)=>button('<img alt="头像 '+(i+1)+'" src="'+src+'">','a'+i,'plain')).join('')+'</div>'+button('上传并裁剪','upload','full')+button('使用纯色','clear','full'));
  bind(d,'clear',()=>send({op:'avatar',src:null},d));bind(d,'upload',()=>cropPhoto(1,src=>send({op:'avatar',src},d)));
  portraits.forEach((url,i)=>bind(d,'a'+i,async()=>{
   try{const result=await fetch(url);if(!result.ok)throw Error('头像加载失败');const src=await originalFile(await result.blob());await send({op:'avatar',src},d)}catch(e){tip(e)}
  }))
 }
function preferences(){
 const counter=$('[data-reminder-count]');
 if(counter){
  const countDates=()=>{if(counter.isConnected)counter.textContent=reminders(state).length};
  if(window.requestIdleCallback)requestIdleCallback(countDates,{timeout:650});
  else requestAnimationFrame(()=>setTimeout(countDates,0))
 }
 const m=mainEl();m.querySelector('.install')?.remove();m.querySelector('img[alt="心里的虎羊软件图标"]')?.closest('.panel')?.remove();
 m.insertAdjacentHTML('afterbegin','<section class=panel><div class="row between">'+(me()?button(avatar(me())+' '+me()+' · 头像','avatar','plain'):'未登录')+button(me()?'账号与同步':'账号与同步','account')+'</div><label class="row between">主题色<input type=color id=tint value="'+(localStorage.getItem('duoAccent')||'#b95170')+'"></label><div class="palette" role="group" aria-label="预设主题色">'+accents.map(([name,c])=>'<button type="button" data-accent="'+c+'" style="--swatch:'+c+'" aria-label="'+name+'" title="'+name+'"></button>').join('')+'</div><div class="settingsShortcuts">'+button('恢复主题色','reset','plain')+button('首页卡片装扮','style','plain')+button('纪念日标签','tags','plain')+'</div>'+button('<span>环游中国配色</span><span class="mapSample">'+tripColors().map(c=>'<i style="background:'+c+'"></i>').join('')+' ›</span>','tripColors','plain full row between')+'</section>');
 bind(m,'account',()=>me()&&!cloud.authRequired?cloudUi.menu():openLogin());bind(m,'style',()=>featured()?editStyle(featured()):editEvent());bind(m,'tags',()=>form('纪念日标签',field('新建或编辑纪念日时可选，用逗号分开','<input name=tags value="'+esc((state.customTags||[]).join('，'))+'">'),(v,d)=>act(s=>s.customTags=[...new Set(v.tags.split(/[,，]/).map(x=>x.trim()).filter(Boolean))],()=>{d.close();render()})));
 if(jobs.pending().length){
  m.firstElementChild.insertAdjacentHTML('beforeend',button('本机待同步 · '+jobs.pending().length+' ›','pendingJobs','full'));
  bind(m,'pendingJobs',pendingPanel)
 }
 $('[data-act=tripColors]',m).insertAdjacentHTML('afterend',button('<span>纪念日卡片配色</span><span class="mapSample">'+cardPalette().map(c=>'<i style="background:'+c+'"></i>').join('')+' ›</span>','cardColors','plain full row between'));
 bind(m,'cardColors',()=>editCardPalette());
 const format=()=>localStorage.getItem('footCoordinateFormat')==='decimal'?'小数度':'度分秒';
 $('[data-act=cardColors]',m).insertAdjacentHTML('afterend',button('<span>足迹坐标格式</span><span>'+format()+' ›</span>','footFormat','plain full row between'));
 bind(m,'footFormat',()=>{
  const d=sheet('足迹坐标格式','<div class="coordChoices">'+[['dms','度分秒','E 108°58′18.7″ · N 34°22′52.7″'],['decimal','小数度','E 108.97186° · N 34.38130°']].map(([k,t,example])=>button('<b>'+t+(format()===t?' ✓':'')+'</b><small>'+example+'</small>',k,format()===t?'selected':'')).join('')+'</div>');
  for(const k of ['dms','decimal'])bind(d,k,()=>{localStorage.setItem('footCoordinateFormat',k);d.close();$('[data-act=footFormat] span:last-child',m).textContent=format()+' ›'})
 });
 bind(m,'tripColors',()=>editTripColors());
 markAccent();
 m.querySelectorAll('[data-accent]').forEach(b=>b.onclick=()=>chooseAccent(b.dataset.accent));
 $('#tint').oninput=e=>chooseAccent(e.target.value);
 bind(m,'reset',()=>chooseAccent(''));
 bind(m,'avatar',editAvatar);
 if(window.LoveNative){
  let install=m.querySelector('[data-act=install-help]')?.closest('.panel');
  if(install){install.innerHTML=button('更换桌面图标','native-icons','full');bind(install,'native-icons',showIcons)}
  let v=m.querySelector('.footer-quote');if(v)v.innerHTML=v.innerHTML.replace('PWA 2.1.7','Android 2.1.7')
 }
}
function renderNotes(){
 let m=mainEl();m.journalOwner=accountId();m.albumUnchanged=null;const lastTab=tabPosition($('.duoTabs',m)),lastAlbum=tabPosition($('.albumTabs',m));if(!me())extra='';
 if(!extra){journalBase();let head=$('.journal-heading',m),bar=$('.journal-sticky',m);if(head&&bar)bar.prepend(head);if(!me()){$('.cloud-account',m)?.remove();return}$('.cloud-account',m)?.remove()}
 else{m.onclick=null;installCompose(null);m.innerHTML=''}
 let scope=extra||cloudUi.scope();
 m.insertAdjacentHTML('afterbegin','<div class="row between duoStatus">'+button(avatar(me())+' '+esc(me()),'account','plain')+'<small class="cloud-status grow">'+esc(cloud.status)+'</small>'+'</div><div class="filters duoTabs">'+[['shared','共享本'],['private','日记本'],['album','相册'],['wishes','心愿单']].map(([k,n])=>button(n,k,scope===k?'selected':'')).join('')+'</div>');
 const sections=['shared','private','album','wishes'],nav=$('.duoTabs',m);
 bind(m,'account',editAvatar);
 function switchNotes(k){
  if(!k||k===scope)return;
  extra=['album','wishes'].includes(k)?k:'';
  if(!extra)cloudUi.setScope(k);
  scrollPage(0);renderNotes();
  const step=sections.indexOf(k)-sections.indexOf(scope);

  slideIn($('.notePane',m),step)
 }
 for(const k of sections)bind(nav,k,()=>switchNotes(k));
 markTab(nav,lastTab);
 m.classList.add('notesSwipe');
 const reader=readingRoot();
 reader.classList.add('sectionReader');
 swipeSection(reader,(step,target)=>{
  if(scope==='wishes'&&!target.closest('.duoTabs,.duoStatus')){
   const next=wishFilter+step;
   if(next>=0){if(next<3)$('[data-act=wf'+next+']',m).click();return}
  }
  switchNotes(sections[sections.indexOf(scope)+step])
 });
 if(extra==='album'){
 function albumRows(){
 const rows=[];
 function collect(item,shared){
  (item.photos||[]).forEach((src,i)=>{
   const time=shared?item.date:(item.photoTimes?.[i]??item.createdAt);
   rows.push({src,at:time?new Date(time).getTime()||0:0})
  })
 }
 if(albumFilter!==2)cloud.list('shared').forEach(n=>collect(n,true));
 if(albumFilter!==1)localPlaces().forEach(n=>collect(n,false));
 rows.sort((x,y)=>y.at-x.at);
  return rows
 }
 const rows=albumRows();
 m.albumUnchanged=()=>{
  const current=albumRows();
  return rows.length===current.length&&rows.every((r,i)=>r.src===current[i].src&&Object.is(r.at,current[i].at))
 };
 const photos=rows.map(x=>x.src),groups=new Map();
 rows.forEach(({at,src},i)=>{
  const dt=new Date(at),title=at?dt.getFullYear()+' 年 '+(dt.getMonth()+1)+' 月':'时间未知';
  if(!groups.has(title))groups.set(title,[]);
  groups.get(title).push('<button type="button" class="footThumb" data-index="'+i+'"><img loading=lazy alt="照片 '+(i+1)+'" '+mediaAttr(src)+'></button>')
 });
 m.insertAdjacentHTML('beforeend','<div class="filters albumTabs">'+['全部','共享日记','足迹'].map((n,i)=>button(n,'src'+i,i===albumFilter?'selected':'')).join('')+'</div>'+Array.from(groups,([name,list])=>'<section class="albumMonth"><h3>'+name+' <small>（'+list.length+' 张）</small></h3><div class="footGrid">'+list.join('')+'</div></section>').join('')+(!photos.length?'<p class=help>这里会收集共享日记和足迹的照片。</p>':''));
 markTab($('.albumTabs',m),lastAlbum);
 for(let i=0;i<3;i++)bind(m,'src'+i,()=>{
  if(i===albumFilter)return;
  const step=i-albumFilter;albumFilter=i;renderNotes();slideIn($('.albumContents',m),step)
 });m.querySelectorAll('[data-index]').forEach(x=>x.onclick=()=>viewMedia(photos,+x.dataset.index))
 }
 if(extra==='wishes'){
 fab(wishDraft?'继续许愿':'许愿',openWish);
 drawWishes(m)
 }
 const pane=document.createElement('div');pane.className='notePane';
 while(nav.nextSibling)pane.append(nav.nextSibling);
 m.append(pane);
 const album=$('.albumTabs',pane);
 if(album){
  const contents=document.createElement('div');contents.className='albumContents';
  while(album.nextSibling)contents.append(album.nextSibling);
  pane.append(contents)
 }
}
let wishDraft='';
function openWish(){
 const owner=me();
 if(!owner)return openLogin();
 const d=form('一起许个愿','<textarea required maxlength="150" name="name" aria-label="心愿" placeholder="想和你一起…"></textarea>',async v=>{
  if(owner!==me()||!v.name.trim())return;
  input.readOnly=true;
  try{
   await send({op:'wish',name:v.name.trim()},d);
   if(d.dataset.saved&&owner===me())wishDraft=''
  }finally{input.readOnly=false}
 });
 d.classList.add('wishEditor');
 d.oncancel=e=>{if(d.dataset.saving)e.preventDefault()};
 d.addEventListener('click',e=>{if(d.dataset.saving)e.stopImmediatePropagation()},true);
 $('h2',d).insertAdjacentHTML('beforeend','<svg aria-hidden="true" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M12 4Q13 3 14 5L16 10 22 11Q24 11 22 13L18 17 19 23Q19 25 17 24L12 21 7 24Q5 25 5 23L6 17 2 13Q0 11 3 11L9 10Z" fill="currentColor" fill-opacity=".16"/><path d="M23 2v5m-2.5-2.5h5"/></svg>');
 const input=$('textarea',d),cancel=$('.modal-foot [data-close]',d);
 cancel.insertAdjacentHTML('afterend',button('暂存离开','stashWish'));
 const stash=$('[data-act=stashWish]',d),save=$('.modal-foot .primary',d);
 input.value=wishDraft;
 function update(){
  save.disabled=stash.disabled=!input.value.trim();
  if(owner===me())wishDraft=save.disabled?'':input.value
 }
 input.oninput=update;update();
 cancel.onclick=()=>{if(!d.dataset.saving){wishDraft='';d.close()}};
 stash.onclick=()=>{if(!d.dataset.saving){d.close();toast('已暂存，点「继续许愿」接着写')}};
 d.addEventListener('close',()=>{
  if(owner===me()&&page==='notes'&&extra==='wishes'&&!$('dialog.wishEditor[open]'))fab(wishDraft?'继续许愿':'许愿',openWish)
 },{once:true})
}
let cities=[],visits=[],features=[],cityAreas=[];

let sharedCities=false;
// Pending visits only affect presentation. The stored revision always belongs to the server.
function cityData(code){
 const v={...pair?.visits?.[code]},u=me();
 for(const {action:a} of jobs.pending()){
  if(!a.code||String(a.code)!==String(code))continue;
  if(a.remove){delete v[u];delete v.votes;continue}
  v[u]=[...(v[u]||[])];
  if(a.date&&!v[u].includes(a.date))v[u].push(a.date);
  if(a.op==='travel')v.votes={...v.votes,[u]:a.choice}
 }
 return v
}
function visitRow(f,i){
 const v=cityData(f.properties.adcode);
 return Object.assign(people.map(u=>v?.[u]),{i})
}
function travelState(i){
 const v=cityData(features[i].properties.adcode),votes=v?.votes||{};
 return !v?.ZYW||!v.CSX?'':votes.ZYW==='together'&&votes.CSX==='together'?'一起去过':!votes[me()]?'待确认':!votes[people.find(u=>u!==me())]?'等对方确认':'分别去过'
}
function cityLists(m){
 const states=cities.map((_,i)=>travelState(i));
 const pending=states.filter(s=>s==='待确认').length;
 const panel=$('#cityPanel',m);
 const signature=JSON.stringify([sharedCities,me(),...visits.map((v,i)=>[!!v[0],!!v[1],states[i]])]);
 if(panel.listSignature===signature)return;
 panel.listSignature=signature;
 const list=both=>{
  const indices=cities.map((_,i)=>i).filter(i=>both?states[i]:visits[i][people.indexOf(me())]);
  if(both)indices.sort((a,b)=>Number(states[b]==='待确认')-Number(states[a]==='待确认'));
  return '<div class="cityPane">'+(indices.map(i=>button(esc(cities[i])+'<small>'+states[i]+'</small>'+ic('right'),'city'+i,'duoLink')).join('')||'<p class=help>'+(both?'等我们一起点亮第一座城':'去地图上点亮第一座城吧')+'</p>')+'</div>'
 };
 panel.innerHTML='<div class="tripTabs">'+button('我的足迹','mine')+button('我们的足迹'+(pending?'<b class="countDot">'+pending+'</b>':''),'ours')+'</div><div class="tripViewport"><div class="tripTrack">'+list(false)+list(true)+'</div></div>';
 const view=$('.tripViewport',panel),track=$('.tripTrack',panel),tabs=$('.tripTabs',panel);
 let drag,block=0;
 function show(i){
  sharedCities=!!i;
  panel.listSignature=JSON.stringify([sharedCities,me(),...visits.map((v,k)=>[!!v[0],!!v[1],states[k]])]);
  tabs.style.setProperty('--side',i);
  track.style.transform='translateX('+(-100*i)+'%)';
  [...tabs.children].forEach((b,k)=>{
   b.setAttribute('aria-pressed',String(i===k));
   track.children[k].inert=i!==k;
   track.children[k].style.height=i===k?'auto':'0'
  })
 }
 panel.selectSide=show;
 show(Number(sharedCities));
 ['mine','ours'].forEach((key,i)=>bind(panel,key,()=>show(i)));
 panel.onclick=e=>{
  const action=e.target.closest('button')?.dataset.act;
  if(action?.startsWith('city')&&performance.now()>block)focusCity(+action.slice(4))
 };
 view.onpointerdown=e=>{
  if(e.isPrimary&&e.button===0)drag={x:e.clientX,y:e.clientY,t:performance.now(),start:Number(sharedCities)}
 };
 view.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
   if(Math.abs(dy)>=Math.abs(dx)){drag=null;return}
   drag.active=true;view.setPointerCapture(e.pointerId);track.style.transition='none';
   track.children[1-drag.start].style.height='auto'
  }
  const move=drag.start===0&&dx>0||drag.start===1&&dx<0?18*Math.tanh(dx/125):dx;
  track.style.transform='translateX('+(-drag.start*view.clientWidth+move)+'px)'
 };
 view.onpointerup=view.onpointercancel=e=>{
  if(!drag||!e.isPrimary)return;
  const {start,active,x,t}=drag;drag=null;
  if(!active)return;
  block=performance.now()+280;track.style.transition='';
  const dx=e.clientX-x,flip=e.type==='pointerup'&&(Math.abs(dx)>view.clientWidth*.21||Math.abs(dx)>25&&performance.now()-t<260);
  if(flip&&start===0&&dx>mainThreshold(view)){switchMap(0,1);return}
  show(flip?Number(dx<0):start)
 };
}
const libraries=new Map();
function loadLibrary(src){
 if(!libraries.has(src))libraries.set(src,new Promise((ok,fail)=>{
  const script=document.createElement('script');script.src=src;
  script.onload=ok;script.onerror=()=>{libraries.delete(src);script.remove();fail(Error('资源未加载，请联网后重试'))};
  document.head.append(script)
 }));
 return libraries.get(src)
}
async function mapLibraries(){
 await Promise.all(['leaf','gl'].map(n=>loadLibrary('./vendor/maps/'+n+'.js')));
 await loadLibrary('./vendor/maps/plugin.js')
}
let atlasContext,boundaries;
function loadBoundaries(){
 if(!boundaries)boundaries=Promise.all(['cities','context'].map(n=>
  fetch('./vendor/maps/'+n+'.json').then(r=>r.json()).catch(e=>{if(n==='cities')throw e;return null})
 )).then(([data,context])=>{
  features=data.features.filter(f=>f.properties.name);
  features.forEach((f,i)=>f.properties.i=i);
  cities=features.map(f=>f.properties.name);
  geo=data;atlasContext=context
 }).catch(e=>{boundaries=null;throw e});
 return boundaries
}
function mapBackdrop(map,data,dark){
 const names=[];
 for(const [name,z] of [['land',260],['borders',420]]){const pane=map.createPane(name);pane.style.zIndex=z;pane.style.pointerEvents='none'}
 const stroke=dark?'#717b91':'#9caaba';
 const bg=dark?'#292f3d':'#f6f7fa';
 map.getContainer().style.background=dark?'#192637':'#c7e0f8';
 const world=[],lines=[];
 for(const f of data?.features||[]){
  const {layer,name,center}=f.properties;
  (layer==='earth'?world:lines).push(f);
  if(name&&center)names.push({text:name,at:L.latLng(center[1],center[0]),country:layer==='earth'})
 }
 L.geoJSON(world,{pane:'land',interactive:false,attribution:'Natural Earth',style:{fillColor:bg,fillOpacity:1,color:stroke,weight:.85}}).addTo(map);
 L.geoJSON(lines.filter(f=>f.properties.layer==='cn'),{pane:'land',interactive:false,style:{stroke:false,fill:true,fillOpacity:1,fillColor:dark?'#393e51':'#faf9f6'}}).addTo(map);
 L.geoJSON(lines,{pane:'borders',interactive:false,style:f=>f.properties.layer==='cn'?{fill:false,color:dark?'#e89caa':'#cd7c87',weight:1.6}:{fill:false,color:stroke,weight:.88}}).addTo(map);
 return names
}
const mainThreshold=el=>Math.min(115,Math.max(65,el.clientWidth*.245));
function switchMap(next,direction=mapMode-next){
 if(page!=='map'||next===mapMode||$('dialog[open]'))return;
 resetDock();
 const m=mainEl(),tabs=$('.mapSwitch',m);
 if(atlas){atlas.remove();atlas=null}
 installCompose(null);
 mapMode=next;readingRoot().scrollTop=0;
 if(!tabs)return showMap();
 tabs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===next)));
 $('.mapThumb',tabs).style.transform='translateX('+next*100+'%)';
 $('.mapBody',m)?.remove();
 const ready=showMap();
 slideIn($('.mapBody',m),-direction);
 return ready
}
const sectionMotion={duration:240,easing:'cubic-bezier(.2,.75,.25,1)'};
function tabPosition(bar){
 const plate=bar?.querySelector('.tabPlate');
 if(!plate)return;
 const r=plate.getBoundingClientRect();
 return {left:r.left-bar.getBoundingClientRect().left,width:r.width}
}
function markTab(bar,previous){
 const active=bar.querySelector('.selected,.chosen');
 if(!active)return;
 bar.classList.add('segments');
 let plate=bar.querySelector('.tabPlate');
 if(!plate){
  plate=document.createElement('i');plate.className='tabPlate';plate.setAttribute('aria-hidden','true');bar.append(plate)
 }
 for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===active));
 const r=active.getBoundingClientRect(),left=r.left-bar.getBoundingClientRect().left;
 plate.style.left=left+bar.scrollLeft+'px';plate.style.width=r.width+'px';
 if(previous)plate.getAnimations().forEach(a=>a.cancel());
 if(previous&&r.width&&!quietMotion()&&Math.abs(previous.left-left)>1){
  plate.animate([{transform:'translateX('+(previous.left-left)+'px) scaleX('+previous.width/r.width+')'},{transform:'none'}],sectionMotion)
 }
 if(!bar.resizeTabs){
  const observer=new ResizeObserver(()=>{if(bar.isConnected)markTab(bar)});
  observer.observe(bar);bar.resizeTabs=observer
 }
}
function slideIn(el,step){
 if(!el||!step||quietMotion())return;
 el.sectionAnimation?.cancel();
 el.sectionAnimation=el.animate([{transform:'translateX('+Math.sign(step)*14+'px)',opacity:.86},{transform:'none',opacity:1}],sectionMotion)
}
function swipeSection(el,move){
 el.onSectionMove=move;
 if(el.swipeInstalled)return;
 el.swipeInstalled=true;
 let start,block=false;
 el.addEventListener('pointerdown',e=>{
  block=false;
  start=e.isPrimary&&e.button===0&&!e.target.closest('input,textarea,.filters.scrollTags')?{id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),target:e.target}:null
 });
 el.addEventListener('pointercancel',()=>start=null);
 el.addEventListener('pointermove',e=>{
  if(!start||start.id!==e.pointerId||start.horizontal)return;
  const x=Math.abs(e.clientX-start.x),y=Math.abs(e.clientY-start.y);
  if(Math.max(x,y)<10)return;
  if(y*1.4>x||el.querySelector('.sorting')){start=null;return}
  start.horizontal=true;
  if(e.isTrusted&&e.buttons&&!el.hasPointerCapture(e.pointerId))el.setPointerCapture(e.pointerId)
 });
 el.addEventListener('pointerup',e=>{
  const from=start;start=null;
  if(!from?.horizontal||from.id!==e.pointerId||el.querySelector('.sorting'))return;
  block=true;
  const dx=from.x-e.clientX;
  if(Math.abs(dx)>(performance.now()-from.time<290?38:68))el.onSectionMove(Math.sign(dx),from.target)
 });
 el.addEventListener('click',e=>{if(block&&e.detail){e.preventDefault();e.stopImmediatePropagation()}},true)
}
function mapGestures(root){
 let drag,blocked=0;
 root.addEventListener('click',e=>{
  if(performance.now()<blocked&&e.detail){e.preventDefault();e.stopPropagation()}
 },true);
 root.onpointerdown=e=>{
  const el=e.target;
  if(!e.isPrimary){if(drag?.m)drag.m.style.transform='';drag=null;return}
  if(page!=='map'||e.button!==0||el.closest('#atlas,.leaflet-container,.tripViewport,input,select,textarea,dialog,nav,#journal-compose')){
   drag=null;return
  }
  blocked=0;
  const tab=el.closest('.mapSwitch button');
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,tab,lower:!!el.closest('#cityPanel,.keys,.keys + .row'),m:$('.mapBody')||mainEl()}
 };
 root.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id||!drag.m.isConnected)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<9)return;
   if(Math.abs(dx)<Math.abs(dy)*1.35){drag=null;return}
   root.setPointerCapture(e.pointerId);drag.active=true
  }
  const offset=18*Math.tanh(dx/125);
  if(!quietMotion())drag.m.style.transform='translateX('+offset+'px)'
 };
 root.onpointerup=root.onpointercancel=root.onlostpointercapture=e=>{
  // Touch transfers implicit capture from the child to the swipe handler.
  if(e.type==='lostpointercapture'&&e.target!==root)return;
  if(!drag||e.pointerId!==drag.id)return;
  const {x,y,tab,active,lower,m}=drag;drag=null;
  if(!active){
   // A browser may suppress the synthesized click immediately after a swipe.
   if(tab&&m.isConnected&&e.type==='pointerup'&&e.pointerType==='touch'&&Math.hypot(e.clientX-x,e.clientY-y)<9){
    blocked=performance.now()+260;
    tab.click()
   }
   return
  }
  blocked=performance.now()+260;
  const dx=e.clientX-x,from=m.style.transform;
  m.style.transform='';
  if(!m.isConnected)return;
  if(e.type==='pointerup'&&Math.abs(dx)>mainThreshold(m)){
   const panel=$('#cityPanel',m);
   if(mapMode===1&&lower&&panel&&(dx<0||sharedCities)){
    panel.selectSide(Number(dx<0))
   }else if(mapMode===0?dx<0:dx>0){
    switchMap(1-mapMode,Math.sign(dx));return
   }
  }
  if(from&&!quietMotion())m.animate([{transform:from},{transform:'none'}],{duration:230,easing:'ease-out'})
 }
}
async function showMap(){
 const host=mainEl(),t=mapMode,places=localPlaces();
 if(!window.L?.maplibreGL){
  host.innerHTML='<p class="loading">正在展开地图…</p>';
  try{await mapLibraries()}catch(e){if(host.isConnected)host.textContent=e.message;return}
  if(!host.isConnected)return;
 }
 const glyphs=['M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM12 8c-3-4-7 1 0 5 7-4 3-9 0-5Z','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Z'];
 if(!$('.mapSwitch',host)){
 host.innerHTML='<div class="mapSwitch" role="group" aria-label="切换足迹地图"><i class="mapThumb" style="transform:translateX('+t*100+'%)"></i>'+['一起走过','环游中国'].map((n,i)=>'<button type="button" data-act="map'+i+'" aria-pressed="'+(i===t)+'"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+glyphs[i]+'"/></svg>'+n+'</button>').join('')+'</div>';
 for(let i=0;i<2;i++)bind(host,'map'+i,()=>switchMap(i));
 }
 const m=document.createElement('div');m.className='mapBody';host.append(m);
 if(!me())m.insertAdjacentHTML('beforeend',button('登录后记录足迹','login','full'));bind(m,'login',openLogin);
 if(t){
  m.insertAdjacentHTML('beforeend','<div class="atlasPending" aria-label="加载地图" role="status"></div>');
  const data=loadBoundaries().then(()=>true,()=>false);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(!await data){if(m.isConnected)m.textContent='城市边界未能加载';return}
  if(!m.isConnected)return;
  m.querySelector('.atlasPending').remove()
 }else if(!geo&&'requestIdleCallback' in window){
  requestIdleCallback(()=>{if(m.isConnected)loadBoundaries().catch(()=>{})})
 }
 visits=features.map(visitRow);
 if(t)m.insertAdjacentHTML('beforeend','<div class="panel stats">'+['共同点亮','ZYW 去过','CSX 去过'].map((s,i)=>'<div><small>'+s+'</small><h3>'+visits.filter(v=>i?v[i-1]:v.every(Boolean)).length+' 座</h3></div>').join('')+'</div>');
 m.insertAdjacentHTML('beforeend','<div id=atlas></div>');
 let map=atlas=L.map('atlas',{zoomSnap:.1,minZoom:2,maxZoom:t?11:18,attributionControl:false});L.control.attribution({prefix:false}).addTo(map);
 if(t){
 const dark=document.documentElement.dataset.theme!=='light',neutral=dark?'#393e51':'#faf9f6';
 const names=mapBackdrop(map,atlasContext,dark);
 let colors=tripColors(),visitColor=v=>colors[v.every(Boolean)?travelState(v.i)==='一起去过'?3:2:v[0]?0:1];
 const legend=[0,1,2,3].map(i=>'<span><i style="background:'+colors[i]+'"></i>'+mapNames[i]+'</span>').join('');
 m.insertAdjacentHTML('beforeend','<div class="row between keys">'+legend+button('回全国','reset','plain')+'</div><div class="row between"><h2>点亮的城市</h2>'+button('找城市','find','plain')+'</div><section id=cityPanel></section>');
 cityLists(m);
 const national=()=>map.fitBounds([[3,73],[54,136]],{padding:[8,8]});national();bind(m,'reset',national);bind(m,'find',findCity);fab('打卡',findCity);
 cityAreas=[];L.geoJSON(geo,{attribution:'行政区划 · DataV Atlas',style:f=>{let v=visits[f.properties.i],c=!v?'#999':v.some(Boolean)?visitColor(v):neutral;return {color:document.documentElement.dataset.theme==='light'?'#fff':'#292e3d',weight:.5,opacity:.12,fillColor:c,fillOpacity:1}},onEachFeature:(f,l)=>{let i=f.properties.i;if(i==null)return;cityAreas[i]=l;l.on('click',()=>city(i))}}).addTo(map);
 const labels=new Map(),centers=cityAreas.map((l,i)=>{
  const pos=features[i].properties.center;
  return pos?L.latLng(pos[1],pos[0]):l.getBounds().getCenter()
 });
 const lookup=new Map(features.map((f,i)=>[String(f.properties.adcode),i]));
 const all=Array.from(cities.keys());
 let detail;
 function refresh(){
  const z=map.getZoom(),bounds=map.getBounds(),shown=new Set(),boxes=[];
  if(detail!==(z>=5.6)){
   detail=z>=5.6;
   cityAreas.forEach(layer=>layer.setStyle({opacity:detail ? .66 : .1,color:dark?'#8189a1':'#aebac6'}))
  }
  function tag(key,at,text,kind,color){
   if(!bounds.contains(at))return;
   const {x,y}=map.latLngToContainerPoint(at),w=text?text.length*6.3+4:6,h=text?10:6;
   const size=map.getSize();if(x<w||x>size.x-w||y<h||y>size.y-h)return;
   if(boxes.some(b=>Math.abs(x-b.x)<w+b.w&&Math.abs(y-b.y)<h+b.h))return;
   boxes.push({x,y,w,h});shown.add(key);
   const html=text?'<span class="'+kind+'">'+esc(text)+'</span>':'<i style="background:'+color+'"></i>';
   const prior=labels.get(key);
   if(prior?.html===html)return;
   const icon=L.divIcon({className:'stamp geoName',iconSize:[100,20],html});
   const marker=prior?prior.marker.setIcon(icon):L.marker(at,{interactive:false,icon}).addTo(map);
   labels.set(key,{marker,html})
  }
  const citiesByVisit=all.filter(i=>visits[i].some(Boolean));
  const drawCity=i=>tag(i,centers[i],cities[i],'cityName');
  for(const i of citiesByVisit){
   if(z>=5.5)drawCity(i);else tag(i,centers[i],'','',visitColor(visits[i]))
  }
  for(const n of names){
   if(!n.country&&(z>=6.1||z<2.3))continue;
   tag(n,n.at,n.text,n.country?'nation':'province')
  }
  if(z>=5.6)for(const i of all)if(!visits[i].some(Boolean))drawCity(i);
  for(const [key,entry] of labels)if(!shown.has(key)){entry.marker.remove();labels.delete(key)}
 }
 const status=document.createElement('span');status.className='citySync';status.setAttribute('role','status');$('#atlas',m).before(status);
 map.updateCities=(codes,palette=false)=>{
  if(!m.isConnected)return;
  const indices=palette?all:codes.map(code=>lookup.get(String(code))).filter(i=>i!=null);
  if(palette){
   colors=tripColors();
   m.querySelectorAll('.keys span i').forEach((el,i)=>el.style.background=colors[i])
  }

  for(const i of indices){
   const row=visits[i]=visitRow(features[i],i);
   const fillColor=row.some(Boolean)?visitColor(row):neutral;
   if(cityAreas[i].options.fillColor!==fillColor)cityAreas[i].setStyle({fillColor})
  }
  const pending=jobs.pending().filter(j=>j.action.code).length;
  status.textContent=pending?'待同步 · '+pending:'';
  m.querySelectorAll('.stats h3').forEach((el,i)=>{
   const n=visits.filter(v=>i?v[i-1]:v.every(Boolean)).length+' 座';
   if(el.textContent!==n)el.textContent=n
  });
  refresh();
  cityLists(m)
 };
 map.on('moveend',refresh);refresh();if(jobs.pending().some(j=>j.action.code))map.updateCities([]);

 }else{
 map.setView(...(views[0]||[savedMapFix()||campus,16]));const point=mapTools(m,map,places);
 try{L.maplibreGL({style:'https://tiles.openfreemap.org/styles/liberty',interactive:false}).addTo(map)}catch{toast('街道底图无法加载，仍可浏览足迹')}
 map.on('click',e=>point([e.latlng.lat,e.latlng.lng],'地图选点',true));footStart=point.start;updateFootButton();if(me())footIndex().catch(tip);
 m.insertAdjacentHTML('beforeend','<div class="row between"><h2>足迹手记</h2>'+button('全部地点','all','plain')+'</div><div id="footRows"></div>');
 bind(m,'all',()=>{if(places.length)map.fitBounds(places.map(p=>p.coords),{padding:[36,36],maxZoom:15})});
 const rows=$('#footRows',m),entries=new Map();
 map.updatePlaces=(items,avatars=false)=>{
  if(!m.isConnected)return;
  const keep=new Set(items.map(p=>p.id));
  for(const [id,entry] of entries)if(!keep.has(id)){
   entry.marker.remove();entry.row.remove();entries.delete(id)
  }
  places.splice(0,places.length,...items);
  items.forEach((p,i)=>{
   let entry=entries.get(p.id);
   if(!entry){
    const row=document.createElement('article');row.className='panel footprint';
    entry={row,marker:L.marker(p.coords).on('click',()=>place(entry.item))};
    entries.set(p.id,entry)
   }
   const {row,marker,item}=entry;
   if(avatars||item!==p){
    entry.item=p;
    if(!item||item.name!==p.name||String(item.coords)!==String(p.coords)){
     marker.setLatLng(p.coords).setIcon(L.divIcon({className:'spot',iconSize:[104,34],iconAnchor:[52,34],html:'<b>♥ '+esc(p.name)+'</b>'})).addTo(map)
    }
    const samePhotos=item&&item.photos.length===p.photos.length&&item.photos.every((src,j)=>src===p.photos[j]);
    const sameComments=item&&(item.comments===p.comments||item.comments.length===p.comments.length&&
     p.comments.slice(-2).every((c,j,last)=>{const previous=item.comments[item.comments.length-last.length+j];return c.owner===previous.owner&&c.text===previous.text}));
    if(samePhotos&&!avatars&&sameComments&&
       ['owner','name','text','score','version','createdAt','updatedAt','pending','error'].every(k=>item[k]===p[k])){
     paintFootLike($('.likeFoot',row),p);
    }else{
     // Keep the live grid attached even when sync replaces the whole data object.
     const grid=samePhotos&&$('.footGrid',row);
     if(grid){
      const [head,,tail]=footParts(p,p.id,false,true);
      while(grid.previousSibling)grid.previousSibling.remove();
      while(grid.nextSibling)grid.nextSibling.remove();
      grid.insertAdjacentHTML('beforebegin',head);
      grid.insertAdjacentHTML('afterend',tail)
     }else row.innerHTML=footContent(p,p.id);
     wireFoot(row,p,p.id);
     bind(row,'place'+p.id,()=>{map.setView(entry.item.coords,16);place(entry.item)})
    }
   }
   if(rows.children[i]!==row)rows.insertBefore(row,rows.children[i]||null)
  })
 };
 map.updatePlaces([...places]);
 }
 if(t&&views[t])map.setView(...views[t],{animate:false});map.on('moveend',()=>views[t]=[map.getCenter(),map.getZoom()])
}
function findCity(){let d=sheet('查找城市','<input placeholder="输入城市名"><div id=hits></div>');let input=$('input',d);$('form',d).onsubmit=e=>e.preventDefault();input.oninput=()=>{$('#hits',d).innerHTML=cities.map((n,i)=>n.includes(input.value.trim())?button(esc(n),'city'+i,'duoLink'):'').join('');$('#hits',d).querySelectorAll('button').forEach(x=>x.onclick=()=>{d.close();scrollPage(0);focusCity(+x.dataset.act.slice(4))})};input.oninput()}
function focusCity(i){atlas.fitBounds(cityAreas[i].getBounds(),{padding:[24,24],maxZoom:9});city(i)}
function city(i){
 if(!me())return openLogin();
 const code=String(features[i].properties.adcode),mine=visits[i][people.indexOf(me())];
 let date='';

 const original=cityData(code)?.votes?.[me()];
 let choice=original;
 const changedDate=()=>date&&!mine?.includes(date);
 const changed=()=>changedDate()||choice!==original;
 const caption=()=>!mine?'我去过':changed()?'更新':'确认';
 const d=form(cities[i],people.map((u,j)=>'<div class="row moodDetail">'+avatar(u)+u+' '+(visits[i][j]?.join('、')||(visits[i][j]?'去过':'未打卡'))+'</div>').join('')+
  (travelState(i)?'<section class=loveVisit><h3>我们曾在这座城拥抱？</h3><small>'+travelState(i)+'</small><div>'+button('是呀，嘴都亲肿啦~','vote0')+button('还没，下次牵你去~','vote1')+'</div></section>':'')+
  button('＋ 添加到访日期（选填）','visitDate','full')+
  (mine?button('撤销我的打卡','undo','plain'):''),
  (_,dialog)=>{
   if(mine&&!changed())return dialog.close();
   return send({op:choice!==original?'travel':'visit',code,...(changedDate()?{date}:{}),...(choice!==original?{choice}:{})},dialog)
  },caption());
 const refresh=()=>{
  $('.modal-foot .primary',d).textContent=caption();
  ['together','apart'].forEach((option,k)=>$('[data-act=vote'+k+']',d)?.setAttribute('aria-pressed',String(choice===option)))
 };
 refresh();
 ['together','apart'].forEach((option,k)=>bind(d,'vote'+k,e=>{
  choice=option;refresh();
  const b=$('[data-act=vote0]',d);
  b.getAnimations().forEach(a=>a.cancel());
  b.querySelectorAll('i').forEach(el=>el.remove());
  if(k||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  b.animate([{transform:'scale(.97)'},{transform:'scale(1.035)',offset:.4},{transform:'none'}],{duration:360,easing:'ease-out'});
  // Stagger the launch points, heights and drift so the hearts float in a loose cluster.
  const paths=[
   [7,11,-6,45,110],[20,15,7,64,0],[36,10,-4,36,190],
   [48,13,-3,42,110],[62,15,4,53,40],[75,10,3,32,205],[86,12,-2,44,125]
  ];
  for(const [i,[left,size,drift,rise,delay]] of paths.entries()){
   const heart=document.createElement('i');
   heart.setAttribute('aria-hidden','true');
   Object.assign(heart.style,{left:left+'%',width:size+'px',color:['#e66a8c','#f494a5','#ee7790'][i%3]});
   b.append(heart);
   const dx=drift+Math.random()*4-2,dy=rise+Math.random()*5;
   const frame=(x,y,k)=>'translate(calc(-50% + '+x+'px),'+y+'px) rotate('+x*2+'deg) scale('+k+')';
   const anim=heart.animate([
    {opacity:0,transform:frame(0,3,.35)},
    {opacity:1,transform:frame(-dx*.4,-10,1),offset:.18},
    {opacity:.91,transform:frame(dx,-dy*.62,.94),offset:.58},
    {opacity:0,transform:frame(dx*.35,-dy,.55)}
   ],{duration:670+rise*4,delay,easing:'ease-out'});
   anim.onfinish=()=>heart.remove()
  }
 }));
 bind(d,'visitDate',()=>chooseDate(sheet,{value:date,clear:true,onPick:value=>{
  date=value||'';
  $('[data-act=visitDate]',d).textContent=date?'到访日期 · '+date:'＋ 添加到访日期（选填）';
  refresh()
 }}));
 bind(d,'undo',()=>{confirmAction('撤销打卡？','会同时移除到访日期和同行确认。',()=>{send({op:'visit',code,remove:true},d)})})

}
function footContent(p,i,detail=false){return footParts(p,i,detail,false).join('')}
function footParts(p,i,detail,skipGrid){
 const text=p.text==='未写评价'?'':p.text;
 const stamp=t=>new Date(t).toLocaleString('sv-SE').slice(0,16);
 const uploaded=p.pending?(p.error?'待处理':'已存本机 · 待同步'):p.createdAt?'上传 '+stamp(p.createdAt):'上传时间未知';
 const edited=!p.pending&&p.updatedAt?'修改 '+stamp(p.updatedAt):'';
 const summary=edited||uploaded;
 const compact=(p.updatedAt||p.createdAt)?summary.replace(/^上传 /,'').replace(String(new Date().getFullYear())+'-',''):summary;
 const header='<span class="footAuthor">'+avatar(p.owner)+'<span>'+esc(p.owner)+'<small class="footTimes" title="'+uploaded+(edited?' · '+edited:'')+'">'+
  (detail?uploaded+(edited?'<br>'+edited:''):compact)+'</small></span></span><span class="footLocation">'+esc(p.name)+'<small aria-label="'+p.score+' 星">'+'★'.repeat(p.score)+'</small></span>';
 const liked=p.likes?.includes(me());
 const actions=p.pending?button('查看同步状态','syncFoot'+i,'plain'):button((liked?'♥':'♡')+' '+likeLabel(p),'likeFoot'+i,'likeFoot'+(liked?' liked':''))+(me()===p.owner?button('编辑','editFoot'+i,'plain')+button('删除','deleteFoot'+i,'plain'):'')+
  (!detail?button('评论'+(p.comments.length?' · '+p.comments.length:''),'commentFoot'+i,'commentFoot'):'');
 return [(detail?'<div class="footHead">'+header+'</div>':button(header,'place'+i,'footHead'))+
 (text?'<p class="footText">'+esc(text)+'</p>':''),
 (!skipGrid&&p.photos.length?'<div class="footGrid">'+p.photos.map((src,j)=>button('<img alt="足迹照片 '+(j+1)+'" '+mediaAttr(src)+'>','photo'+i+'-'+j,'footThumb')).join('')+'</div>':''),
 (actions?'<div class="footActions">'+actions+'</div>':'')+
 (detail?p.comments:p.comments.slice(-2)).map(c=>'<div class="footComment">'+avatar(c.owner)+'<div><b>'+esc(c.owner)+'</b> '+esc(c.text)+'</div></div>').join('')];
}
function paintFootLike(like,place){
 if(!like||!place)return;
 const checked=!!place.likes?.includes(me());
 like.setAttribute('aria-pressed',checked);
 like.classList.toggle('liked',checked);
 const label=String(likeLabel(place));
 if(like.dataset.likeLabel===label&&like.firstElementChild?.textContent===(checked?'♥':'♡'))return;
 like.dataset.likeLabel=label;
 const heart=document.createElement('span');
 heart.className='footHeart';
 const glyph=document.createElement('span');glyph.textContent=checked?'♥':'♡';heart.append(glyph);
 like.replaceChildren(heart,' '+label)
}
function celebrateLike(like,both){
 if(!like.isConnected||quietMotion())return;
 const heart=like.firstElementChild;
 if(!both){
  heart.animate([{transform:'scale(1)'},{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:270});
  return
 }
 heart.classList.add('heartbeat');
 // Stagger the two pulses and fan the hearts away from the count.
 const burst=document.createElement('span');
 burst.className='loveBurst';burst.setAttribute('aria-hidden','true');
 for(const [x,y,size,delay,tilt] of [[-21,-34,10,80,-24],[9,-52,13,115,14],[36,-32,9,155,23],[-8,-63,8,310,-14],[23,-43,11,346,18],[-25,-50,8,398,-18],[47,-46,7,425,20]]){
  const dot=document.createElement('i');
  dot.style.cssText='--x:'+x+'px;--y:'+y+'px;--tilt:'+tilt+'deg;font-size:'+size+'px;animation-delay:'+delay+'ms';
  burst.append(dot)
 }
 heart.append(burst);
 setTimeout(()=>{burst.remove();heart.classList.remove('heartbeat')},1250)
}
function wireFoot(root,p,i,dialog){
 p.photos.forEach((_,j)=>bind(root,'photo'+i+'-'+j,()=>viewMedia(p.photos,j)));
 bind(root,'syncFoot'+i,pendingPanel);
 const like=$('[data-act=likeFoot'+i+']',root);
 if(like){
  paintFootLike(like,p);
  like.onclick=async()=>{
   like.disabled=true;
   try{
    const checked=like.getAttribute('aria-pressed')!=='true';
    const ok=await send({op:'likePlace',id:p.id,checked});
    if(!ok)return;
    const current=localPlaces().find(x=>x.id===p.id);
    if(dialog?.open)paintFootLike(like,current);
    if(checked&&current?.likes?.includes(me()))celebrateLike(like,current.likes.length===2)
   }finally{like.disabled=false}
  }
 }
 bind(root,'commentFoot'+i,()=>place(localPlaces().find(x=>x.id===p.id)||p,true));
 if(p.pending||p.owner!==me())return;
 bind(root,'editFoot'+i,()=>{dialog?.close();newPlace(p.coords,p.name,p)});
 bind(root,'deleteFoot'+i,()=>{
  const d=sheet('删除这条足迹？','<p>「'+esc(p.name)+'」及其照片和 '+p.comments.length+' 条评论将从双方的足迹中移除。</p>','<button type=button data-close>取消</button>'+button('确认删除','removeFoot','primary'));
  bind(d,'removeFoot',async e=>{const b=e.currentTarget;b.disabled=true;await send({op:'deletePlace',id:p.id,version:p.version||0,commentCount:p.comments.length},d);b.disabled=false;if(!d.open){await footIndex('remove',p.id).catch(tip);dialog?.close()}})
 })
}
function ratingField(score){
 const star='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.3 15.1 8.6 22 9.6 17 14.4 18.2 21.3 12 18 5.8 21.3 7 14.4 2 9.6 8.9 8.6Z"/></svg>';
 return '<fieldset class="ratingField"><legend>评分 <small role="alert"></small></legend><div class="starRow">'+[1,2,3,4,5].map(n=>
  '<label class="rateStar"><input type="radio" name="score" value="'+n+'" aria-label="'+n+' 星" required '+(score===n?'checked':'')+'>'+star+'</label>').join('')+'</div></fieldset>'
}
function setupRating(d){
 const stars=[...d.querySelectorAll('.rateStar')],row=d.querySelector('.starRow');
 const warning=d.querySelector('.ratingField [role=alert]');
 row.addEventListener('invalid',event=>{
  event.preventDefault();
  if(event.target===row.querySelector('input')){
   warning.textContent='请点亮星星打分';
   event.target.focus({preventScroll:true});row.scrollIntoView({block:'center'})
  }
 },true);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function draw(n){
  if(n)warning.textContent='';
  stars.forEach((el,i)=>el.classList.toggle('lit',i<n));
  row.classList.toggle('perfect',n===5)
 }
 function celebrate(index){
  draw(index+1);
  if(reduced.matches)return;
  const selected=stars[index];
  const svg=selected.querySelector('svg');
  svg.getAnimations().forEach(a=>a.cancel());
  svg.animate([{transform:'scale(.87)'},{transform:'scale(1.22) rotate(-8deg)',offset:.42},{transform:'scale(1)'}],{duration:360,easing:'ease-out'});
  row.querySelectorAll('.spark').forEach(el=>el.remove());
  for(let i=0;i<6;i++){
   const particle=document.createElement('i');
   particle.className='spark';particle.setAttribute('aria-hidden','true');
   particle.textContent=index===4?'♥':i%2?'✦':'★';
   selected.append(particle);
   const dx=(i-2.5)*12,dy=-30-(i*17%28);
   const animation=particle.animate([
    {opacity:0,transform:'translate(-50%,-50%) scale(.4)'},
    {opacity:1,offset:.25},
    {opacity:0,transform:'translate(calc(-50% + '+dx+'px),'+dy+'px) rotate('+dx+'deg) scale('+(i%2?.8:1.15)+')'}
   ],{duration:640,delay:i*28,easing:'ease-out'});
   animation.onfinish=()=>particle.remove()
  }
 }
 stars.forEach((el,i)=>el.querySelector('input').onclick=()=>celebrate(i));
 row.onchange=()=>draw(+d.querySelector('[name=score]:checked').value);
 draw(+(d.querySelector('[name=score]:checked')?.value||0))
}
// Store only the index in memory. Full-size photos stay in IndexedDB until resumed.
const footDrafts=new Map();
let draftAccount,footStart;
const draftLimit='暂存已满，请先发布或删除一条手记';
function coordinateLabel([lat,lng],separator=' · '){
 const decimal=localStorage.getItem('footCoordinateFormat')==='decimal';
 function label(n,pos,neg){
  const side=n<0?neg:pos,x=Math.abs(n);
  if(decimal)return side+' '+x.toFixed(5)+'°';
  const t=Math.round(x*36000),pad=v=>String(v).padStart(2,'0');
  return side+' '+Math.floor(t/36000)+'°'+pad(Math.floor(t/600)%60)+'′'+(t%600/10).toFixed(1).padStart(4,'0')+'″'
 }
 return label(lng,'E','W')+separator+label(lat,'N','S')
}
function footIndex(op='list',key,value){
 const id=accountId();
 if(!id)return Promise.reject(Error('请先登录'));
 const index='foot-index:'+id,record=k=>'foot-draft:'+id+':'+k;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('data',op==='list'||op==='get'?'readonly':'readwrite'),store=tx.objectStore('data');
  const q=store.get(index);
  let rows,read,failure;
  tx.onabort=()=>reject(Error(failure||'本机暂存失败，请检查存储空间'));
  tx.oncomplete=()=>{
   if(id!==accountId())return reject(Error('账号已切换'));
   draftAccount=id;footDrafts.clear();
   rows.forEach(r=>footDrafts.set(r.key,r));
   updateFootButton();resolve(read?.result)
  };
  q.onsuccess=()=>{
   rows=q.result||[];
   const freeSlot=()=>[1,2,3].find(n=>!rows.some(r=>r.slot===n));
   for(const row of rows)row.slot??=freeSlot();
   const slot=rows.find(r=>r.key===key)?.slot??freeSlot();
   if(op==='list')return;
   if(op==='get'){read=store.get(record(key));return}
   if(op==='clear'){rows.forEach(r=>store.delete(record(r.key)));rows=[]}
   else{
    rows=rows.filter(r=>r.key!==key);
    if(op==='save'){
     if(rows.length>=3){failure=draftLimit;tx.abort();return}
     rows.unshift({key,slot,name:value.name,summary:value.text.slice(0,56),coords:value.coords,count:value.photos.length,at:Date.now()});
     store.put(value,record(key))
    }else store.delete(record(key))
   }
   store.put(rows,index)
  }
 })
}
function updateFootButton(){
 if(page!=='map'||mapMode||!footStart||!$('#atlas'))return;
 const count=draftAccount===accountId()?footDrafts.size:0;
 fab(count?'继续写':'足迹',()=>openFootStart());
 const b=$('#journal-compose');
 b.querySelector('.compose-plus path').setAttribute('d',count?'M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M15 5l4 4M9 15l1-4L18 3a2.8 2.8 0 0 1 4 4l-8 8-5 1Z':'M12 4v16M4 12h16');
 b.setAttribute('aria-label',count?'继续写足迹，'+count+' 条暂存':'新增足迹')
}
async function openFootStart(){
 if(!me())return openLogin();
 const start=footStart;
 try{await footIndex()}catch(e){return tip(e)}
 if(page!=='map'||mapMode||start!==footStart||$('dialog[open]'))return;
 if(!footDrafts.size)return start();
 showFootShelf(start)
}
function showFootShelf(start,saveCurrent){
 const manage=!!saveCurrent;
 const d=sheet(manage?'管理暂存':'暂存的足迹','<div class="row between"><small>仅在本机 · <span class=draftCount></span></small>'+button('全部删除','clear','plain')+'</div><div class=footShelf></div><p class="draftAlert" role=alert></p>',manage?'<button type=button data-close>返回编辑</button>'+button('暂存当前手记','storeHere','primary'):'<button type=button data-close>取消</button>'+button('＋ 新增','create','primary'));
 function draw(){
  d.classList.add('footOwned');$('.draftCount',d).textContent=footDrafts.size+' / 3';
  $('.draftAlert',d).textContent='';
  if(!footDrafts.size&&!manage)return d.close();
  if(manage){
   $('[data-act=storeHere]',d).disabled=footDrafts.size>=3;
   $('[data-act=clear]',d).hidden=!footDrafts.size;
   $('.draftAlert',d).textContent=footDrafts.size>=3?'删除一条即可腾出位置。当前手记会保留在编辑页。':'已有空位，可以暂存当前手记。'
  }
  const rows=[...footDrafts.values()],box=$('.footShelf',d);
  box.innerHTML=rows.map((r,i)=>{
   const title=r.name.trim()||r.summary.trim()||'足迹草稿 '+r.slot;
   const dt=new Date(r.at),stamp=dt.toLocaleString('sv-SE').slice(dt.getFullYear()===new Date().getFullYear()?5:0,16);
   const meta=(dt.toDateString()===new Date().toDateString()?'今天 '+stamp.slice(-5):stamp)+(r.count?' · '+r.count+' 张照片':'');
   const icon='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8M8 17h5"/></svg>';
   return '<div>'+button(icon+'<strong>'+esc(title)+'</strong><small>'+esc(meta)+'</small>','draft'+i,'draftOpen')+button('×','remove'+i,'plain')+'</div>'
  }).join('');
  rows.forEach((r,i)=>{
   const open=$('[data-act=draft'+i+']',box);
   if(r.count){
    const icon=$('svg',open),owner=accountId();
    storage.read('foot-draft:'+owner+':'+r.key,null).then(data=>{
     const src=data?.photos?.[0];
     if(!src?.startsWith('data:image/'))return;
     const img=new Image();img.alt='';img.draggable=false;
     img.onload=()=>{if(icon.isConnected&&owner===accountId())icon.replaceWith(img)};
     Promise.resolve(displaySource(src)).then(url=>{img.src=url}).catch(()=>{})
    }).catch(()=>{})
   }
   if(manage)open.disabled=true;
   else bind(box,'draft'+i,()=>resumeFoot(r.key,d));
   const del=$('[data-act=remove'+i+']',box);
   del.setAttribute('aria-label','删除暂存 '+$('strong',open).textContent);
   del.onclick=()=>confirmAction('删除这条暂存？','只移除本机草稿，已发布的足迹不受影响。',async()=>{await footIndex('remove',r.key);draw()})
  })
 }
 bind(d,'clear',()=>confirmAction('删除全部暂存？','本机的足迹草稿将无法恢复。',async()=>{await footIndex('clear');draw()}));
 bind(d,'storeHere',()=>{d.close();saveCurrent()});
 bind(d,'create',()=>{d.close();start()});
 draw()
}
async function resumeFoot(key,d){
 try{
  const draft=await footIndex('get',key);
  if(!d.open)return;
  d.close();
  if(!draft)return toast('草稿已移除');
  newPlace(draft.coords,draft.name,draft.entry,draft)
 }catch(e){tip(e)}
}
function pinHeader(coords){
 return '<svg class="pinGlyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg><span class="pinCoord">'+coordinateLabel(coords,'\n')+'</span><span>调整位置 ›</span>'
}
const campus=[34.38116,108.97183];
function savedMapFix(){
 const id=accountId();
 if(!id||window.LoveNative)return null;
 try{
  const c=JSON.parse(localStorage.getItem('foot:lastFix:'+id));
  if(Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=90&&Math.abs(c[1])<=180)return c
 }catch{}
 return null
}
function rememberFix(coords){
 const id=accountId();
 if(id&&!window.LoveNative)try{localStorage.setItem('foot:lastFix:'+id,JSON.stringify(coords.map(n=>+n.toFixed(5))))}catch{}
 return coords.map(n=>+n.toFixed(2))
}
function currentPosition(){
 return new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('未能获取当前位置'));
  if(!navigator.geolocation)return fail();
  const owner=accountId(),timer=setTimeout(fail,9500);
  navigator.geolocation.getCurrentPosition(p=>{
   clearTimeout(timer);const c=[p.coords.latitude,p.coords.longitude];
   if(owner!==accountId()||!c.every(Number.isFinite)||Math.abs(c[0])>90||Math.abs(c[1])>180)return fail();
   rememberFix(c);resolve(c)
  },()=>{clearTimeout(timer);fail()},{enableHighAccuracy:true,maximumAge:0,timeout:8500})
 })
}

function wirePhotoOrder(grid,photos,draw){
 grid.oncontextmenu=grid.onselectstart=grid.ondragstart=e=>e.preventDefault();
 if(!grid.dataset.protected){
  grid.dataset.protected='true';
  grid.addEventListener('touchstart',e=>{
   if(e.cancelable&&!e.target.closest('button'))e.preventDefault()
  },{passive:false})
 }
 const cells=[...grid.querySelectorAll('.footThumb')];
 cells.forEach((cell,i)=>{
  const img=$('img',cell);
  img.alt='照片 '+(i+1);
  const remove=$('button',cell);
  remove.setAttribute('aria-label','移除照片 '+(i+1));
  remove.onclick=()=>{photos.splice(i,1);draw()};
  img.draggable=false;img.tabIndex=0;img.setAttribute('role','button');
  img.oncontextmenu=e=>e.preventDefault();
  img.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();viewMedia(photos,i)}
   if(e.altKey&&['ArrowRight','ArrowLeft'].includes(e.key)){
    const j=i+(e.key==='ArrowRight'?1:-1);
    if(j<0||j>=photos.length)return;
    photos.splice(j,0,...photos.splice(i,1));draw();grid.querySelectorAll('img')[j].focus()
   }
  };
  cell.onpointerdown=e=>{
   if(e.target.closest('button'))return;
   if(!e.isPrimary||e.button!==0)return;
   e.preventDefault();
   window.getSelection()?.removeAllRanges();
   if(document.activeElement?.matches('input,textarea'))document.activeElement.blur();
   window.LoveNative?.photoPress?.(true);
   const x=e.clientX,y=e.clientY;
   const slots=cells.map(el=>el.getBoundingClientRect());
   const body=grid.closest('.modal-body'),scroll=body.scrollTop;
   const speed=quietMotion()?0:190;
   const delta=(from,dest)=>'translate3d('+(slots[dest].left-slots[from].left)+'px,'+(slots[dest].top-slots[from].top)+'px,0)';
   function shift(next){
    to=next;
    cells.forEach((el,j)=>{
     if(j===i)return;
     const dest=i<j&&j<=to?j-1:to<=j&&j<i?j+1:j;
     el.style.transform=dest===j?'':delta(j,dest)
    })
   }
   let drag=false,cancel=false,to=i,frame=0;
   const bounds=body.getBoundingClientRect();
   function move(v){
    cancelAnimationFrame(frame);
    const gap=Math.min(46,bounds.height/6);
    const edge=Math.max(-1,Math.min(1,Math.min(0,v.clientY-bounds.top-gap)/gap+Math.max(0,v.clientY-bounds.bottom+gap)/gap));
    const last=body.scrollTop;
    if(edge&&grid.isConnected){
     body.scrollTop+=Math.round(7*edge);
     if(body.scrollTop!==last)frame=requestAnimationFrame(()=>move(v))
    }
    const dx=v.clientX-x,dy=v.clientY-y;
    const sy=body.scrollTop-scroll;
    cell.style.transform='translate3d('+dx+'px,'+(dy+sy)+'px,0) scale(1.045)';
    let next=to,distance=Infinity;
    // Target stationary slots, not the moving neighbours.
    slots.forEach((r,j)=>{
     const d=Math.hypot(v.clientX-r.left-r.width/2,v.clientY+sy-r.top-r.height/2)+(j===to?0:6);
     if(d<distance){distance=d;next=j}
    });
    if(next!==to)shift(next)
   }
   cell.setPointerCapture(e.pointerId);
   const timer=setTimeout(()=>{
    drag=true;grid.classList.add('sorting');cell.classList.add('held');navigator.vibrate?.(10)
   },320);
   cell.onpointermove=v=>{
    if(v.pointerId!==e.pointerId)return;
    const dx=v.clientX-x,dy=v.clientY-y;
    if(!drag){
     if(Math.hypot(dx,dy)>10){clearTimeout(timer);cancel=true}
     if(cancel&&v.pointerType==='touch')body.scrollTop=scroll-dy;
     return
    }
    move(v)
   };
   cell.onpointerup=cell.onlostpointercapture=cell.onpointercancel=v=>{
    if(v.pointerId!==e.pointerId)return;
    window.LoveNative?.photoPress?.(false);
    clearTimeout(timer);cancelAnimationFrame(frame);
    cell.onpointermove=cell.onpointerup=cell.onpointercancel=cell.onlostpointercapture=null;
    if(!drag){if(v.type==='pointerup'&&!cancel)viewMedia(photos,i);return}
    if(v.type!=='pointerup')to=i;
    const before=cells.map(el=>el.getBoundingClientRect());
    grid.classList.remove('sorting');cell.classList.remove('held');
    cells.forEach(el=>el.style.transform='');
    if(i!==to){
     photos.splice(to,0,...photos.splice(i,1));
     grid.insertBefore(cell,i<to?cells[to].nextSibling:cells[to]);
     wirePhotoOrder(grid,photos,draw)
    }
    if(speed){
     const after=cells.map(el=>el.getBoundingClientRect());
     cells.forEach((el,j)=>{
      const dx=before[j].left-after[j].left,dy=before[j].top-after[j].top;
      if(Math.abs(dx)+Math.abs(dy)>1)el.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],{duration:speed,easing:'cubic-bezier(.18,.8,.25,1)'})
     })
    }
   }
  }
 })
}

async function newPlace(coords,name='',entry=null,draft=null,autoName=false){
 const owner=me(),id=accountId();
 if(!owner)return openLogin();
 if(entry&&draftAccount!==id)try{await footIndex()}catch(e){return tip(e)}
 if(id!==accountId()||$('dialog.footEditor[open]'))return;
 const operationId=draft?.operationId||crypto.randomUUID(),key=entry?.id||operationId;
 if(!draft&&footDrafts.has(key)){
  const prompt=sheet('继续编辑这条足迹？','<p>这条足迹在本机还有未发布的更改。</p>','<button type=button data-close>取消</button>'+button('继续编辑','resume','primary'));
  prompt.classList.add('footOwned');bind(prompt,'resume',()=>resumeFoot(key,prompt));return
 }

 const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
 if(!validPoint(coords))coords=null;
 let originalCoords=coords;
 let suggested=draft?.suggested??(autoName?name.slice(0,45):'');
 const photos=[...(draft?.photos||entry?.photos||[])];
 const d=form(entry?'编辑足迹':'标记足迹','<div class="placeForm"><div class="footLocation" aria-live="polite"></div>'+field('地点','<input required name=name maxlength=45 placeholder="为这个地方起个名字" value="'+esc(name.slice(0,45))+'">')+ratingField(entry?.score)+field('感受','<textarea name=text placeholder="这次最想记住什么？" maxlength=701>'+esc(entry?.text==='未写评价'?'':entry?.text||'')+'</textarea>')+'<div class="footGrid orderPhotos"></div><label class="addPhoto"><span></span><input type=file accept="image/*,.heic,.heif" multiple></label></div>',async(v,d)=>{
  if(busy)return;
  if(owner!==me()||id!==accountId())return toast('账号已切换，请重新打开');
  if(!validPoint(coords)){
   const hint=sheet('请先确定位置','<p>发布足迹需要位置。可以在上方搜索地点、地图选点，或先暂存手记。</p>',button('去选位置','choose','primary'));
   hint.classList.add('footOwned');
   bind(hint,'choose',()=>{hint.close();locationBox.scrollIntoView({block:'nearest'})});
   return
  }
  if(!v.name.trim()){controls.name.focus();controls.name.setCustomValidity('请填写地点');controls.name.reportValidity();controls.name.oninput=()=>controls.name.setCustomValidity('');return}
  const localCommit=!draft?undefined:store=>{
   // Queue the upload and retire the draft in one transaction, including offline.
   const index='foot-index:'+id,q=store.get(index);
   q.onsuccess=()=>store.put((q.result||[]).filter(r=>r.key!==key),index);
   store.delete('foot-draft:'+id+':'+key)
  };
  const saved=await send({op:entry?'editPlace':'place',operationId,id:entry?.id,version:entry?.version||0,coords,name:v.name.trim(),text:v.text,score:+v.score,photos:[...photos]},d,{localCommit});
  if(saved&&id===accountId()&&draft){footDrafts.delete(key);updateFootButton()}
 });
 d.classList.add('footEditor','footOwned');
 d.addEventListener('close',()=>window.LoveNative?.photoPress?.(false),{once:true});
 const controls=$('form',d).elements;
 if(draft){controls.text.value=draft.text;controls.score.value=draft.score||''}
 setupRating(d);
 const cancel=$('.modal-foot [data-close]',d);
 cancel.insertAdjacentHTML('afterend',button('暂存离开','stashFoot'));
 const stash=$('[data-act=stashFoot]',d);
 const dirty=()=>controls.name.value!==name||controls.text.value!==(draft?.text??(entry?.text==='未写评价'?'':entry?.text||''))||
  controls.score.value!==String(draft?.score??entry?.score??'')||coords!==originalCoords||
  photos.length!==(draft?.photos||entry?.photos||[]).length||photos.some((v,i)=>v!==(draft?.photos||entry?.photos)[i]);
 function full(){
  const prompt=sheet('暂存已满','<p>本机已有 3 条暂存。可以直接发布这篇手记，或清理旧草稿后再暂存。</p>'+button('管理暂存','manageDrafts','full'),'<button type=button data-close>返回编辑</button>'+button('直接发布','publishNow','primary'));
  prompt.classList.add('footOwned');
  bind(prompt,'publishNow',()=>{prompt.close();if(d.open)save.click()});
  bind(prompt,'manageDrafts',async()=>{
   try{await footIndex();if(prompt.open&&d.open){prompt.close();showFootShelf(null,keep)}}catch(e){tip(e)}
  })
 }
 async function keep(){
  if(busy||d.dataset.saving||id!==accountId())return;
  busy=true;stash.disabled=save.disabled=true;
  try{
   const base=entry?{id:entry.id,version:entry.version,score:entry.score}:null;
   await footIndex('save',key,{entry:base,coords,name:controls.name.value,text:controls.text.value,score:controls.score.value,photos:[...photos],operationId,suggested});
   d.close();toast('已暂存，点右下角继续写')
  }catch(e){if(e.message===draftLimit&&d.open)full();else{warning.textContent=e.message;warning.scrollIntoView({block:'nearest'})}}
  finally{busy=false;stash.disabled=save.disabled=false}
 }
 stash.onclick=keep;
 cancel.onclick=()=>{if(busy||d.dataset.saving)return;d.close()};
 const leave=()=>{if(!busy&&!d.dataset.saving){if(dirty())keep();else d.close()}};
 $('.modal-head [data-close]',d).onclick=leave;
 d.oncancel=e=>{e.preventDefault();leave()};
 d.addEventListener('click',e=>{
  if(e.target!==d)return;
  const r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){e.stopImmediatePropagation();leave()}
 },true);
 const locationBox=$('.footLocation',d);
 const options=document.createElement('div');
 options.className='nearNames';options.hidden=true;
 options.setAttribute('role','group');options.setAttribute('aria-label','附近地点');
 controls.name.closest('.field').after(options);
 function updateEdges(){
  options.classList.toggle('moreLeft',options.scrollLeft>1);
  options.classList.toggle('moreRight',options.scrollWidth-options.clientWidth-options.scrollLeft>1)
 }
 options.onscroll=updateEdges;
 const resize=new ResizeObserver(updateEdges);
 resize.observe(options);
 d.addEventListener('close',()=>resize.disconnect(),{once:true});
 // Native touch scrolling, plus drag-to-scroll for a mouse.
 let drag;
 options.onpointerdown=e=>{
  if(e.pointerType==='mouse'&&e.button===0&&options.scrollWidth>options.clientWidth)
   drag={id:e.pointerId,x:e.clientX,left:options.scrollLeft}
 };
 options.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId||!(e.buttons&1))return;
  const dx=e.clientX-drag.x;
  if(!drag.moved&&Math.abs(dx)<5)return;
  if(!drag.moved){options.setPointerCapture(e.pointerId);drag.moved=true}
  options.scrollLeft=drag.left-dx
 };
 options.onpointerup=options.onpointercancel=options.onlostpointercapture=()=>{drag=null};
 function refreshNames(){
  options.hidden=!options.childElementCount||!!(controls.name.value.trim()&&controls.name.value!==suggested);
  for(const b of options.children)b.setAttribute('aria-pressed',String(b.textContent===suggested))
 }
 let namesTicket=-1;
 function loadNames(){
  if(!coords||namesTicket===attempt)return;
  // Defer the lookup for saved or typed names until the field is cleared.
  if(controls.name.value.trim()&&controls.name.value!==suggested)return;
  namesTicket=attempt;
  nearbyNames(coords,attempt)
 }
 controls.name.addEventListener('input',()=>{suggested='';refreshNames();loadNames()});
 async function nearbyNames(fix,ticket){
  const saved=localPlaces().filter(p=>validPoint(p.coords));
  function drawNames(rows){
   if(!d.open||ticket!==attempt||id!==accountId())return;
   const unique=new Set();
   const ranked=[...rows,...saved].filter(p=>validPoint(p.coords)&&p.name?.trim()&&p.name.length<=45)
    .map(p=>({name:p.name.trim(),meters:111195*Math.hypot(p.coords[0]-fix[0],(p.coords[1]-fix[1])*Math.cos(fix[0]*Math.PI/180))}))
    .filter(p=>p.meters<=1000).sort((a,b)=>a.meters-b.meters);
   const buttons=[];
   for(const {name} of ranked){
    if(unique.has(name))continue;
    unique.add(name);
    const b=document.createElement('button');
    b.type='button';b.textContent=name;b.title=name;
    b.onclick=()=>{
     if(ticket!==attempt||controls.name.value.trim()&&controls.name.value!==suggested)return;
     suggested=name;controls.name.value=name;controls.name.setCustomValidity('');refreshNames()
    };
    buttons.push(b);
    if(buttons.length===5)break
   }
   options.replaceChildren(...buttons);refreshNames();requestAnimationFrame(updateEdges)
  }
  drawNames([]);
  if(!navigator.onLine)return;
  try{
   const result=await placeResults({nearby:true,near:fix.map(n=>+n.toFixed(3))});
   if(result.rows?.length)drawNames(result.rows)
  }catch{/* Suggestions are optional. Keep local names available offline. */}
 }
 let attempt=0;
 function selectPoint(next,label){
  if(!d.open||id!==accountId()||!validPoint(next))return;
  if(!label&&coords&&Math.abs(next[0]-coords[0])+Math.abs(next[1]-coords[1])<0.00001)return;
  attempt++;options.scrollLeft=0;options.replaceChildren();options.hidden=true;
  coords=next;
  if(!controls.name.value.trim()||controls.name.value===suggested){
   suggested=(label||'').slice(0,45);
   controls.name.value=suggested;
   controls.name.setCustomValidity('')
  }else suggested='';
  showLocation()
 }
 function showLocation(status='missing'){
  $('form',d).noValidate=!coords;
  if(coords){
   locationBox.innerHTML=button(pinHeader(coords),'moveFoot','pinHeader');
   bind(locationBox,'moveFoot',()=>pickFootLocation(coords,selectPoint));
   loadNames();
   return
  }
  const loading=status==='loading';
  const title=loading?'正在获取当前位置…':status==='failed'?'未能获取当前位置':'尚未选择位置';
  locationBox.innerHTML='<div class="locPanel"><div class="locStatus"><i class="'+(loading?'locPulse':'')+'"></i><strong>'+title+'</strong>'+
   (loading?'':button(status==='failed'?'重新获取':'定位','retryGPS','plain'))+
   '</div><div class="locActions">'+button(ic('search')+'搜索地点','findPlace')+button('◎ 地图选点','pickPlace')+'</div></div>';
  if(!loading)bind(locationBox,'retryGPS',locateHere);
  bind(locationBox,'findPlace',()=>openPlaceSearch(localPlaces(),selectPoint));
  bind(locationBox,'pickPlace',()=>{
   const c=atlas?.getCenter()?.wrap();
   pickFootLocation(c?[c.lat,c.lng]:[34.38116,108.97183],selectPoint,atlas?.getZoom()||15)
  })
 }
 async function locateHere(){
  const ticket=++attempt;
  showLocation('loading');
  let fix;
  try{fix=await currentPosition()}catch{}
  if(!d.open||ticket!==attempt||id!==accountId())return;
  if(!validPoint(fix))return showLocation('failed');
  coords=fix;
  if(!draft)originalCoords=fix;
  showLocation()
 }
 if(!coords&&!draft&&!entry)locateHere();else showLocation();
 const file=$('input[type=file]',d),grid=$('.footGrid',d),save=$('.modal-foot .primary',d);
 const warning=document.createElement('small');warning.setAttribute('role','alert');$('.placeForm',d).append(warning);
 let busy=false;
 function draw(){
  grid.innerHTML=photos.map((src,j)=>'<div class="footThumb"><img alt="照片 '+(j+1)+'"><button type="button" aria-label="移除照片 '+(j+1)+'">×</button></div>').join('');
  grid.querySelectorAll('img').forEach((img,i)=>{
   if(photos[i].startsWith('media:')||heifPhoto(photos[i]))img.dataset.media=photos[i];else img.src=photos[i]
  });
  wirePhotoOrder(grid,photos,draw);

  $('.addPhoto span',d).textContent=photos.length===9?'已满 9 张，移除后可添加':'＋ 添加照片 · '+photos.length+' / 9';
  file.disabled=photos.length>=9
 }
 file.onchange=async()=>{
  const files=[...file.files];file.value='';
  warning.textContent='';if(photos.length+files.length>9){warning.textContent='每条足迹最多 9 张照片，请减少选择数量。';return}
  busy=true;stash.disabled=save.disabled=file.disabled=true;grid.inert=true;
  try{const added=[];for(const f of files)added.push(await originalFile(f));if(d.open&&owner===me())photos.push(...added)}
  catch(e){warning.textContent=e.message}finally{busy=false;grid.inert=stash.disabled=save.disabled=false;draw()}
 };draw()
}
function place(p,focus=false){
 if(p.pending){const view=sheet('本机足迹',footContent(p,'local',true));wireFoot(view,p,'local',view);return}
 const d=form('足迹详情',footContent(p,'detail',true)+'<textarea class="footReply" required name=text maxlength=701 placeholder="给这条足迹写评论"></textarea>',(v,d)=>send({op:'comment',id:p.id,text:v.text},d),'发送评论');
 wireFoot(d,p,'detail',d);if(focus)$('textarea',d).focus()
}

function withScene(style={}){return !style.photo&&[0,1,2,4,5].includes(style.scene)?{...style,photo:'./assets/sample'+style.scene+'.jpg'}:style}
function scenePicker(box,style,onchange,ratio=5/3,showColors=true){
 function draw(){
 box.innerHTML='<h3 class=sheet-title>背景图片</h3><div class=sceneGrid>'+[[5,'星空'],[0,'湖畔'],[1,'山谷'],[4,'落日'],[2,'远行']].map(([i,n])=>button('<img src="./assets/sample'+i+'.jpg">'+n,'scene'+i,style.scene===i&&!style.photo?'chosen':'')).join('')+button(style.photo?'更换照片':'选择照片','pic',style.photo?'chosen':'')+ '</div>'+(withScene(style).photo?`${field('高斯模糊 · 0 为清晰',`<input id="card-blur" aria-label="照片高斯模糊" type="range" min="0" max="30" value="${style.blur||0}"><output id="blur-value">${style.blur||0} / 30</output>`)}${field('照片遮罩 · 保持文字清晰',`<input id="shade" type="range" min="15" max="80" value="${style.shade||40}" aria-label="照片遮罩">`)}${button('移除图片，使用底色','remove-photo','full')}`:'')+(showColors?'<div class="row between"><h3 class=sheet-title>底色</h3>'+button('调整配色','customColors','plain')+'</div><div class=swatches>'+cardPalette().map((c,i)=>'<button type=button data-swatch="'+i+'" aria-label="'+THEMES[i]+'" style="background:'+c+'" class="'+((style.theme||0)===i?'chosen':'')+'"></button>').join('')+'</div>':'');
 const update=()=>{draw();onchange()};
 bind(box,'customColors',()=>editCardPalette(update));
 bind(box,'remove-photo',()=>{delete style.photo;delete style.scene;delete style.photoRef;update();});const blur=$('#card-blur',box);if(blur)blur.oninput=()=>{style.blur=+blur.value;$('#blur-value',box).textContent=blur.value+' / 30';onchange();};const shade=$('#shade',box);if(shade)shade.oninput=()=>{style.shade=+shade.value;onchange();};
 for(let i of [0,1,2,4,5])bind(box,'scene'+i,()=>{delete style.photo;delete style.photoRef;style.scene=i;update()});
 bind(box,'pic',()=>cropPhoto(ratio,photo=>{delete style.scene;delete style.photoRef;style.photo=photo;update()}));
 box.querySelectorAll('[data-swatch]').forEach(b=>b.onclick=()=>{style.theme=+b.dataset.swatch;update()})
 }draw()
}
const prefKeys=['cardColors','names','partnerName','appearance','customTags','anniversaryDetailStyle','milestoneLibrary','widgetDefault'];
const initializingPrefs=new Set();let queue=Promise.resolve(),mediaMemory=new Map();
const pendingPrefs=new Map();
const accentKey=id=>'pending-accent:'+id;
let accentTimer,accentSaving=false;
function chooseAccent(color){
 if((localStorage.getItem('duoAccent')||'')===color)return;
 localStorage.setItem('duoAccent',color);paintAccent();
 if(!me())return;
 localStorage.setItem(accentKey(me()),color);
 clearTimeout(accentTimer);accentTimer=setTimeout(flushAccent,280)
}
async function flushAccent(){
 const id=me();
 if(!id||accentSaving||!navigator.onLine||cloud.authRequired)return;
 const key=accentKey(id),color=localStorage.getItem(key);
 if(color===null)return;
 accentSaving=true;
 try{
  await duoRequest({op:'prefs',patch:{accent:color}});
  if(localStorage.getItem(key)===color)localStorage.removeItem(key)
 }catch(e){
  if(id===me())tip('主题色已保存在本机，稍后重试同步')
 }finally{
  accentSaving=false;
  const next=localStorage.getItem(key);
  if(id!==me()||(next!==color&&next!==null))flushAccent()
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushAccent()});
window.addEventListener('online',flushAccent);
function savePrefs(a,b){let changes={};for(let k of prefKeys)if(JSON.stringify(a[k])!==JSON.stringify(b[k]))changes[k]=clone(b[k]??null);if(changes.cardColors){jobs.add({op:'prefs',patch:{cardColors:changes.cardColors}}).catch(tip);delete changes.cardColors}if(Object.keys(changes).length)syncPrefs(changes)}
window.addEventListener('favorites',e=>syncPrefs({favorites:e.detail}));
function syncPrefs(patch){
 const id=me();if(!id)return;
 const keys=Object.keys(patch),token=Symbol();
 for(const k of keys)pendingPrefs.set(id+':'+k,token);
 const latest=k=>pendingPrefs.get(id+':'+k)===token;
 return queue=queue.then(async()=>{
  if(me()!==id)return;
  const fields=Object.fromEntries(keys.filter(latest).map(k=>[k,patch[k]]));
  if('accent' in fields)fields.accent=localStorage.getItem('duoAccent')||'';
  const action={op:'prefs',patch:fields};
  await packMedia(action);
  if(me()!==id)return;
  for(const k in fields)if(!latest(k))delete fields[k];
  if('accent' in fields&&fields.accent!==(localStorage.getItem('duoAccent')||''))delete fields.accent;
  if(Object.keys(fields).length)await duoRequest(action)
 }).catch(tip).finally(()=>{for(const k of keys)if(latest(k))pendingPrefs.delete(id+':'+k)})
}
async function packMedia(a){
 const owner=accountId();
 function same(){if(!owner||accountId()!==owner)throw Error('账号已切换')}
 async function pack(src){if(!src?.startsWith('data:image/'))return src;let key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src))),n=>n.toString(16).padStart(2,'0')).join('');
 same();let path='/api/duo?media='+key;const check=await cloud.request(path+'&check=1');
 if(!check.exists){
  const total=Math.ceil(src.length/524288);
  for(let i=0;i<total;i++){same();if(!check.parts.includes(i))await cloud.request(path+'&part='+i,'POST',{total,chunk:src.slice(i*524288,(i+1)*524288)})}
 }
 same();mediaMemory.set('media:'+key,src);try{let cache=await caches.open('duo-photos-'+me());await cache.put('/cached-photo/'+key,new Response(src))}catch{}return 'media:'+key}
 if(a.src)a.src=await pack(a.src);
 if(a.photos)for(let i=0;i<a.photos.length;i++)a.photos[i]=await pack(a.photos[i]);
 for(const x of [a.patch?.widgetDefault,a.patch?.widgetDefault?.ownStyle])if(x?.photo)x.photo=await pack(x.photo)
}
async function unpack(src){if(!src?.startsWith('media:'))return src;if(!mediaMemory.has(src)){let user=me(),c=await caches.open('duo-photos-'+user),url='/cached-photo/'+src.slice(6),old=await c.match(url);if(old){let data=await old.text();mediaMemory.set(src,data);return data}const path='/api/duo?media='+src.slice(6);
 const first=await cloud.request(path);let parts=[first.chunk];
 for(let i=1;i<first.total;i++){if(user!==me())throw Error('账号已切换');parts.push((await cloud.request(path+'&part='+i)).chunk)}
 const v={src:parts.join('')};
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v.src))),n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==src.slice(6))throw Error('照片校验失败，请重新同步');
 if(user!==me())throw Error('账号已切换');if(v.src)await c.put(url,new Response(v.src));if(!v.src)throw Error('图片暂时无法读取');mediaMemory.set(src,v.src)}return mediaMemory.get(src)}
async function receive(v){
 let id=me(),prefsChanged=false;
 if(v.avatars)for(const u of people)v.avatars[u]=await unpack(v.avatars[u]);

 if(v.prefs){
 let prefs=v.prefs;
 for(const x of [prefs.widgetDefault,prefs.widgetDefault?.ownStyle])if(x?.photo)x.photo=await unpack(x.photo);
 if(me()!==id)return;
 if('favorites' in prefs&&!pendingPrefs.has(id+':favorites'))localStorage.setItem('lovenotes-emoji-favorites-v1',JSON.stringify(prefs.favorites));
 if(localStorage.getItem(accentKey(id))===null&&typeof prefs.accent==='string'&&/^(#[a-f0-9]{6})?$/i.test(prefs.accent)&&prefs.accent!==(localStorage.getItem('duoAccent')||'')){
  localStorage.setItem('duoAccent',prefs.accent);paintAccent()
 }
 let next={...state},changed=false;for(let k of prefKeys)if(k in prefs&&!(k==='cardColors'&&queued('prefs').length)&&!pendingPrefs.has(id+':'+k)&&state[k]!==prefs[k]&&JSON.stringify(state[k])!==JSON.stringify(prefs[k])){next[k]=prefs[k];changed=true}
 if(changed){await storage.write('root',structuredClone(next));state=next;widgets();applyTheme();prefsChanged=true}
 }
 if(id===me()&&(!pair||pair.rev<v.rev)){
 const joined=Object.entries(v.visits||{}).filter(([code,x])=>x?.ZYW&&x.CSX&&!x.votes?.[id]&&!(pair?.visits?.[code]?.ZYW&&pair.visits[code].CSX));
 if(joined.length){sharedCities=true;setTimeout(()=>toast('新点亮 '+joined.length+' 座共同城市，去「我们的足迹」确认是否同行'),350)}
 if(id==='CSX'&&v.palette?.shared?.slots.some((x,i)=>x.pending&&pair?.palette?.shared?.slots[i]?.pending!==x.pending))setTimeout(()=>toast('ZYW 申请改色，请到设置 · 环游中国配色审核'),400);
 pair=v.partial?{...pair,...v}:v;
 if(v.palette){
  document.querySelectorAll('.mapSample i').forEach((chip,i)=>chip.style.background=tripColors()[i]);
 }
 if(v.places||v.avatars)atlas?.updatePlaces?.(localPlaces(),!!v.avatars);
 if(v.visits||v.palette)atlas?.updateCities?.(Object.keys(v.visits||{}),!!v.palette);
 await idbPair(id,pair).catch(()=>{})}
 return prefsChanged
}


function idbPair(id,value){return new Promise((resolve,reject)=>{const key='duo-v2:'+id,tx=db.transaction('data',value===undefined?'readonly':'readwrite'),store=tx.objectStore('data');let q=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);tx.oncomplete=()=>resolve(q.result);tx.onabort=()=>reject(tx.error)})}
function mediaAttr(src){return src.startsWith('media:')||heifPhoto(src)?'data-media="'+esc(src)+'"':'src="'+esc(src)+'"'}
async function viewMedia(sources,i){try{openPhotoGallery(sheet,sources,i,unpack)}catch(e){tip(e)}}
async function showMedia(img){
 const ref=img.dataset.media;
 try{
  const hit=ref.startsWith('media:')&&await mediaPreview(ref);
  if(!img.isConnected||img.dataset.media!==ref)return;
  const url=hit||await displaySource(await unpack(ref));
  if(img.isConnected&&img.dataset.media===ref)img.src=url
 }catch(e){if(img.isConnected){img.alt='无法预览，点开可保存原图';if(ref.startsWith('media:'))tip(e)}}
}
const visibleMedia=new IntersectionObserver(items=>{
 for(const x of items)if(x.isIntersecting){visibleMedia.unobserve(x.target);showMedia(x.target)}
},{rootMargin:'300px 0px'});
new MutationObserver(records=>{
 for(const r of records){
  if(r.target.closest?.('#atlas'))continue;
  for(const n of r.addedNodes)if(n.nodeType===1){
   if(n.matches('[data-media]'))visibleMedia.observe(n);
   n.querySelectorAll('[data-media]').forEach(e=>visibleMedia.observe(e))
  }
 }
}).observe(document.body,{childList:true,subtree:true});

const searchGlyph='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
const matchesText=(values,q)=>!q||values.join(' ').toLowerCase().includes(q.toLowerCase());
let wishFilter=0,wishQuery='';
function wishOrder(a,b){
 return Number(a.done.length===2)-Number(b.done.length===2)||(Number(a.createdAt)||Infinity)-(Number(b.createdAt)||Infinity)||a.id.localeCompare(b.id)
}
const wishTime=t=>t?new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).replaceAll('/','-'):'未记录';
function wishDates(w){
 const times=[['创建',wishTime(w.createdAt)]];
 if(w.editedAt)times.push(['最后修改',wishTime(w.editedAt)]);
 if(w.done.length===2){
  const days=w.createdAt&&w.completedAt?Math.max(0,Math.floor((Date.parse(w.completedAt)-w.createdAt)/86400000)):null;
  times.push(['完成',wishTime(w.completedAt)],['历时',days===null?'未记录':days?days+' 天':'不足 1 天'])
 }
 return times
}
function compactWishDates(dates){
 return dates.filter(([k])=>k==='创建'||k==='完成')
  .map(([k,v])=>'<span>'+k+'：'+esc(v.split(' ')[0])+'</span>').join('')
}
function drawWishes(m){
 const all=[...(pair?.wishes||[]),...queued("wish").map(j=>({id:j.action.operationId,createdAt:j.created,owner:me(),name:j.action.name,pending:true,done:[],locks:[]}))].sort(wishOrder),finished=all.filter(w=>w.done.length===2);
 m.insertAdjacentHTML('beforeend','<section class="wishBoard"><div class="wishHead"><div class="row between"><h2>一起实现</h2><small>已完成 '+finished.length+' / '+all.length+'</small></div><progress max="'+(all.length||1)+'" value="'+finished.length+'"></progress><label class="wishSearch">'+searchGlyph+'<input type="search" placeholder="搜索心愿、创建人或日期" aria-label="搜索心愿"></label><div class="wishTabs">'+['全部','未完成','已完成'].map((name,i)=>button(name,'wf'+i)).join('')+'</div></div><div class="wishList"></div></section>');
 const head=$('.wishHead',m),input=$('input',head),list=$('.wishList',m),tabs=[...head.querySelectorAll('button')];
 input.value=wishQuery;input.oninput=()=>{wishQuery=input.value;draw()};
 tabs.forEach((t,i)=>t.onclick=()=>{const step=i-wishFilter;wishFilter=i;draw();slideIn(list,step)});

 function draw(){
  const bar=$('.wishTabs',head),prev=tabs[wishFilter].classList.contains('chosen')?null:tabPosition(bar);
  tabs.forEach((t,i)=>{t.classList.toggle('chosen',i===wishFilter);t.setAttribute('aria-pressed',String(i===wishFilter))});
  markTab(bar,prev)
  list.replaceChildren();
  for(const w of all){
   const complete=w.done.length===2,checked=w.done.includes(me());
   if(wishFilter&&(wishFilter===2)!==complete)continue;
   const dates=wishDates(w);
   if(!matchesText([w.name,w.owner,...dates.map(x=>x[1])],wishQuery.trim()))continue;
   const a=document.createElement('article');
   const desc=w.pending?'待同步':w.deleteRequest?(w.owner===me()?'待处理删除申请':'已申请删除'):complete?'已实现':checked?'等对方确认':w.done.length?'等你确认':'待两人确认';
   a.className='panel task'+(complete?' achieved':'');
   a.innerHTML=button(checked?'✓':'','done','tick'+(checked?' ticked':''))+'<div class="grow"><strong>'+esc(w.name)+'</strong><div class="taskMeta">'+avatar(w.owner)+esc(w.owner)+'<span>·</span>'+desc+(complete?'<span>· 历时 '+esc(dates.at(-1)[1])+'</span>':'')+(w.locks.length?ic('lock'):'')+'</div><div class="wishDates">'+compactWishDates(dates)+'</div></div>'+button('','more','plain');
   const check=$('[data-act=done]',a),more=$('[data-act=more]',a);
   more.setAttribute('aria-label','心愿详情');
   check.setAttribute('aria-label',checked?'撤销我的确认':'确认完成');check.setAttribute('aria-pressed',checked);
   if(w.pending){check.disabled=true;a.onclick=pendingPanel;list.append(a);continue}
   check.onclick=()=>{
    const act=async()=>{
     if(check.disabled)return;check.disabled=true;check.classList.add('savingWish');
     try{await send({op:'done',id:w.id,checked:!checked})}
     finally{check.disabled=false;check.classList.remove('savingWish')}
    };
    checked?confirmAction('撤销完成确认？','心愿将回到未完成列表。',act):act()
   };
   a.onclick=e=>{
    if(e.target.closest('.tick')||e.detail&&e.clientX>0&&e.clientX<=check.getBoundingClientRect().right+6)return;
    wishDetail(w)
   };
   list.append(a)
  }
  if(!list.childElementCount)list.innerHTML='<p class="help">'+(wishQuery.trim()?'没有找到这条心愿':['许下第一个心愿吧','心愿都实现啦','等你们一起确认第一件心愿'][wishFilter])+'</p>'
 }
 draw()
}
function wishDetail(w){
 const user=me(),d=sheet('心愿详情','<div class="wishInfo"></div>','<button type="button" data-close>关闭</button>'+button('确认','applyWish','primary'));
 const info=$('.wishInfo',d),apply=$('[data-act=applyWish]',d);
 let draft=null,original=w.name,version=w.version||0,busy=false,asking=false;
 const dirty=()=>draft!==null&&draft.trim()!==original;
 const close=d.close.bind(d);
 const warn=text=>$('[role=status]',info).textContent=text;
 function updateButton(){
  apply.textContent=dirty()?'更新':'确认';
  apply.disabled=busy||dirty()&&!draft.trim()
 }
 // The Android back button and sheet backdrop both call close() directly.
 d.close=()=>{
  if(busy||asking)return;
  if(!dirty())return close();
  asking=true;
  const prompt=sheet('放弃修改？','心愿内容还没更新，离开后将丢失这次修改。','<button type="button" data-close>继续编辑</button>'+button('放弃修改','discardWish','primary'));
  prompt.onclose=()=>{asking=false;if(d.open)$('textarea',info)?.focus()};
  bind(prompt,'discardWish',()=>{prompt.close();close()})
 };
 d.oncancel=e=>{e.preventDefault();d.close()};
 $('form',d).onsubmit=e=>e.preventDefault();
 const unload=e=>{if(dirty()){e.preventDefault();e.returnValue=''}};
 window.addEventListener('beforeunload',unload);
 d.addEventListener('close',()=>window.removeEventListener('beforeunload',unload),{once:true});

 async function commit(action){
  if(busy||user!==me())return;
  busy=true;updateButton();
  const field=$('textarea',info);
  if(field)field.readOnly=true;
  d.querySelector('.sendFailure')?.remove();
  try{
   if(!await send({id:w.id,...action},d,{keepOpen:true}))return;
   const current=pair?.wishes.find(item=>item.id===w.id);
   if(!current||user!==me())return close();
   w=current;
   if(action.op==='editWish')draft=null;
   if(draft===null||!dirty()){original=w.name;version=w.version||0;draft=null}
   paint();
   if(action.op==='editWish')warn('心愿已更新');
   else if(dirty()&&version!==(w.version||0))warn('对方修改了这条心愿，请先复制你的文字，再重新打开。')
  }finally{
   busy=false;if(field)field.readOnly=w.locks.length>0;
   updateButton()
  }
 }
 function paint(){
  const mine=w.owner===user,locked=w.locks.length>0,myLock=w.locks.includes(user),req=w.deleteRequest;
  info.innerHTML='<h3>'+esc(w.name)+'</h3><dl class="wishHistory">'+wishDates(w).map(([k,v])=>'<dt>'+k+'：</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+people.map(u=>'<div class="row">'+avatar(u)+'<b class="grow">'+u+(u===w.owner?' · 创建人':'')+'</b><small>'+(w.done.includes(u)?'已确认':'待确认')+(w.locks.includes(u)?' · 已锁定':'')+'</small></div>').join('')+(req?'<div class="wishRequest">'+(mine?'对方申请删除这条心愿'+button('保留','keep','plain'):'删除申请已发送，等待对方处理')+'</div>':'')+button(myLock?'解除我的锁':'锁定心愿','lock','full')+'<div class="grid2">'+button('修改','editWish')+button(mine?(req?'同意删除':'删除'):req?'已申请':'申请删除','del')+'</div><small role="status"></small>';
  const heading=$('h3',info);
  heading.tabIndex=-1;heading.focus({preventScroll:true});
  function edit(){
   if(draft===null)draft=w.name;
   const field=document.createElement('textarea');
   field.maxLength=150;field.setAttribute('aria-label','心愿');field.value=draft;field.readOnly=locked;
   field.oninput=()=>{draft=field.value;updateButton();warn(draft.trim()?'':'心愿不能为空')};
   heading.replaceWith(field);
   if(!locked)field.focus();
   if(locked)warn('已保留未更新的文字，解除所有锁后可以继续修改。')
  }
  if(draft!==null)edit();
  bind(d,'lock',()=>commit({op:'locks',checked:!myLock}));
  bind(d,'keep',()=>commit({op:'declineDelete',version:w.version||0,requestAt:req.at}));
  function guarded(key,fn){
   const el=$('[data-act='+key+']',d);
   el.dataset.locked=String(locked);
   el.onclick=()=>{
    if(busy)return;
    if(locked){warn('心愿已锁定，请先解除所有锁，再修改或删除。');return}
    fn()
   }
  }
  guarded('editWish',()=>{if(draft===null)edit();else $('textarea',info).focus()});
  apply.onclick=()=>{
   if(!dirty())return d.close();
   if(locked)return warn('请先解除所有心愿锁，再更新内容。');
   if(draft.trim())commit({op:'editWish',version,name:draft.trim()})
  };
  guarded('del',()=>{
   if(dirty())return warn('请先更新心愿，或放弃修改后再操作。');
   if(!mine&&req)return;
   const confirm=sheet(mine?'删除这条心愿？':'申请删除心愿',mine?'删除后无法恢复。':'对方同意后，这条心愿才会删除。','<button type="button" data-close>取消</button>'+button(mine?'确认删除':'发送申请','confirm','primary'));
   bind(confirm,'confirm',async()=>{
    await send({id:w.id,version:w.version||0,op:mine?'delete':'requestDelete',requestAt:req?.at},confirm);
    if(confirm.dataset.saved)close()
   })
  });
  updateButton()
 }
 paint()
}
async function mapNotice(reason,message){
 const key='map-notice-'+reason;
 if(Date.now()-Number(localStorage.getItem(key)||0)<86400000)return;
 localStorage.setItem(key,String(Date.now()));
 const text=message+'，已切换到免费搜索。';
 if(window.LoveNative)return sheet('足迹地图',esc(text));
 if('Notification' in window&&Notification.permission==='granted'&&navigator.serviceWorker){
  try{const reg=await navigator.serviceWorker.getRegistration();if(reg){await reg.showNotification('足迹地图',{body:text,tag:'map-fallback'});return}}catch{}
 }
 sheet('足迹地图',esc(text))
}
async function pickFootLocation(coords,accept,zoom=16,fromSearch=false){
 try{await mapLibraries()}catch(e){return tip(e)}
 const picker=sheet('地图选点','<div class="footPicker"></div><p class="help pickHint">轻点或拖动地图，让中心标记对准地点</p>','<button type=button data-close>返回</button>'+(fromSearch?'':button(ic('search')+'搜索','findPin','plain findPin'))+button('使用此位置','usePin','primary'));
 picker.classList.add('footOwned');
 let mini;
 try{
  mini=L.map($('.footPicker',picker),{minZoom:2,maxZoom:18}).setView(coords,zoom);
  picker.addEventListener('close',()=>mini.remove(),{once:true});
  L.maplibreGL({style:'https://tiles.openfreemap.org/styles/liberty',interactive:false}).addTo(mini);
 }catch{picker.close();return toast('地图无法加载，请返回搜索地点')}
 const center=()=>{const c=mini.getCenter().wrap();return [c.lat,c.lng]};
 let result;
 mini.on('click',e=>mini.panTo(e.latlng,{animate:false}));
 if(!fromSearch)bind(picker,'findPin',()=>openPlaceSearch(localPlaces(),(position,label)=>{
  if(!picker.open)return;
  result={position,label};
  mini.stop().setView(position,16,{animate:false});
  $('.pickHint',picker).textContent=label
 }));
 const matched=()=>result&&mini.distance(center(),result.position)<1;
 mini.on('moveend',()=>{
  if(result)$('.pickHint',picker).textContent=matched()?result.label:'轻点或拖动地图，让中心标记对准地点'
 });
 bind(picker,'usePin',()=>{mini.stop();const position=center();const label=matched()?result.label:"";picker.close();accept(position,label)})
}
function mapTools(m,map,places){
 const area=document.createElement('div');area.className='mapTools';area.innerHTML=button(ic('search')+' 搜索地点或足迹','lookup','grow')+button('◎ 当前位置','gps');$('#atlas',m).before(area);
 let marker;
 function point(coords,name,picked=false){
  if(!m.isConnected)return;
  seq++;marker?.remove();map.setView(coords,picked?map.getZoom():16);
  const action=button('＋ 标记这里','pin','primary');
  marker=L.marker(coords,{icon:L.divIcon({className:'chosenPin',html:'<i></i>',iconSize:[20,20]})}).addTo(map);
  const popup=document.createElement('div');popup.className='pinPopup';
  popup.innerHTML='<b>'+esc(name?.trim()||'地图选点')+'</b>'+action;
  bind(popup,'pin',()=>newPlace(coords,picked?'':name||'',null,null,!picked&&!!name));marker.bindPopup(popup,{className:'placePopup compactPin',maxWidth:200}).openPopup()
 }
 let seq=0;
 map.on('dragstart click zoomstart',()=>seq++);
 function fallback(){
  const saved=savedMapFix();
  point(saved||campus,saved?'上次定位':'陕西科技大学西安校区',!!saved)
 }
 point.locate=(auto=false)=>{
  const ticket=++seq,b=$('[data-act=gps]',m);
  const finish=(coords,name)=>{
   b.textContent='◎ 当前位置';
   if(ticket!==seq||!m.isConnected||atlas!==map||$('dialog[open]'))return;
   if(coords)return point(coords,name);
   if(auto)fallback();else toast('无法获取当前位置，请重试或手动选点')
  };
  b.textContent='定位中…';
  currentPosition().then(coords=>finish(coords,''),()=>finish())
 };
 bind(m,'gps',()=>point.locate());
 if(!views[0])setTimeout(async()=>{
  const owner=accountId();
  let granted=!!window.LoveNative;
  if(!granted)try{
   granted=(await navigator.permissions.query({name:'geolocation'})).state==='granted'
  }catch{/* Unsupported browsers require an explicit tap. */}
  if(!m.isConnected||atlas!==map||$('dialog[open]')||seq||owner!==accountId())return;
  if(granted)point.locate(true);else fallback()
 },0);
 function manual(search){
  const c=map.getCenter().wrap();
  pickFootLocation([c.lat,c.lng],(coords,label)=>{
   if(!m.isConnected||atlas!==map)return;
   search?.close();newPlace(coords,label,null,null,!!label)
  },map.getZoom(),!!search)
 }
 point.start=()=>{
  if(!me())return openLogin();
  ++seq;
  const d=sheet('新增足迹','<p class="locQuestion">用你现在的位置记录足迹吗？</p>',button('搜索地点','searchInstead')+button('用当前位置','useCurrent','primary'));
  d.classList.add('footOwned');
  bind(d,'searchInstead',()=>{d.close();searchPlaces(true)});
  bind(d,'useCurrent',()=>{d.close();newPlace(null)})
 };
 bind(m,'lookup',()=>searchPlaces());
 function searchPlaces(create=false){
  ++seq;
  openPlaceSearch(places,(coords,name)=>{
   if(create)return newPlace(coords,name,null,null,!!name);
   point(coords,name);scrollPage(0)
  },manual)
 }
 return point;
}
// Keep only recent successful searches in memory. Share in-flight requests.
const recentPlaces=new Map();
function placeResults(params){
 const key=JSON.stringify([accountId(),params]),cached=recentPlaces.get(key);
 if(cached&&cached.until>Date.now())return cached.task;
 const task=cloud.request('/api/search-place','POST',params);
 const drop=()=>{if(recentPlaces.get(key)?.task===task)recentPlaces.delete(key)};
 recentPlaces.set(key,{task,until:Date.now()+300000});
 if(recentPlaces.size>24)recentPlaces.delete(recentPlaces.keys().next().value);
 task.then(r=>{if(!r.rows?.length||r.unavailable)drop()},drop);
 return task
}
function openPlaceSearch(places,point,manual){

  if(!me())return openLogin();
  const d=sheet('查找地点','<div class="placeSearch"><div class="cityField"><span>城市</span><input id=searchCity aria-label="搜索城市" autocomplete=off enterkeyhint=next placeholder="留空优先附近"><button type=button id=nearby>不限城市</button></div><div id=cityOptions hidden></div><div class="row"><input class=grow type=search maxlength=100 required placeholder="商铺、地标或足迹"><button class=primary>搜索</button></div>'+button('◎  在地图上选点','searchMap','chooseOnMap')+'</div><p class=help id=provider>点击搜索才联网。未指定城市时仅定位一次。</p><div id=found></div>');
  const box=$('#found',d),input=$('input[type=search]',d),cityInput=$('#searchCity',d),submit=$('.primary',d);
  let requestId=0;
  let boundaries;
  const list=(geo?Promise.resolve(geo):fetch('./vendor/maps/cities.json').then(r=>r.json())).then(data=>{
   boundaries=data.features;
   const entries=data.features.map(f=>f.properties).filter(x=>x.name&&x.center);
   return entries
  }).catch(()=>[]);
  const info=$('#provider',d);
  const providerHint={platform:'高德 10009 · 请换用「Web 服务」类型的 Key',invalidKey:'高德 Key 无效，请检查服务配置',expired:'高德免费期保护已生效',limit:'高德额度保护已生效',empty:'高德未找到',error:'高德暂不可用',busy:'高德暂时繁忙',off:'高德未启用'};
  let submitted=false;
  cloud.request('/api/place-status').then(({mode})=>{if(mode!=='ready'&&providerHint[mode])mapNotice(mode,providerHint[mode]);
   if(!submitted)info.textContent=(mode==='ready'?'优先高德地图，必要时切换至 OpenStreetMap Nominatim':(providerHint[mode]||'高德暂不可用')+' · 当前使用 OpenStreetMap Nominatim')+'。点击搜索才联网。';
  }).catch(()=>{});
  function row(name,coords){const b=document.createElement('button');b.type='button';b.className='duoLink result';b.textContent=name;b.onclick=()=>{d.close();point(coords,name.split(/[,，]/)[0].trim())};box.append(b)}
  function local(){
   ++requestId;box.replaceChildren();submit.disabled=false;submit.textContent='搜索';
   const q=input.value.trim().toLowerCase();
   if(cityInput.value.trim())return;
   for(const p of places)if(p.name.toLowerCase().includes(q))row(p.name,p.coords)
  }
  d.classList.add('placeDialog','footOwned');
  if(!manual)$('[data-act=searchMap]',d).remove();
  else bind(d,'searchMap',()=>{document.activeElement?.blur();choices.hidden=true;manual(d)});
  const choices=$('#cityOptions',d),vv=window.visualViewport;
  function fit(){
   d.style.setProperty('--vhSearch',(vv?.height||innerHeight)+'px');
   d.style.top=(vv?.offsetTop||0)+'px';
  }
  fit();
  vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);
  d.addEventListener('close',()=>{vv?.removeEventListener('resize',fit);vv?.removeEventListener('scroll',fit)},{once:true});
  function selectCity(name){
   cityInput.value=name;choices.hidden=true;local();input.focus()
  }
  let suggestion=0;
  async function suggest(){
   const ticket=++suggestion;
   const cities=await list;
   if(ticket!==suggestion)return;
   if(!d.open||document.activeElement!==cityInput)return;
   const q=cityInput.value.trim();
   choices.replaceChildren();
   for(const {name} of cities){
    if(!name.includes(q))continue;
    const b=document.createElement('button');
    b.type='button';b.textContent=name;
    b.onpointerdown=e=>{if(e.pointerType==='mouse')e.preventDefault()};
    b.onclick=()=>selectCity(name);choices.append(b)
   }
   choices.hidden=!choices.childElementCount;choices.scrollTop=0;
  }
  let contact;
  choices.addEventListener('touchstart',e=>{
   const t=e.touches[0];
   contact=e.touches.length===1&&e.target.closest('button')?{x:t.clientX,y:t.clientY,name:e.target.textContent}:null
  },{passive:true});
  choices.addEventListener('touchend',e=>{
   const t=e.changedTouches[0],start=contact;contact=null;
   if(!start||Math.hypot(t.clientX-start.x,t.clientY-start.y)>8)return;
   e.preventDefault();selectCity(start.name)
  },{passive:false});
  $('#nearby',d).onclick=()=>selectCity('');
  cityInput.onfocus=suggest;cityInput.oninput=()=>{local();suggest()};
  cityInput.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();selectCity(choices.childElementCount===1?choices.firstChild.textContent:cityInput.value)}};
  input.onfocus=()=>choices.hidden=true;
  input.oninput=local;local();input.focus();
  function locate(){
   return new Promise(resolve=>{
    if(!navigator.geolocation)return resolve(null);
    const owner=accountId(),timer=setTimeout(()=>resolve(null),1600);
    const failed=()=>{clearTimeout(timer);resolve(null)};
    try{navigator.geolocation.getCurrentPosition(p=>{
     clearTimeout(timer);
     resolve(owner===accountId()?rememberFix([p.coords.latitude,p.coords.longitude]):null)
    },failed,{timeout:1600,maximumAge:0})}catch{failed()}
   })
  }
  $('form',d).onsubmit=async e=>{
   e.preventDefault();const query=input.value.trim(),city=cityInput.value.trim();if(!query||submit.disabled)return;
   const id=++requestId,seen=new Set(),exclude=[];let source,page=1,near,cityId,nationwide=false;
   submitted=true;choices.hidden=true;document.activeElement?.blur();submit.disabled=true;box.replaceChildren();
   const active=()=>d.open&&id===requestId;
   async function next(btn){
    if(!active())return;
    if(btn){btn.disabled=true;btn.textContent='查找中…'}
    try{
     let data=await placeResults({query,cityId,near:nationwide?undefined:near,nationwide,page,source,exclude:[...exclude],progressive:true});
     if(!active())return;
     if(data.supplement){
      info.textContent='已找到附近地点，正在补充全国结果…';
      for(const x of data.rows){seen.add(x.coords.join(',')+x.name);row(x.name,x.coords)}
      try{
       const wide=await placeResults({query,nationwide:true,page:1,source:'amap'});
       if(wide.rows?.length)data=wide;
      }catch{/* Nearby matches remain usable when the wider query fails. */}
     }
     if(!active())return;
     btn?.remove();source=data.source;page++;nationwide ||= !!data.nationwide;
     if(source==='osm'&&['limit','expired','error','platform','invalidKey','off','busy'].includes(data.reason))mapNotice(data.reason,providerHint[data.reason]);
     if(data.unavailable)throw Error('搜索服务暂不可用，请在地图上点选。');
     info.textContent=(city||(nationwide?'全国搜索':'附近优先'))+' · '+(source==='amap'?'高德地图':(providerHint[data.reason]?providerHint[data.reason]+' · ':'')+'© OpenStreetMap 贡献者 · Nominatim');
     for(const x of data.rows){
      if(x.ref)exclude.push(x.ref);
      const key=x.coords.join(',')+x.name;if(seen.has(key))continue;
      seen.add(key);row(x.name,x.coords);
      if(nationwide&&x.name.split(/[,，]/)[0].trim().toLowerCase()===query.toLowerCase()&&page===2)box.prepend(box.lastElementChild)
     }
     if(!box.children.length)box.textContent='未找到匹配地点，试试街道名或其他关键词。';
     if(data.more){
      const more=document.createElement('button');more.type='button';more.className='morePlace';more.textContent='加载更多';more.onclick=()=>next(more);box.append(more)
     }
    }catch(err){if(active()){info.textContent=err.message?.includes('同步服务')?'地点查询暂不可用，请重试或在地图上点选。':err.message;if(btn){btn.disabled=false;btn.textContent='重试加载'}}}
   }
   try{
    if(city){
     const options=await list;
     const found=options.find(x=>x.name===city)||options.find(x=>x.name===city+'市');
     if(!found)throw Error('请从城市列表中选择完整城市名。');
     cityId=found.adcode;
    }else{submit.textContent='定位中';near=await locate();nationwide=!near}
    if(!active())return;
    submit.textContent='查找中';info.textContent=city?'正在搜索'+city+'…':nationwide?'正在搜索全国地点…':'正在搜索附近地点…';
    for(const p of places){
     if(!p.name.toLowerCase().includes(query.toLowerCase()))continue;
     if(near?Math.hypot(p.coords[0]-near[0],(p.coords[1]-near[1])*Math.cos(near[0]*Math.PI/180))<.225:!cityId||insideCity(p.coords,cityId)){
      row(p.name,p.coords)
     }
    }
    await next()
   }catch(err){if(active())info.textContent=err.message}finally{if(active()){submit.disabled=false;submit.textContent='搜索'}}
  }
  function insideCity([y,x],id){
   const shape=boundaries?.find(f=>f.properties.adcode===id)?.geometry;
   if(!shape)return false;
   const hit=ring=>{
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
     const [a,b]=ring[i],[c,d]=ring[j];
     if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside
    }
    return inside
   };
   return (shape.type==='Polygon'?[shape.coordinates]:shape.coordinates).some(([outer,...holes])=>hit(outer)&&!holes.some(hit))
  }
}
const conflictSeen=new Set();
function moodIndex(n){return Number.isInteger(n.pair)?15+n.pair+6*((n.pairVariant||1)-1):n.mood}
function compareLocal(){
 if(!cloud.reviewIndexReady||!state.notes?.length)return;
 const owned=Object.values(cloud.state.items).filter(n=>n.owner===cloud.session.user.id&&n.note&&!n.placeholder&&!n.unavailable);
 const stamp=n=>n.date?.replace(' ','T').slice(0,16);
 for(const local of state.notes){
 const key=me()+':'+local.id+':'+(local.modifiedAt||local.date);
 if(conflictSeen.has(key))continue;
 const matches=owned.filter(n=>n.id===local.id||stamp(n.note)===stamp(local));
 if(!matches.length)continue;
 const same=matches.some(({note:n})=>stamp(n)===stamp(local)&&n.text===local.text&&moodIndex(n)===moodIndex(local)&&(n.tiger!==false)===(local.tiger!==false)&&JSON.stringify(n.photos||[])===JSON.stringify(local.photos||[]));
 if(same||localStorage.getItem('keep-local:'+key))continue;
 conflictSeen.add(key);
 const d=sheet('发现可能不同的日记','<p>'+esc(local.date)+'</p><h3>本机</h3><p>'+esc(local.text)+' · '+(local.photos?.length||0)+' 张照片</p><h3>同步端</h3>'+matches.map(({note:n})=>'<p>'+esc(n.text)+' · '+(n.photos?.length||0)+' 张照片</p>').join('')+'<div class=stack>'+button('保留两份，本机另存到私人日记','copy','primary')+button('使用同步版本，本机仅保留备份','keep')+'</div>');
 bind(d,'keep',()=>{localStorage.setItem('keep-local:'+key,'1');d.close()});bind(d,'copy',async()=>{try{await cloud.save({...local,id:uid()},'private');d.close()}catch(e){tip(e)}});return
 }
}
function checkConflicts(){
 if(!me()||cloud.authRequired||cloud.busy||storage.needsReview||document.querySelector('dialog[open]'))return;
 for(const [id,p] of Object.entries(cloud.state.pending)){
  if(!p.conflict||conflictSeen.has(p.operationId))continue;
  const remote=cloud.state.items[id],n=remote?.note;
  if(remote?.placeholder||remote?.unavailable)continue;
  const same=n&&p.note&&remote.scope===p.scope&&remote.owner===cloud.session.user.id&&n.text===p.note.text&&n.date.replace(' ','T')===p.note.date&&n.tiger===p.note.tiger&&moodIndex(n)===moodIndex(p.note)&&JSON.stringify(n.photos||[])===JSON.stringify(p.note.photos||[]);
  conflictSeen.add(p.operationId);
  if(same){cloud.discard(id);return}
  const d=sheet('这篇日记有两个版本','<h3>本机</h3><p>'+esc(p.deleted?'申请删除':p.note.text)+' · '+(p.note?.photos?.length||0)+' 张照片</p><h3>同步端</h3><p>'+esc(n?.text||'已删除或仅有照片')+' · '+(n?.photos?.length||0)+' 张照片</p><div class=stack>'+(p.deleted?'':button('保留两份，本机另存为新篇','both','primary'))+button('采用同步端版本','remote')+'</div>');
  bind(d,'both',()=>{if(cloud.state.pending[id]?.operationId===p.operationId)cloud.keepCopy(id);d.close()});
  bind(d,'remote',()=>{confirmAction('放弃这次本机修改？','保留云端版本。',()=>{if(cloud.state.pending[id]?.operationId===p.operationId){cloud.discard(id);d.close()}})});return
 }
 compareLocal();
}
document.addEventListener('close',()=>setTimeout(checkConflicts,120),true);


installPhotoFallback();
let widgetSnapshot;
boot();
function widgets(){
 if(!window.LoveNative)return;
 let {events,featured,widgetDefault,names,appearance,milestoneLibrary}=state;
 const custom=x=>x&&state.cardColors?{...x,personalTone:cardTone(x),paleInk:paleInk(x)}:x;
 if(state.cardColors){
  events=events.map(x=>({...x,cardStyle:custom(x.cardStyle||{})}));
  if(widgetDefault)widgetDefault={...custom(widgetDefault),ownStyle:custom(widgetDefault.ownStyle)}
 }
 let body=JSON.stringify({events,featured,widgetDefault,names,appearance,milestoneLibrary});
 if(body!==widgetSnapshot&&LoveNative.widgets(body))widgetSnapshot=body;
}
async function nativeStart(){
 if(!window.LoveNative)return;
 if(!localStorage.nativeImported){
  const legacy=JSON.parse(LoveNative.legacy());
  if(!state.events.length&&legacy.events?.length){
   const next={...state,...legacy};validate(next);await storage.write('root',structuredClone(next));state=next;
  }
  const session=JSON.parse(LoveNative.session());
  if(!cloud.session&&session)await cloud.change(s=>s.session=session,false);
  localStorage.nativeImported='1'
 }
 LoveNative.setSession(JSON.stringify(cloud.session||null));
 requestAnimationFrame(()=>setTimeout(widgets,0));
 document.addEventListener('click',async e=>{
  const a=e.target.closest('a[download]');if(!a)return;
  e.preventDefault();
  try{const b=await (await fetch(a.href)).blob(),reader=new FileReader();
   reader.onload=()=>LoveNative.save(a.download,b.type,reader.result.split(',')[1]);reader.readAsDataURL(b)
  }catch{toast('保存失败，请重试')}
 },true)
}

function openTarget(target){
 extra='';
 if(target==='palette'){page='settings';setTimeout(()=>editTripColors(),200)}
 else if(target==='places'||target==='visits'){sharedCities=target==='visits';page='map';mapMode=Number(target==='visits')}
 else if(target==='wishes'){page='notes';extra='wishes'}
 else if(target==='shared'){page='notes';cloudUi.openShared()}
 else page='together';
}

let refreshingAll=false;
async function refreshAll(){
 if(!me()||cloud.authRequired)return toast('请先在设置中登录');
 if(cloud.session.user.forceChange||storage.needsReview)return toast('请先在账号与同步中处理待确认事项');
 if(!navigator.onLine)return toast('当前离线，联网后再同步');
 if(refreshingAll)return;
 refreshingAll=true;
 const hint=document.createElement('div');
 hint.className='pull-sync busy';hint.innerHTML='<i></i>正在同步…';hint.setAttribute('role','status');
 document.body.append(hint);
 try{
  const user=me();
  cloud.calendar.last=0;
  await Promise.all([cloud.sync(),pullPair(true,true)]);
  if(me()!==user)return;
  const calendarProblem=cloud.status.startsWith('已同步')&&cloud.calendar.enabled&&cloud.calendar.last&&cloud.state.calendar?.message;
  toast(pairFailures?'共同动态暂未同步，请稍后重试':
   calendarProblem&&calendarProblem!=='纪念日已同步'?calendarProblem:cloud.status);
 }catch{toast('同步未完成，请稍后重试')}
 finally{refreshingAll=false;hint.classList.add('settled');setTimeout(()=>hint.remove(),430)}
}
// Native pinch should not resize the application shell. Maps and photos own their gestures.
const zoomSurfaces='.leaflet-container,.film,.crop-canvas';
for(const name of ['gesturestart','gesturechange','touchmove','wheel']){
 document.addEventListener(name,e=>{
  if(!e.cancelable||name==='touchmove'&&e.touches.length<2||name==='wheel'&&!e.ctrlKey)return;
  if(name==='touchmove'&&Array.from(e.touches).every(t=>t.target.closest?.(zoomSurfaces)))return;
  e.preventDefault()
 },{passive:false,capture:true})
}
function installPullSync(){
 let start,hint;
 function reset(){
  const node=hint,root=start?.root;
  if(root&&node){root.classList.add('pullBack');root.style.removeProperty('transform');setTimeout(()=>root.classList.remove('pullBack'),360)}
  if(node){node.classList.add('away');setTimeout(()=>node.remove(),200)}
  start=null;hint=null
 }
 document.addEventListener('touchstart',ev=>{
  reset();
  const root=ev.target.closest('#page-scroll');
  if(!root||root.scrollTop>0||refreshingAll||ev.touches.length!==1||$('dialog[open]')||
   ev.target.closest('input,textarea,select,canvas,[contenteditable],.leaflet-container,.maplibregl-map,#atlas'))return;
  const t=ev.touches[0];
  start={root,x:t.clientX,y:t.clientY,ready:false};
 },{passive:true});
 document.addEventListener('touchmove',ev=>{
  if(!start)return;
  if(ev.defaultPrevented||ev.touches.length!==1||!start.root.isConnected||start.root.scrollTop>0||
   $('dialog[open],#event-list.sorting'))return reset();
  const t=ev.touches[0],dy=t.clientY-start.y,dx=Math.abs(t.clientX-start.x);
  if(!hint&&Math.max(dx,Math.abs(dy))<7)return;
  if(dy<=0||dx>dy||!ev.cancelable)return reset();
  ev.preventDefault();
  if(!hint){
   hint=document.createElement('div');hint.className='pull-sync';document.body.append(hint);
  }
  if(!hint.children.length)hint.innerHTML='<i></i><span></span>';
  const ratio=Math.min(dy/92,1),distance=54*ratio+Math.min(36,Math.sqrt(Math.max(0,dy-92))*2.4);
  const root=start.root;
  root.classList.remove('pullBack');
  hint.style.top=(root.getBoundingClientRect().top-(start.offset||0)+distance-44)+'px';
  start.offset=distance;
  root.style.transform='translateY('+distance+'px)';
  if(dy>=92&&!start.buzzed){
   start.buzzed=true;
   try{if(window.LoveNative?.haptic)LoveNative.haptic();else navigator.vibrate?.(14)}catch{}
  }
  start.ready=dy>=92;
  hint.style.opacity=ratio;
  hint.classList.toggle('ready',start.ready);
  hint.firstChild.style.transform='rotate('+dy*3+'deg) scale('+(.65+ratio*.35)+')';
  hint.lastChild.textContent=start.ready?'松开同步':'下拉同步';
 },{passive:false});
 document.addEventListener('touchcancel',reset,{passive:true});
 document.addEventListener('touchend',()=>{
  const ready=start?.ready&&start.root.isConnected&&!$('dialog[open],#event-list.sorting');
  reset();if(ready)refreshAll();
 },{passive:true});
}

function showIcons(){
 const {selected,icons}=JSON.parse(LoveNative.iconList());
 const d=sheet('更换桌面图标','<div class=iconChoices>'+icons.map(({name,image},i)=>button('<img src="data:image/png;base64,'+image+'">'+esc(name),'icon'+i,i===selected?'selected':'plain')).join('')+'</div>');
 icons.forEach((x,i)=>bind(d,'icon'+i,()=>{d.close();if(selected!==i)LoveNative.setIcon(i)}))
}
function chooseOption(el){
 if(el.disabled||el.multiple)return;
 const options=Array.from(el.options);
 const d=sheet(el.ariaLabel||el.closest('label')?.firstChild?.textContent.trim()||'请选择',options.map((o,i)=>o.hidden?'':button(esc(o.text)+(o.selected?'  ✓':''),'opt'+i,'choice '+(o.selected?'selected':''))).join(''));
 options.forEach((o,i)=>{const b=$('[data-act=opt'+i+']',d);if(!b)return;b.disabled=o.disabled;b.onclick=()=>{d.close();el.selectedIndex=i;for(const n of ['input','change'])el.dispatchEvent(new Event(n,{bubbles:true}))}})
}
for(const event of ['mousedown','click','keydown'])document.addEventListener(event,e=>{
 const el=e.target;
 if(!el.matches?.('select:not([multiple]),input[type=color]'))return;
 if(event==='keydown'&&!['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))return;
 e.preventDefault();
 if(event==='mousedown')return;
 if(el.tagName==='SELECT')chooseOption(el);
 else colorEditor('自定义颜色',el.value,(value,d)=>{el.value=value;d.close();for(const n of ['input','change'])el.dispatchEvent(new Event(n,{bubbles:true}))})
},true);

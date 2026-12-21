import {months,MONTH_NAMES,lunarText,fromSolar} from './lunar.js';
const pad=n=>String(n).padStart(2,'0');
const iso=(y,m,d)=>y+'-'+pad(m)+'-'+pad(d);
export function chooseDate(sheet,{value,onPick,lunar=null,clear=false}){
 const now=new Date(),today=iso(now.getFullYear(),now.getMonth()+1,now.getDate());
 const original=value||today;
 let [year,month,day]=original.split('-').map(Number),mode='day';
 if(lunar){year=lunar.year;month=lunar.index+1;day=lunar.day}
 let block=Math.floor((year-1900)/20)*20+1900;
 const d=sheet(lunar?'选择农历日期':'选择日期','<div class="pickerBar"></div><div class="pickerBody"></div>',
  '<button type="button" data-close>取消</button>'+(clear?'<button type="button" data-clear>清除</button>':'')+'<button type="button" data-now>今天</button>');
 d.classList.add('dateSheet');
 const bar=d.querySelector('.pickerBar'),body=d.querySelector('.pickerBody');
 function item(node,label,fn,selected=false,disabled=false){
  const btn=document.createElement('button');btn.type='button';btn.disabled=disabled;
  btn.textContent=label;btn.onclick=fn;if(selected)btn.className='pickActive';node.append(btn);return btn
 }
 function done(result){d.close();onPick(result)}
 d.querySelector('[data-clear]')?.addEventListener('click',()=>done(''));
 d.querySelector('[data-now]').onclick=()=>{
  if(!lunar)return done(today);
  const l=fromSolar(today);
  done([l.year,months(l.year).findIndex(m=>l.month===m.month&&l.leap===m.leap),l.day])
 };
 const count=y=>lunar?months(y).length:12;
 function shift(step){
  if(mode==='year')block+=step*20;
  else if(mode==='month'){year+=step;month=Math.min(month,count(year))}
  else{month+=step;if(month<1)month=count(--year);else if(month>count(year)){month=1;year++}}
  draw()
 }
 function draw(){
  bar.replaceChildren();body.replaceChildren();body.dataset.mode=mode;
  const rows=lunar?months(year):null;
  const title=i=>rows?(rows[i-1].leap?'闰':'')+MONTH_NAMES[rows[i-1].month-1]:i+' 月';
  item(bar,'‹',()=>shift(-1),false,mode==='year'?block===1900:year===1900&&(mode==='month'||month===1));
  if(mode==='year')item(bar,block+' – '+(block+19),()=>{mode='day';draw()});
  else{
   item(bar,year+' 年',()=>{block=Math.floor((year-1900)/20)*20+1900;mode='year';draw()});
   item(bar,title(month),()=>{mode=mode==='month'?'day':'month';draw()})
  }
  item(bar,'›',()=>shift(1),false,mode==='year'?block===2180:year===2199&&(mode==='month'||month===count(year)));
  if(mode==='year'){
   for(let y=block;y<block+20;y++)item(body,y,()=>{year=y;month=Math.min(month,count(y));mode='month';draw()},y===year);
   return
  }
  if(mode==='month'){
   for(let m=1;m<=count(year);m++)item(body,title(m),()=>{month=m;mode='day';draw()},month===m);
   return
  }
  if(!lunar){
   for(const text of '一二三四五六日'){const label=document.createElement('small');label.textContent=text;body.append(label)}
   for(let i=(new Date(year,month-1,1).getDay()+6)%7;i>0;i--)body.append(document.createElement('span'))
  }
  const n=lunar?rows[month-1].days:new Date(year,month,0).getDate();
  for(let i=1;i<=n;i++){
   const date=iso(year,month,i);
   const btn=item(body,lunar?lunarText({year,...rows[month-1],day:i}).slice(-2):i,()=>done(lunar?[year,month-1,i]:date),lunar?year===lunar.year&&month===lunar.index+1&&i===day:date===original);
   if(!lunar&&date===today)btn.classList.add('todayDot')
  }
 }
 draw()
}
export function installDates(sheet){
 function open(e){
  const field=e.target.closest('input[type=date],input[name=lunarYear],select[name=lunarMonth],select[name=lunarDay]');
  if(!field||field.disabled)return;
  e.preventDefault();
  const form=field.form;
  if(field.type==='date'){
   chooseDate(sheet,{value:field.value,clear:!field.required,onPick:v=>{
    field.value=v;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}))
   }});
  }else{
   const f=form.elements;
   chooseDate(sheet,{lunar:{year:+f.lunarYear.value,index:+f.lunarMonth.value,day:+f.lunarDay.value},onPick:values=>{
    ['lunarYear','lunarMonth','lunarDay'].forEach((name,i)=>{f[name].value=values[i];f[name].dispatchEvent(new Event('change',{bubbles:true}))})
   }})
  }
 }
 document.addEventListener('mousedown',e=>{if(e.target.closest('select[name=lunarMonth],select[name=lunarDay],input[type=date],input[name=lunarYear]'))e.preventDefault()},true);
 document.addEventListener('click',open,true);
 document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key))open(e)},true)
}

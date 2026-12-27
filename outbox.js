// Each job is a separate structured clone. Updating a mood never rewrites queued photo sets.
export function createOutbox(database,account,upload,notify){
 let entries=[],owner,loading,running=new Set(),epoch=0;
 const prefix=id=>'pending-duo:'+id+':';
 function transact(mode,fn){
  return new Promise((resolve,reject)=>{
   const tx=database().transaction('data',mode),req=fn(tx.objectStore('data'));
   tx.oncomplete=()=>resolve(req.result);
   tx.onabort=()=>reject(tx.error||Error('本机存储写入失败'))
  })
 }
 function load(){
  const id=account();
  if(owner===id&&loading)return loading;
  owner=id;entries=[];const generation=++epoch;
  if(!id)return loading=Promise.resolve();
  const key=prefix(id);
  return loading=transact('readonly',s=>s.getAll(IDBKeyRange.bound(key,key+'\uffff'))).then(rows=>{
   if(epoch!==generation)return;
   entries=rows.sort((a,b)=>a.created-b.created);
   // 2.1.5 already persisted the creation time, but did not send it.
   for(const job of entries)if(job.action.op==='mood'&&!job.action.savedAt){
    job.action.savedAt=job.created;
    if(job.error==='请检查填写的内容和日期')delete job.error
   }
  }).catch(e=>{if(epoch===generation)loading=null;throw e})
 }
 const pending=()=>account()===owner?entries:[];
 async function add(action,localCommit){
  const id=account();
  if(!id)throw Error('请先登录');
  await load();
  if(id!==account())throw Error('账号已切换');
  const job={action:{...action,operationId:action.operationId||crypto.randomUUID()},created:Date.now()};
  if(action.op==='mood')job.action.savedAt=job.created;
  job.key=prefix(id)+job.action.operationId;
  await transact('readwrite',s=>{localCommit?.(s);return s.add(job,job.key)});
  if(account()!==id)return;
  entries.push(job);setTimeout(flush,0);
 }
 async function remove(job){
  if(!pending().includes(job))return;
  await transact('readwrite',s=>s.delete(job.key));
  entries=entries.filter(x=>x!==job);
  notify(job)
 }
 // Keep photo transfers independent of short updates. Edits on a shared
 // record stay ordered within their lane, even after a reload.
 const laneOf=a=>['place','editPlace','avatar'].includes(a.op)?'media':'quick';
 async function drain(lane,id){
  while(id===account()&&navigator.onLine){
   const job=entries.find(x=>!x.error&&laneOf(x.action)===lane);
   if(!job)break;
   try{
    await upload({...job.action,photos:job.action.photos?.slice()},id);
   }catch(e){
    if(id!==account()||![400,403,404,409,413].includes(e.status))break;
    job.error=e.message;
    await transact('readwrite',s=>s.put(job,job.key));
    notify(job);
    continue
   }
   if(id!==account())break;
   await remove(job)
  }
 }
 async function flush(){
  if(!account()||!navigator.onLine)return;
  const id=account();
  try{
   await load();
   if(account()!==id)return;
   await Promise.all(['quick','media'].map(async lane=>{
    const key=id+':'+lane;
    if(running.has(key))return;
    running.add(key);
    try{await drain(lane,id)}finally{running.delete(key)}
   }))
  }catch(e){console.warn('本地队列暂不可用',e.name)}
 }
 return {add,pending,load,flush,remove}
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CloudJournal} from '../cloud.js';
import {indexRevision} from '../sync-policy.js';

globalThis.window=globalThis;
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}});
function legacy(){
 const j=new CloudJournal({resilientStorage:{write:async()=>{}}});
 j.state={session:{token:'legacy',user:{id:'existing',username:'ZYW'}},items:{},pending:{},
  remoteRevision:indexRevision([]),repairAudit:2,responseAudit:2,originalAudit:1};
 return j;
}
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
test('failed fetch and proxy login page retain the old session and queued operation until recovery',async t=>{
 const j=legacy(),pending={note:{text:'offline',photos:[]},operationId:'stable',scope:'shared',expectedVersion:0};
 j.state.pending.x=pending;
 const meta={id:'x',version:1,owner:'existing',scope:'shared'};
 let attempts=0,writes=0,connected=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer legacy');
  if(!connected){
   if(++attempts===1)throw new TypeError('Failed to fetch');
   return new Response('<html>proxy</html>',{status:401});
  }
  if(url.endsWith('/api/session'))return reply({user:j.session.user});
  if(url.endsWith('/api/index'))return reply({items:writes?[meta]:[]});
  if(url.endsWith('/api/notes/x')){
   assert.equal(JSON.parse(opts.body).operationId,'stable');
   writes++;return reply({item:meta});
  }
  throw Error('unexpected request');
 });
 j.downloadNote=async()=>({...meta,note:pending.note,responses:[]});
 await j.probe(true);
 assert.equal(attempts,2);assert.match(j.status,/代理/);
 assert.equal(j.authRequired,false);assert.equal(j.pendingCount,1);
 connected=true;j.lastProbe=0;await j.probe(true);
 assert.equal(j.pendingCount,0,j.status);assert.equal(j.probeFailures,0);
 assert.equal(j.session.token,'legacy');assert.equal(j.state.items.x.note.text,'offline');
 j.lastProbe=0;await j.probe(true);assert.equal(writes,1);
});
test('a real expired session requires sign-in without dropping pending data',async t=>{
 const j=legacy();j.state.pending.x={operationId:'stable'};
 const f=t.mock.method(globalThis,'fetch',async()=>reply({error:'session_expired'},401));
 await j.probe(true);assert.equal(j.authRequired,true);assert.equal(j.pendingCount,1);assert.equal(f.mock.callCount(),1);
});
test('transient proxy failure does not duplicate writes',async t=>{
 const j=legacy();
 const f=t.mock.method(globalThis,'fetch',async()=>{throw new TypeError('Failed to fetch')});
 await assert.rejects(j.request('/api/duo','POST',{op:'comment'}),/代理/);
 assert.equal(f.mock.callCount(),1);
});

import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import assert from 'node:assert/strict';
const folder=mkdtempSync('./test-');
const origin='http://127.0.0.1:34921';
let server;
async function start(){
  server=spawn(process.execPath,['node/server.js'],{env:{...process.env,PORT:'34921',FISH_DB:folder+'/test.sqlite'},stdio:['ignore','pipe','inherit']});
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server failed')})]);
}
async function stop(){
  if(server?.exitCode===null && !server.signalCode){server.kill();await once(server,'exit');}
}
function client(){
  let cookie='';
  return async(path,data,status=200)=>{
    const r=await fetch(origin+'/api/'+path,{headers:{origin,cookie,'Content-Type':'application/json'},method:data?'POST':'GET',body:JSON.stringify(data)});
    assert.equal(r.status,status,path);
    if(r.headers.has('set-cookie')) cookie=r.headers.get('set-cookie').split(';')[0];
    return r.json();
  };
}
try{
  await start();
  const html=await (await fetch(origin+'/')).text();
  for(const [url,type] of [['/css/style.css','text/css'],['/js/script.js','application/javascript']]){
    assert.ok(html.includes(url));
    const response=await fetch(origin+url);
    assert.equal(response.status,200);
    assert.ok(response.headers.get('content-type').startsWith(type));
    assert.ok((await response.text()).length>0);
  }
  assert.equal((await fetch(origin+'/node/server.js')).ok,false);
  const a=client(),b=client(),c=client();
  assert.equal((await a('jobs')).length,12);
  await a('jobs',{},401);
  const credentials={login:'alice',password:'Test1234',city:'Москва',name:'Автор'};
  await a('register',{...credentials,password:'Test123'},400);
  await a('register',credentials);
  await b('register',{...credentials,login:'bob',name:'Борис'});
  await c('register',{...credentials,login:'carol'});
  await a('avatar',{preset:2});
  const draft={name:'Тест',city:'Москва',address:'Парк',desc:'Описание',reward:1000};
  await a('jobs',draft,400);
  const data={...draft,confirmed:true,requestId:crypto.randomUUID()};
  await a('jobs',{...data,reward:10001},409);
  const job=await a('jobs',data);
  assert.deepEqual(await a('jobs',data),job);
  assert.deepEqual(await a('wallet'),{balance:9000,reserved:1000});
  assert.equal((await b('jobs'))[0].client,'Автор');
  await a('threads',{job:job.id},403);
  const thread=await b('threads',{job:job.id});
  const url='threads/'+thread.id;
  await b(url,{text:'Привет'});
  assert.equal((await a('threads'))[0].peer,'Борис');
  await a(url,{text:'Ответ'});
  await c(url,undefined,403);
  await c(url,{text:'test'},403);
  assert.deepEqual(await c('threads'),[]);
  const other=await c('threads',{job:job.id});
  await c('threads/'+other.id,{text:'Другой'});
  await b(url+'/payment',{},403);
  await c(url+'/payment',{},403);
  await stop();await start();
  assert.equal((await b(url+'/payment')).status,'reserved');
  await a(url+'/payment',{});
  await a(url+'/payment',{},409);
  await a('threads/'+other.id+'/payment',{},409);
  assert.equal((await c('wallet')).balance,10000);
  assert.deepEqual(await a('wallet'),{balance:9000,reserved:0});
  await stop();await start();
  assert.equal((await b('wallet')).balance,11000);
  assert.equal((await b(url+'/payment')).status,'paid');
  assert.equal((await b(url))[1].body,'Ответ');
  assert.equal((await a('jobs'))[0].id,job.id);
  await a('logout',{});
  assert.equal(await a('me'),null);
  await a('login',credentials);
  assert.equal(JSON.parse((await a('me')).avatar).preset,2);
  console.log('OK: sessions, jobs, avatar, private threads, restart');
}finally{await stop();rmSync(folder,{recursive:true});}

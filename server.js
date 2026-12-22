'use strict';
const http = require('node:http');
const fs = require('node:fs');
const {DatabaseSync} = require('node:sqlite');
const {randomBytes, createHash, scrypt, timingSafeEqual} = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const {jobs, popularCities} = require('./samples');
const port = Number(process.env.PORT || 3000);
const origin = 'http://127.0.0.1:' + port;
const read = file => fs.readFileSync(__dirname+'/'+file,'utf8');
const db = new DatabaseSync(process.env.FISH_DB || __dirname+'/../fish.sqlite');
db.exec(read('schema.sql'));
const one = (sql,...p)=>db.prepare(sql).get(...p);
const all = (sql,...p)=>db.prepare(sql).all(...p);
const run = (sql,...p)=>db.prepare(sql).run(...p);
const addJob = (owner,j)=>run('INSERT INTO jobs(owner,name,city,address,description,reward) VALUES(?,?,?,?,?,?)',
  owner,j.name,j.city,j.address,j.fullDesc || j.desc,j.reward).lastInsertRowid;
const payments=require('./payments')(db,one,run,check);
const legacy=require('node:path').join(process.env.FISH_DATA_DIR || __dirname+'/../data','fish.json');
if(!process.env.FISH_DB && fs.existsSync(legacy) && !one('SELECT id FROM users LIMIT 1')){
  payments.atomic(()=>require('./import')(JSON.parse(fs.readFileSync(legacy,'utf8')),run));
}
if (!one('SELECT id FROM jobs LIMIT 1') && process.env.FISH_DEMO !== '0') {
  db.exec('BEGIN');
  for (const j of jobs) {
    const owner = run('INSERT INTO users(name,city) VALUES(?,?)',j.client,j.city).lastInsertRowid;
    addJob(owner,j);
  }
  db.exec('COMMIT');
}
const files = new Map([['/','text/html'],['/html/index.html','text/html'],['/css/style.css','text/css'],['/js/script.js','application/javascript']]);
const hash = value=>createHash('sha256').update(value).digest('hex');
const random = ()=>randomBytes(32).toString('hex');
const ttl = 604800;
const attempts = new Map();
function check(ok,message='Проверь заполнение полей',status=400){
  if(!ok) throw Object.assign(new Error(message),{status});
}
async function api(req,res,path){
  const post=req.method==='POST';
  let data={};
  if(post){
    check(req.headers.origin===origin && req.headers['content-type']==='application/json','Неверный источник',403);
    let size=0, parts=[];
    for await(const chunk of req){
      size+=chunk.length;
      check(size<=250000,'Слишком большой запрос',413);
      parts.push(chunk);
    }
    try { data=JSON.parse(Buffer.concat(parts)); } catch { check(false); }
    check(data && typeof data==='object');
  }
  const field=(key,max)=>{
    const s=data[key];
    check(typeof s==='string' && s.trim() && s.length<=max && !s.includes('\0'));
    return s.trim();
  };
  const city=()=>{check(popularCities.includes(data.city),'Выбери город');return data.city;};
  const key=hash(req.headers.cookie?.match(/(?:^|; *)fish=([a-f0-9]{64})(?:;|$)/)?.[1]||'');
  const me=one('SELECT u.id,login,name,city,avatar FROM users u JOIN sessions s ON s.user_id=u.id WHERE token=? AND expires>?',key,Date.now());
  if(!post && path==='/api/me') return me ? {...me,...payments.wallet(me.id)} : null;
  if(!post && path==='/api/jobs') return all(`SELECT j.id,j.owner,j.name,j.city,j.address,j.description AS desc,j.reward,EXISTS(SELECT 1 FROM payments p WHERE p.job=j.id AND p.recipient IS NOT NULL) AS paid,
    u.name AS client,u.login IS NULL AS demo FROM jobs j JOIN users u ON j.owner=u.id ORDER BY j.id DESC`);
  const cookie=(value,age)=>res.setHeader('Set-Cookie',`fish=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`);
  if(post && ['/api/register','/api/login'].includes(path)){
    const ip=req.socket.remoteAddress;
    const recent=(attempts.get(ip)||[]).filter(t=>Date.now()-t<60000);
    check(recent.length<15,'Подожди минуту и попробуй снова',429);
    attempts.set(ip,[...recent,Date.now()]);
    const login=field('login',32).toLowerCase();
    check(/^[a-z0-9_]{3,32}$/.test(login),'Логин должен содержать 3–32 латинские буквы, цифры или _');
    check(typeof data.password==='string' && data.password.length>=8 && data.password.length<=128,'Пароль должен содержать 8–128 символов');
    const register=path==='/api/register';
    const user=one('SELECT * FROM users WHERE login=?',login);
    const salt=register?random():user?.salt || random();
    const digest=await derive(data.password,salt,64,{N:32768,r:8,p:3,maxmem:67108864});
    let id;
    if(register){
      const result=run('INSERT INTO users(login,name,city,salt,password_hash) VALUES(?,?,?,?,?) ON CONFLICT(login) DO NOTHING',
        login,field('name',48),city(),salt,digest.toString('hex'));
      check(result.changes,'Логин занят',409);
      id=result.lastInsertRowid;
    }else{
      check(user && timingSafeEqual(digest,Buffer.from(user.password_hash,'hex')),'Неверный логин или пароль',401);
      id=user.id;
    }
    run('DELETE FROM sessions WHERE token=? OR expires<=?',key,Date.now());
    const token=random();
    run('INSERT INTO sessions VALUES(?,?,?)',hash(token),id,Date.now()+ttl*1000);
    cookie(token,ttl);
    return {id};
  }
  check(me,'Войди в аккаунт',401);
  if(post && path==='/api/logout'){
    run('DELETE FROM sessions WHERE token=?',key);
    cookie('',0);
    return {};
  }
  if(post && path==='/api/avatar'){
    const {preset,image}=data;
    const standard=Number.isInteger(preset)&&preset>=0&&preset<6;
    check(standard || (typeof image==='string' && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(image)),'Неверное изображение');
    run('UPDATE users SET avatar=? WHERE id=?',JSON.stringify(standard?{preset}:{image}),me.id);
    return {};
  }
  if(post && path==='/api/jobs'){
    check(Number.isSafeInteger(data.reward)&&data.reward>=1&&data.reward<=99999999,'Проверь сумму');
    check(data.confirmed===true && typeof data.requestId==='string' && /^[a-f0-9-]{36}$/.test(data.requestId),'Подтверди оплату');
    return payments.publish(me.id,data.requestId,{name:field('name',100),city:city(),address:field('address',150),desc:field('desc',500),reward:data.reward},addJob);
  }
  if(post && path==='/api/threads'){
    check(Number.isSafeInteger(data.job));
    const job=one('SELECT owner FROM jobs JOIN users ON users.id=owner WHERE jobs.id=? AND login IS NOT NULL AND NOT EXISTS(SELECT 1 FROM payments WHERE job=jobs.id AND recipient IS NOT NULL)',data.job);
    check(job && job.owner!==me.id,'Чат недоступен',403);
    run('INSERT OR IGNORE INTO threads(job,guest) VALUES(?,?)',data.job,me.id);
    return one('SELECT id FROM threads WHERE job=? AND guest=?',data.job,me.id);
  }
  if(!post && path==='/api/threads') return all(`SELECT t.id,t.job,j.name,u.name AS peer,m.body
    FROM threads t JOIN jobs j ON t.job=j.id JOIN users u ON u.id=CASE WHEN j.owner=? THEN t.guest ELSE j.owner END
    JOIN messages m ON m.id=(SELECT max(id) FROM messages WHERE thread=t.id)
    WHERE j.owner=? OR t.guest=? ORDER BY m.id DESC`,me.id,me.id,me.id);
  const payment=path.match(/^\/api\/threads\/(\d+)\/payment$/);
  if(payment)return payments.payment(Number(payment[1]),me.id,post);
  if(!post && path==='/api/wallet')return payments.wallet(me.id);
  const match=path.match(/^\/api\/threads\/(\d+)$/);
  if(match){
    const id=Number(match[1]);
    check(one('SELECT t.id FROM threads t JOIN jobs j ON t.job=j.id WHERE t.id=? AND (j.owner=? OR t.guest=?)',id,me.id,me.id),'Нет доступа',403);
    if(post) run('INSERT INTO messages(thread,sender,body,sent) VALUES(?,?,?,?)',id,me.id,field('text',1000),Date.now());
    return all('SELECT id,sender,body,sent FROM messages WHERE thread=? ORDER BY id',id);
  }
  check(false,'Страница не найдена',404);
}
http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try {
    check(req.headers.host===origin.slice(7),'Открой '+origin,403);
    check(['GET','POST'].includes(req.method),'Метод недоступен',405);
    const path=req.url.split('?')[0];
    if(req.method==='GET' && files.has(path)){
      res.setHeader('Content-Type',files.get(path)+'; charset=utf-8');
      return res.end(read('..'+(path==='/'?'/html/index.html':path)));
    }
    res.end(JSON.stringify(await api(req,res,path)));
  } catch(e){
    if(!e.status) console.error(e.code || e.name);
    res.statusCode=e.status || 500;
    res.end(JSON.stringify({error:e.status?e.message:'Ошибка сервера'}));
  }
}).listen(port,'127.0.0.1',()=>console.log('fish — '+origin));

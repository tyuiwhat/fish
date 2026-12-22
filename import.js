// Импорт только в пустую базу. Сеансы входа необходимо создать заново.
module.exports=function(data,run){
  if(data.version!==1) throw Error('Неизвестная версия fish.json');
  for(const u of data.users) run('INSERT INTO users(id,login,name,city,salt,password_hash,avatar) VALUES(?,?,?,?,?,?,?)',
    u.id,u.login,u.name,u.city,u.salt??null,u.password_hash??null,JSON.stringify(u.avatar||{preset:1}));
  for(const j of data.jobs) run('INSERT INTO jobs(id,owner,name,city,address,description,reward) VALUES(?,?,?,?,?,?,?)',
    j.id,j.owner,j.name,j.city,j.address,j.desc,j.reward);
  for(const t of data.threads) run('INSERT INTO threads(id,job,guest) VALUES(?,?,?)',t.id,t.job,t.guest);
  for(const m of data.messages) run('INSERT INTO messages(id,thread,sender,body,sent) VALUES(?,?,?,?,?)',m.id,m.thread,m.sender,m.body,m.sent);
};

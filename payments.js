// Баланс вычисляется по журналу. У каждого задания может быть только один резерв.
module.exports=function(db,one,run,check){
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=fn();
      db.exec('COMMIT');
      return result;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  function wallet(id){
    return one(`SELECT 10000
      + COALESCE(SUM(CASE WHEN recipient=? THEN reward ELSE 0 END),0)
      - COALESCE(SUM(CASE WHEN owner=? THEN reward ELSE 0 END),0) AS balance,
      COALESCE(SUM(CASE WHEN owner=? AND recipient IS NULL THEN reward ELSE 0 END),0) AS reserved
      FROM payments p JOIN jobs j ON j.id=p.job`,id,id,id);
  }
  function publish(owner,request,job,addJob){
    return atomic(()=>{
      const old=one('SELECT j.* FROM payments p JOIN jobs j ON p.job=j.id WHERE request_id=?',request);
      if(old){
        check(old.owner===owner && old.reward===job.reward && old.name===job.name && old.city===job.city &&
          old.description===job.desc && old.address===job.address,'Повторный запрос с другими данными',409);
        return {id:old.id};
      }
      check(wallet(owner).balance>=job.reward,'Недостаточно средств на тестовом балансе',409);
      const id=addJob(owner,job);
      run('INSERT INTO payments(job,request_id,reserved_at) VALUES(?,?,?)',id,request,Date.now());
      return {id};
    });
  }
  function payment(id,user,confirm){
    function action(){
      const t=one(`SELECT t.job,t.guest,j.owner,j.reward,p.reserved_at,p.recipient FROM threads t
        JOIN jobs j ON t.job=j.id LEFT JOIN payments p ON p.job=j.id WHERE t.id=?`,id);
      check(t && (user===t.owner || user===t.guest),'Нет доступа',403);
      if(confirm){
        check(user===t.owner && t.guest!==user,'Подтвердить может только заказчик',403);
        check(t.reserved_at && !t.recipient,'Нет активного резерва',409);
        check(one('SELECT id FROM messages WHERE thread=? AND sender=?',id,t.guest),'Дождись сообщения исполнителя',409);
        const result=run('UPDATE payments SET recipient=?,paid_at=? WHERE job=? AND recipient IS NULL',t.guest,Date.now(),t.job);
        check(result.changes===1,'Задание уже оплачено',409);
        t.recipient=t.guest;
      }
      const status=!t.reserved_at?'legacy':!t.recipient?'reserved':t.recipient===t.guest?'paid':'closed';
      return {status,amount:t.reward,owner:user===t.owner,...wallet(user)};
    }
    return confirm?atomic(action):action();
  }
  return {wallet,publish,payment,atomic};
};

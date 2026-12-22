const cityCoordinates = {
  'Москва': [55.7558, 37.6176],
  'Санкт-Петербург': [59.9343, 30.3351],
  'Казань': [55.7961, 49.1064],
  'Новосибирск': [55.0084, 82.9357],
  'Екатеринбург': [56.8389, 60.6057],
  'Нижний Новгород': [56.3269, 44.0065],
  'Самара': [53.1959, 50.1002],
  'Краснодар': [45.0355, 38.9753],
  'Сочи': [43.5855, 39.7231],
  'Ростов-на-Дону': [47.2357, 39.7015],
  'Химки': [55.8887, 37.4304],
  'Мытищи': [55.9105, 37.7360],
  'Королёв': [55.9162, 37.8540]
};

const popularCities = [
  'Москва', 'Санкт-Петербург', 'Казань', 'Новосибирск', 'Екатеринбург',
  'Нижний Новгород', 'Самара', 'Краснодар', 'Сочи', 'Ростов-на-Дону',
  'Химки', 'Мытищи', 'Королёв'
];


const $ = id=>document.getElementById(id);
let me=null, jobs=[], thread=null, timer;
async function api(path,body){
  const res=await fetch('/api/'+path, body===undefined ? {} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const value=await res.json();
  if(!res.ok){
    if(res.status===401 && me) location.reload();
    throw Error(value.error);
  }
  return value;
}
function report(err){
  const el=document.querySelector('dialog[open]') || document.body;
  const note=$('notice');
  el.append(note);
  note.textContent=err.message;
  note.hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>note.hidden=true,4000);
}
function signedIn(){
  if(me) return true;
  $('auth').showModal();
  return false;
}
const grid = document.getElementById('cardsGrid');
const search = document.getElementById('search');
const empty = document.getElementById('empty');
const cityFilter = document.getElementById('cityFilter');
const distanceFilter = document.getElementById('distanceFilter');
const sortDialog = document.getElementById('sortDialog');
const sortToggle = document.getElementById('sortToggle');
const sortForm = document.getElementById('sortForm');
const resetSort = document.getElementById('resetSort');
const closeSort = document.getElementById('closeSort');
let activeFilters = { city: '', distance: '' };

popularCities.forEach(city => {
  const option = document.createElement('option');
  option.value = city;
  option.textContent = city;
  cityFilter.append(option);
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toRad(value) {
  return value * Math.PI / 180;
}

function haversineDistance(cityA, cityB) {
  const a = cityCoordinates[cityA];
  const b = cityCoordinates[cityB];
  if (!a || !b) return Infinity;
  const earthRadius = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

function extractCityFromAddress(address) {
  if (!address) return 'Москва';
  const normalized = address.toLowerCase();
  const match = popularCities.find(city => normalized.includes(city.toLowerCase()));
  if (match) return match;
  if (normalized.includes('москв')) return 'Москва';
  if (normalized.includes('петербург')) return 'Санкт-Петербург';
  return 'Москва';
}

function getDistanceStatus(jobCity, profileAddress) {

  if(!profileAddress) return {key:'unknown',text:'Расстояние: Войди для оценки',className:'unknown'};
  const profileCity = profileAddress;
  const distance = haversineDistance(profileCity, jobCity);

  if (distance <= 1 || profileCity === jobCity) {
    return { key: 'close', text: 'Расстояние: Близко', className: 'distance-close', km: distance };
  }
  if (distance <= 5) {
    return { key: 'medium', text: 'Расстояние: Средне', className: 'distance-medium', km: distance };
  }
  return { key: 'far', text: 'Расстояние: Далеко', className: 'distance-far', km: distance };
}

function render(query = '') {
  const q = query.trim().toLowerCase();
  const profileAddressValue = document.getElementById('profileAddress').value;

  const filtered = jobs
    .map(job => ({ ...job, distanceInfo: getDistanceStatus(job.city, profileAddressValue) }))
    .filter(job => {
      const inSearch = `${job.name} ${job.city} ${job.address} ${job.desc} ${job.reward}`.toLowerCase().includes(q);
      const inCity = !activeFilters.city || job.city === activeFilters.city;
      const inDistance = !activeFilters.distance || job.distanceInfo.key === activeFilters.distance;
      return inSearch && inCity && inDistance;
    });

  grid.innerHTML = filtered.map(job => `
    <article class="card" role="button" tabindex="0" data-job-id="${escapeHtml(job.id)}" aria-label="Открыть задание: ${escapeHtml(job.name)}" aria-haspopup="dialog" aria-controls="detailDialog">
      <div class="card-top">
        <span class="distance-pill ${job.distanceInfo.className}">${job.distanceInfo.text.replace('Расстояние: ', '')}</span>
        <h3 class="card-title">${escapeHtml(job.name)}${job.paid?' <small>Оплачено</small>':job.demo?' <small>Пример</small>':''}</h3>
        <div class="card-address"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></svg><span>${escapeHtml(job.city + ', ' + job.address)}</span></div>
      </div>
      <div class="card-description">${escapeHtml(job.desc.slice(0,95)+(job.desc.length>95?"…":""))}</div>
      <div class="card-footer">
        <span class="card-reward-label">Вознаграждение</span>
        <span class="card-reward-value">${escapeHtml(job.reward.toLocaleString('ru-RU'))} ₽</span>
      </div>
    </article>
  `).join('');
  document.getElementById('jobCount').textContent = `${filtered.length} из ${jobs.length}`;
  sortToggle.classList.toggle('active', Boolean(activeFilters.city || activeFilters.distance));
  empty.style.display = filtered.length ? 'none' : 'block';
}

search.addEventListener('input', () => render(search.value));

// Профиль: личные данные доступны только для просмотра.
const profileButton = document.querySelector('.profile');
const profileDialog = document.getElementById('profileDialog');
const profileName = document.getElementById('profileName');
const profileFields = [...document.querySelectorAll('.profile-data input')];
const profileAvatar = document.getElementById('profileAvatar');
const avatarPicker = document.getElementById('avatarPicker');
const editAvatar = document.getElementById('editAvatar');
const avatarOptions = document.getElementById('avatarOptions');
const avatarFile = document.getElementById('avatarFile');
const avatarStatus = document.getElementById('avatarStatus');
const avatarPresets = [
  ['#30483d','#c3ef84','<circle cx="50" cy="35" r="17"/><path d="M18 96v-9a32 32 0 0 1 64 0v9Z"/>','Зелёный силуэт'],
  ['#324762','#b4d7ff','<circle cx="50" cy="35" r="17"/><path d="M18 96v-9a32 32 0 0 1 64 0v9Z"/>','Синий силуэт'],
  ['#59405d','#f6c0e8','<path d="m21 44 2-23 23 14h8l23-14 2 23a30 30 0 1 1-58 0Z"/><circle cx="39" cy="55" r="3" fill="#59405d"/><circle cx="61" cy="55" r="3" fill="#59405d"/><path d="m46 65 4 4 4-4" fill="none" stroke="#59405d" stroke-width="3"/>','Кот'],
  ['#61462c','#ffda91','<circle cx="50" cy="50" r="23"/><path d="M50 8v12m0 60v12M8 50h12m60 0h12M20 20l9 9m42 42 9 9m0-60-9 9M29 71l-9 9" fill="none" stroke="#ffda91" stroke-width="5" stroke-linecap="round"/>','Солнце'],
  ['#393c68','#d9d3ff','<path d="m50 13 10 25 27 3-20 18 6 27-23-14-23 14 6-27-20-18 27-3Z"/>','Звезда'],
  ['#31515a','#b2ecea','<path d="M10 80 38 30l16 27 12-19 24 42Z"/><circle cx="72" cy="23" r="9"/>','Горы']
];
function presetSource(index) {
  const [bg, fg, shape] = avatarPresets[index];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/><g fill="${fg}">${shape}</g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

let currentAvatar={preset:1};
function makeAvatarImage(src) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.draggable = false;
  return img;
}
function showAvatar() {
  const src = currentAvatar.image || presetSource(currentAvatar.preset);
  profileButton.replaceChildren(makeAvatarImage(src));
  profileAvatar.replaceChildren(makeAvatarImage(src));
  [...avatarOptions.children].forEach((btn, i) => btn.setAttribute('aria-pressed', String(currentAvatar.preset === i)));
}
function avatarMessage(message) {
  avatarStatus.textContent = message;
  avatarStatus.hidden = !message;
}

async function saveAvatar(avatar){
  const version=uploadVersion;
  try{
    await api('avatar',avatar);
    if(version!==uploadVersion)return;
    currentAvatar=avatar;
    showAvatar();
    avatarMessage('Аватарка сохранена.');
  }catch(e){avatarMessage(e.message);}
}
avatarPresets.forEach((preset, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'avatar-option';
  button.setAttribute('aria-label', preset[3]);
  button.title = preset[3];
  button.append(makeAvatarImage(presetSource(i)));
  button.addEventListener('click', () => { uploadVersion++; saveAvatar({preset:i}); });
  avatarOptions.append(button);
});
function setAvatarPicker(open) {
  avatarPicker.hidden = !open;
  editAvatar.setAttribute('aria-expanded', String(open));
  editAvatar.textContent = open ? 'Скрыть выбор' : 'Изменить аватарку';
}
editAvatar.addEventListener('click', () => setAvatarPicker(avatarPicker.hidden));
profileAvatar.addEventListener('click', () => setAvatarPicker(avatarPicker.hidden));
document.getElementById('uploadAvatar').addEventListener('click', () => avatarFile.click());
let uploadVersion = 0;
avatarFile.addEventListener('change', async () => {
  const file = avatarFile.files[0];
  avatarFile.value = '';
  if (!file) return;
  const version = ++uploadVersion;
  if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    avatarMessage('Выбери изображение подходящего формата размером до 10 МБ.'); return;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (version !== uploadVersion) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side || !ctx) throw new Error('Invalid image');
    ctx.fillStyle = '#222b38'; ctx.fillRect(0,0,256,256);
    ctx.drawImage(img, (img.naturalWidth-side)/2, (img.naturalHeight-side)/2, side, side, 0,0,256,256);
    saveAvatar({image:canvas.toDataURL('image/jpeg', 0.88)});
  } catch (_) { if (version === uploadVersion) avatarMessage('Не удалось открыть изображение. Попробуй другое.'); }
  finally { URL.revokeObjectURL(url); }
});
profileButton.addEventListener('click', () => {

  if(!signedIn())return;
  setAvatarPicker(false); avatarMessage('');
  api('wallet').then(wallet).catch(report);
  profileDialog.showModal();
  profileButton.setAttribute('aria-expanded', 'true');
});
document.getElementById('closeProfile').addEventListener('click', () => profileDialog.close());
profileDialog.addEventListener('click', event => {
  const r = profileDialog.getBoundingClientRect();
  if (event.target === profileDialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) profileDialog.close();
});
profileDialog.addEventListener('close', () => {
  setAvatarPicker(false);
  profileButton.setAttribute('aria-expanded', 'false');
});
showAvatar();

// sort/filter popup
function positionSortDialog() {
  const anchor = sortToggle.getBoundingClientRect();
  const gap = 12;
  const width = sortDialog.offsetWidth;
  const height = sortDialog.offsetHeight;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const fitsLeft = anchor.left - gap - width >= gap;
  const left = fitsLeft ? anchor.left - gap - width : anchor.right - width;
  const top = fitsLeft ? anchor.top : anchor.bottom + 8;
  sortDialog.style.left = `${Math.max(gap, Math.min(left, viewportWidth - width - gap))}px`;
  sortDialog.style.top = `${Math.max(gap, Math.min(top, viewportHeight - height - gap))}px`;
}
window.addEventListener('resize', () => {
  if (sortDialog.open) positionSortDialog();
});
sortToggle.addEventListener('click', () => {
  cityFilter.value = activeFilters.city;
  distanceFilter.value = activeFilters.distance;
  sortDialog.showModal();
  positionSortDialog();
  sortToggle.setAttribute('aria-expanded', 'true');
});
closeSort.addEventListener('click', () => sortDialog.close());
resetSort.addEventListener('click', () => {
  cityFilter.value = '';
  distanceFilter.value = '';
});
sortDialog.addEventListener('click', event => {
  const r = sortDialog.getBoundingClientRect();
  if (event.target === sortDialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) {
    sortDialog.close();
  }
});
sortDialog.addEventListener('close', () => sortToggle.setAttribute('aria-expanded', 'false'));
sortForm.addEventListener('submit', event => {
  event.preventDefault();
  activeFilters.city = cityFilter.value;
  activeFilters.distance = distanceFilter.value;
  sortDialog.close();
  render(search.value);
});

// job dialog
const jobDialog = document.getElementById('jobDialog');
const jobForm = document.getElementById('jobForm');
document.querySelector('.add-job').addEventListener('click', () => signedIn() && jobDialog.showModal());
document.getElementById('cancelJob').addEventListener('click', () => jobDialog.close());
jobDialog.addEventListener('click', event => {
  const r = jobDialog.getBoundingClientRect();
  if (event.target === jobDialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) {
    jobDialog.close();
  }
});

const rub=n=>n.toLocaleString('ru-RU')+' ₽';
function wallet(value){
  $('balance').textContent=rub(value.balance);
  $('reserved').textContent='В резерве · '+rub(value.reserved);
}
function checkout(title,amount,description,action,submit){
  const dialog=$('checkout'), button=$('pay');
  $('payTitle').textContent=title;
  $('amount').textContent=rub(amount);
  $('explain').textContent=description;
  $('payError').textContent='';
  button.textContent=action;
  $('dismissPay').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(button.disabled)e.preventDefault();};
  button.onclick=async()=>{
    button.disabled=$('dismissPay').disabled=true;
    try{
      await submit();
      dialog.close();
    }catch(err){$('payError').textContent=err.message;}
    finally{button.disabled=$('dismissPay').disabled=false;}
  };
  dialog.showModal();
}
let pending;
jobForm.addEventListener('submit',e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(jobForm));
  data.reward=Number(data.reward);
  const signature=JSON.stringify(data);
  if(pending?.signature!==signature)pending={signature,id:crypto.randomUUID()};
  data.requestId=pending.id;
  data.confirmed=true;
  checkout('Оплата задания',data.reward,
    'Сумма будет зарезервирована до подтверждения в чате. Реальные деньги не списываются.',
    'Оплатить',async()=>{
      await api('jobs',data);
      pending=null;
      jobForm.reset();
      jobDialog.close();
      activeFilters={city:'',distance:''};
      search.value='';
      $('cardsScroll').scrollTop=0;
      loadJobs().catch(report);
      api('wallet').then(wallet).catch(report);
    });
});
const detailDialog = document.getElementById('detailDialog');
const chatDialog = document.getElementById('chatDialog');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
let selectedJob = null;
let lastCard = null;
const setText = (id, value) => { document.getElementById(id).textContent = value; };
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase();
function showDetails(job) {
  selectedJob = job;
  const status = getDistanceStatus(job.city, document.getElementById('profileAddress').value);
  setText('detailTitle', job.name);
  setText('detailAddress', job.city + ', ' + job.address);
  setText('detailReward', job.reward.toLocaleString('ru-RU') + ' ₽');
  setText('detailDescription', job.fullDesc || job.desc);
  setText('detailClient', job.client);
  setText('detailAvatar', initials(job.client));
  const badge = document.getElementById('detailDistance');
  badge.className = 'distance-pill ' + status.className;
  badge.textContent = status.text.replace('Расстояние: ', '');

  const own=job.owner===me?.id;
  $('openChat').hidden=!!job.demo || (!!job.paid && !own);
  $('openChat').textContent=own?'Посмотреть сообщения':'Написать заказчику';
  document.querySelector('.client-note').textContent=job.demo?'Пример задания · чат недоступен':own?'Это твоё задание':'';
  detailDialog.showModal();
  detailDialog.scrollTop = 0;
}
function activateCard(card) {
  const job = jobs.find(item => String(item.id) === card.dataset.jobId);
  if (job) { lastCard = card; showDetails(job); }
}
grid.addEventListener('click', event => {
  const card = event.target.closest('[data-job-id]');
  if (card) activateCard(card);
});
grid.addEventListener('keydown', event => {
  const card = event.target.closest('[data-job-id]');
  if (card && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault(); activateCard(card);
  }
});
document.getElementById('backToDetail').addEventListener('click', () => {
  chatDialog.close();
  if (selectedJob) showDetails(selectedJob);
});
document.getElementById('closeDetail').addEventListener('click', () => detailDialog.close());
document.getElementById('closeChat').addEventListener('click', () => chatDialog.close());
[detailDialog, chatDialog].forEach(dialog => {
  dialog.addEventListener('click', event => {
    const r = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!detailDialog.open && !chatDialog.open && lastCard?.isConnected) lastCard.focus({preventScroll: true});
  });
});


const access=$('access');
access.elements.city.innerHTML=$('jobCity').innerHTML;
const passwordField=$('password');
const togglePassword=$('togglePassword');
function showPassword(visible){
  passwordField.type=visible?'text':'password';
  togglePassword.title=visible?'Скрыть пароль':'Показать пароль';
  togglePassword.setAttribute('aria-label',togglePassword.title);
}
togglePassword.onclick=()=>showPassword(passwordField.type==='password');
$('auth').addEventListener('close',()=>{
  showPassword(false);
  passwordField.value='';
});
$('switchMode').onclick=()=>{
  showPassword(false);
  const registering=$('extra').hidden;
  $('extra').disabled=$('extra').hidden=!registering;
  $('authTitle').textContent=registering?'Регистрация':'Вход';
  access.querySelector('button[type=submit]').textContent=registering?'Зарегистрироваться':'Войти';
  access.elements.password.autocomplete=registering?'new-password':'current-password';
  $('switchMode').textContent=registering?'Уже есть аккаунт':'Создать аккаунт';
  access.querySelector('p').textContent='';
};
for(const id of ['auth','threads']) $(id).querySelector('.icon-close').onclick=()=>$(id).close();
access.onsubmit=async e=>{
  showPassword(false);
  e.preventDefault();
  const button=access.querySelector('button[type=submit]');
  button.disabled=true;
  try{
    await api($('extra').hidden?'login':'register',Object.fromEntries(new FormData(access)));
    location.reload();
  }catch(err){access.querySelector('p').textContent=err.message;}
  finally{button.disabled=false;}
};
$('logout').onclick=()=>api('logout',{}).then(()=>location.reload()).catch(report);

async function loadJobs(){
  const list=await api('jobs');
  if(JSON.stringify(jobs)!==JSON.stringify(list) || !list.length){
    jobs=list;
    render(search.value);
  }
}
async function inbox(jobId){
  if(!signedIn()) return;
  const list=$('conversations');
  list.textContent='Загрузка…';
  $('threads').showModal();
  const rows=await api('threads');
  list.replaceChildren();
  for(const row of rows){
    if(jobId && row.job!==jobId) continue;
    const button=document.createElement('button');
    const preview=document.createElement('span');
    button.textContent=row.peer+' · '+row.name;
    preview.textContent=row.body;
    button.append(preview);
    button.onclick=async()=>{
      try{
        await loadJobs();
        $('threads').close();
        openThread(row.id,jobs.find(j=>j.id===row.job),row.peer);
      }catch(err){report(err);}
    };
    list.append(button);
  }
  if(!list.children.length) list.textContent='Пока нет сообщений';
}
$('inbox').onclick=()=>inbox().catch(report);
$('openChat').onclick=async()=>{
  if(!signedIn())return;
  const job=selectedJob;
  try{
    if(job.owner===me.id){
      detailDialog.close();
      await inbox(job.id);
      return;
    }
    const row=await api('threads',{job:job.id});
    if(detailDialog.open && job===selectedJob){
      detailDialog.close();
      openThread(row.id,job,job.client);
    }
  }catch(e){report(e);}
};
function openThread(id,job,peer){
  selectedJob=job;
  thread={id,last:-1,peer};
  $('transfer').hidden=true;
  $('release').hidden=true;
  setText('chatClient',peer);
  setText('chatAvatar',initials(peer));
  setText('chatJob',job.name);
  chatInput.value='';
  chatMessages.textContent='Загрузка…';
  chatDialog.showModal();
  refreshThread().catch(report);
  chatInput.focus();
}
async function refreshThread(body){
  const current=thread;
  const rows=await api('threads/'+current.id,body);
  if(current===thread && chatDialog.open)syncPayment(current).catch(report);
  const latest=rows.at(-1)?.id || 0;
  if(current!==thread || latest<=current.last)return;
  const stick=current.last<0 || body || chatMessages.scrollHeight-chatMessages.scrollTop-chatMessages.clientHeight<60;
  current.last=latest;
  chatMessages.replaceChildren();
  if(!rows.length)chatMessages.textContent='Начни переписку по заданию';
  for(const m of rows){
    const row=document.createElement('div');
    row.className='message-row'+(m.sender===me.id?'':' incoming');
    const bubble=document.createElement('div');
    bubble.className='message-bubble';
    bubble.textContent=m.body;
    const time=document.createElement('span');
    time.className='message-time';
    time.textContent=new Date(m.sent).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
    bubble.append(time);
    row.append(bubble);
    chatMessages.append(row);
  }
  if(stick) chatMessages.scrollTop=chatMessages.scrollHeight;
}
$('chatForm').onsubmit=async e=>{
  e.preventDefault();
  const text=chatInput.value.trim(), current=thread;
  if(!text || chatInput.disabled)return;
  chatInput.disabled=true;
  try{
    await refreshThread({text});
    if(thread===current)chatInput.value='';
  }catch(err){report(err);}
  finally{chatInput.disabled=false;if(chatDialog.open)chatInput.focus();}
};
async function start(){
  me=await api('me');
  if(me){
    wallet(me);
    profileName.textContent=me.name;
    $('loginLabel').value=me.login;
    $('profileAddress').value=me.city;
    currentAvatar=JSON.parse(me.avatar);
    showAvatar();
  }else{
    profileButton.textContent='Войти';
    profileButton.classList.add('guest');
    $('distanceFilter').disabled=true;
    $('distanceFilter').options[0].textContent='Войди для оценки расстояния';
  }
  await loadJobs();
  setInterval(()=>{
    if(!document.hidden && chatDialog.open)refreshThread().catch(report);
  },2000);
  setInterval(()=>{
    if(!document.hidden && !document.querySelector('dialog[open]'))loadJobs().catch(report);
  },6000);
}
start().catch(report);

async function syncPayment(current,confirm=false){
  const info=await api('threads/'+current.id+'/payment',confirm?{}:undefined);
  if(current!==thread || !chatDialog.open || (current.finished && info.status==='reserved'))return;
  current.finished=info.status!=='reserved';
  wallet(info);
  const amount=rub(info.amount);
  const labels={
    legacy:'Старое задание без резерва',
    reserved:'В резерве · '+amount,
    paid:(info.owner?'Переведено исполнителю · ':'Зачислено на баланс · ')+amount,
    closed:'Задание оплачено другому исполнителю'
  };
  $('transfer').hidden=false;
  $('transferStatus').textContent='Тестовый платёж · '+labels[info.status];
  $('release').hidden=!info.owner || current.finished;
  $('release').onclick=()=>checkout('Подтвердить оплату?',info.amount,
    'Получатель — '+current.peer+'. Подтверди, только если работа выполнена. Отменить перевод нельзя.',
    'Перевести',async()=>{
      await syncPayment(current,true);
      loadJobs().catch(report);
    });
}

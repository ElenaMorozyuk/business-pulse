'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2,useGrouping:'always'});
const num=n=>n===null?'—':fmt.format(n);
// Передаём долю напрямую, без промежуточного умножения в двоичной арифметике.
const percent=new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1,roundingMode:'halfExpand'});
const pct=n=>n===null?'—':percent.format(n).replace(/\s+%$/,'%');
const signed=n=>(n<0?'−':n>0?'+':'')+num(Math.abs(n));
const ratio=(a,b)=>b?a/b:null;
// Суммируем десятичные значения в общих единицах до пересчёта в рубли.
function sum(rows,key){
  const parts=rows.map(r=>String(r[key]).split(/[.e]/));
  if(rows.some(r=>String(r[key]).includes('e')))return rows.reduce((s,r)=>s+r[key],0);
  const digits=parts.reduce((d,p)=>Math.max(d,p[1]?.length||0),0);
  const total=parts.reduce((s,[a,b=''])=>s+BigInt(a+b.padEnd(digits,'0')),0n);
  return Number(total+'e-'+digits);
}
function metrics(r){
  const {plan:p,fact:f,traffic:t,regs:g,orders:o}=r;
  return {...r,delta:sum([{v:f},{v:-p}],'v'),rate:ratio(f,p),avg:ratio(f,o),
    tr:ratio(g,t),ro:ratio(o,g),to:ratio(o,t),
    status:!p?'План равен нулю':f<p?'Ниже плана':f>p?'Выше плана':'План выполнен'};
}
const thousandsFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3,useGrouping:'always'});
const thousands=v=>v===null?'—':thousandsFormat.format(v/1000);
// Одна копейка равна 0,00001 тыс. руб. Целые суммы остаются без лишних нулей.
const preciseFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:5,useGrouping:'always'});
function preciseThousands(amount){
  if(amount>0 && amount<0.01)return 'менее 0,00001';
  return preciseFormat.format(amount/1000);
}
const deltaThousands=v=>(v<0?'−':v>0?'+':'')+preciseThousands(Math.abs(v));
const comparisonKeys=['traffic','tr','ro','to','avg'];
const belowMean=(r,k)=>r[k]!==null && means[k]!=null && means[k]-r[k]>Number.EPSILON*means[k]*4;
let means={};
function columnMeans(rows){
  return Object.fromEntries(comparisonKeys.map(k=>{
    const defined=rows.filter(r=>r[k]!==null);
    return [k,ratio(sum(defined,k),defined.length)];
  }));
}
const columns=[
  ['name','Салон',esc],['plan','План, тыс. руб.',thousands],['planShare','Доля в плане, %',pct],['fact','Факт, тыс. руб.',thousands],['rate','План, %',pct],
  ['delta','Отклонение, тыс. руб.',deltaThousands],['traffic','Трафик'],['regs','Регистрации'],['orders','Заказы'],
  ['avg','Средний чек, тыс. руб.',thousands],['tr','Трафик → рег.',pct],['ro','Рег. → заказ',pct],['to','Трафик → заказ',pct],['status','Статус',esc]
];
let salons=[],behind=[],only=false,key='delta',direction=1;
function pressed(id,on){$(id).setAttribute('aria-pressed',String(on));}
function theme(dark){
  document.body.classList.toggle('dark',dark);
  pressed('light',!dark);pressed('dark',dark);
}
$('light').onclick=()=>theme(false);
$('dark').onclick=()=>theme(true);
function compare(a,b){
  const x=a[key],y=b[key];
  if(x===null||y===null)return (x===null)-(y===null);
  return direction*(typeof x==='string'?x.localeCompare(y,'ru'):x-y);
}
function table(){
  const list=(only?behind:salons).slice().sort(compare);
  pressed('all',!only);pressed('below',only);
  $('empty').hidden=list.length>0;
  $('sort').value=key+direction;
  columns.forEach(([k,title],i)=>{
    const th=$('columns').children[i];
    th.setAttribute('aria-sort',key!==k?'none':direction===1?'ascending':'descending');
    th.firstChild.textContent=title+(key===k?(direction===1?' ↑':' ↓'):'');
  });
  
  $('means').innerHTML=columns.map(([k,,format=num])=>k==='name'?'<th scope="row">Среднее</th>':
    '<td>'+(Object.hasOwn(means,k)?format(means[k]):'')+'</td>').join('');
  $('rows').innerHTML=list.map(r=>{
    const tone=!r.plan||!r.delta?'neutral':r.delta<0?'bad':'good';
    return '<tr class="'+tone+(r.priority?' priority':'')+'">'+columns.map(([k,,format=num])=>{
      const tag=k==='name'?'th':'td';
      const v=r[k],mean=means[k];
      const low=belowMean(r,k);
      const hint=k==='delta'?signed(v)+' ₽':k==='planShare'&&r.priority?'Одна из крупнейших долей в плане сети':low?(k==='avg'?num(v)+' ₽. Среднее по салонам '+num(mean)+' ₽':'Ниже среднего по салонам ('+format(mean)+')'):format===thousands && v!==null?num(v)+' ₽':'';
      return '<'+tag+' class="'+k+(low?' low':'')+'"'+(hint?' title="'+hint+'"':'')+'><span>'+format(v)+'</span></'+tag+'>';
    }).join('')+'</tr>';
  }).join('');
}
$('reverse').onclick=()=>{direction*=-1;table();};
for(const [k,title] of columns){
  const th=document.createElement('th'),button=document.createElement('button');
  button.onclick=()=>{direction=k===key?-direction:k==='planShare'?-1:1;key=k;table();};
  th.append(button);$('columns').append(th);
  for(const d of [1,-1])$('sort').add(new Option(title+(d===1?' ↑':' ↓'),k+d));
}
$('sort').onchange=()=>{const i=$('sort').selectedIndex;key=columns[Math.floor(i/2)][0];direction=i%2?-1:1;table();};
$('all').onclick=()=>{only=false;table();};
$('below').onclick=()=>{only=true;table();};
function graph(revenue){
  const max=salons.reduce((m,r)=>Math.max(m,r.plan,r.fact),0);
  const scale=max>=1000?1000:1;
  const power=10**Math.floor(Math.log10((max||3)/3));
  const tick=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*power*3>=max)*power||1;
  $('unit').textContent=scale===1?'руб.':'тыс. руб.';
  $('shareHint').textContent=revenue?'Под названиями — доля в выручке сети':'Доля не определена — выручка сети равна нулю';
  const axis=[3,2,1,0].map(n=>'<span>'+num(n*tick/scale)+'</span>').join('');
  $('plot').innerHTML='<div class="axis">'+axis+'</div><div class="bars">'+salons.map(r=>{
    const share=pct(ratio(r.fact,revenue));
    const label=esc(r.name)+' · План '+num(r.plan)+' ₽ · Факт '+num(r.fact)+' ₽ · Доля в выручке сети '+share;
    return '<div class="pair" role="img" aria-label="'+label+'" title="'+label+'">'+
      [r.plan,r.fact].map(v=>'<i style="height:'+v/(3*tick)*100+'%"></i>').join('')+
      '<span>'+esc(r.name)+'</span><b class="share">'+share+'</b></div>';
  }).join('')+'</div>';
}
const signals=[
  ['avg','Средний чек','Сравните состав заказов и размер скидок с салонами с похожим ассортиментом.'],
  ['traffic','Трафик','Сверьте часы работы и посещаемость по дням, проверьте источники трафика.'],
  ['tr','Визит → регистрация','Проверьте, как консультанты встречают посетителей и фиксируют обращения.'],
  ['ro','Регистрация → заказ','Разберите незавершённые расчёты и договоритесь о повторных контактах с клиентами.'],
  ['to','Визит → заказ','Проследите путь от первого визита до заказа на нескольких обращениях.']
];
function noteMoney(value,withSign=false){
  return (withSign?deltaThousands(value):preciseThousands(value))+' тыс. руб.';
}
// Средний чек может содержать дробную часть от деления. Сохраняем прежнюю точность.
const checkAmount=v=>v>0 && v<1?noteMoney(v):thousands(v)+' тыс. руб.';
function diagnosis(r,full){
  const weak=signals.filter(([k])=>belowMean(r,k));
  const missing=signals.filter(([k])=>r[k]===null);
  const risk=r.plan>0 && r.delta<0;
  const status=!r.plan?r.status:r.status+' · '+noteMoney(r.delta,true);
  const title='<header><b>'+esc(r.name)+'</b><span>'+status+'</span></header>';
  const gaps=weak.map(([k,label])=>{
    const diff=means[k]-r[k];
    const value=v=>k==='avg'?checkAmount(v):k==='traffic'?num(v):pct(v);
    const d=k==='avg'?checkAmount(diff):k==='traffic'?num(diff):num(diff*100)+' п. п.';
    return '<li>'+label+' <b>'+value(r[k])+'</b> при среднем '+value(means[k])+
      (full?' (ниже на '+(k!=='avg' && diff*(k==='traffic'?1:100)<0.005?'менее 0,01':d)+')':'')+'</li>';
  }).join('');
  const facts=gaps?'<ul>'+gaps+'</ul>':'<p>Среди доступных показателей нет значений ниже среднего.</p>';
  const unavailable=missing.length?'<p>Нет данных для расчёта ('+missing.map(x=>x[1].toLowerCase()).join(', ')+').</p>':'';
  // Общую конверсию не считаем отдельной причиной, если уже виден слабый этап.
  const actions=weak.filter(([k])=>k!=='to'||!belowMean(r,'tr')&&!belowMean(r,'ro'));
  // В краткой карточке начинаем с наибольшего относительного разрыва.
  actions.sort(([a],[b])=>r[a]/means[a]-r[b]/means[b]);
  let advice=actions.map(x=>x[2]);
  if(!r.traffic)advice=['Проверьте учёт посещений и часы работы салона.'];
  else if(!r.regs)advice=[signals[2][2]];
  else if(!r.orders)advice=[signals[3][2]];
  else if(!advice.length && risk)advice=['Сопоставьте план с потоком посетителей и числом заказов, необходимым при текущем чеке.'];
  else if(!advice.length && !r.plan)advice=['Уточните план продаж салона.'];
  const next=advice.length?'<div class="advice"><b>'+(risk?'Как помочь':'Что проверить')+'</b>'+
    (full?advice:advice.slice(0,1)).map(a=>'<p>'+a+'</p>').join('')+'</div>':'';
  return '<section class="diagnosis'+(risk?' at-risk':'')+'">'+title+facts+unavailable+next+'</section>';
}
function analysisPanel(){
  const ordered=salons.slice().sort((a,b)=>Number(b.priority)-Number(a.priority)||a.delta-b.delta);
  const keys=ordered.filter(r=>r.priority);
  const cards=keys.length?'<div class="diagnoses">'+keys.map(r=>diagnosis(r,false)).join('')+'</div>':'';
  return '<div class="analysis"><small>Сравнение со средними по салонам. Для выяснения причин нужны дополнительные данные.</small>'+
    cards+'<details id="allAdvice"><summary>Разбор всех салонов ('+ordered.length+')</summary>'+
    '<div class="search-row"><input id="salonSearch" type="search" aria-label="Поиск по названию салона" placeholder="Найти салон по названию" autocomplete="off" aria-controls="results">'+
    '<button type="button" id="clearSearch" hidden>Сбросить</button><span id="found" role="status"></span></div>'+
    '<div id="results" class="diagnoses">'+ordered.map(r=>diagnosis(r,true)).join('')+'</div></details></div>';
}
function setupSearch(){
  const field=$('salonSearch');
  const normalize=s=>s.trim().toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
  const cards=Array.from($('results').children,el=>[el,normalize(el.querySelector('header b').textContent)]);
  function update(){
    const q=normalize(field.value);
    let count=0;
    for(const [el,name] of cards){
      el.hidden=!name.includes(q);
      if(!el.hidden)count++;
    }
    $('clearSearch').hidden=!field.value;
    $('found').textContent=count?'Показано '+count+' из '+cards.length:'Совпадений нет. Проверьте название салона.';
  }
  field.oninput=update;
  $('clearSearch').onclick=()=>{field.value='';update();field.focus();};
  update();
}
function planDetails(n){
  // Ранжируем по исходным суммам, чтобы округление долей не влияло на отбор.
  const ranked=salons.filter(r=>r.plan>0).sort((a,b)=>b.plan-a.plan);
  const threshold=ranked[Math.min(2,ranked.length-1)]?.plan;
  for(const r of salons){
    r.planShare=ratio(r.plan,n.plan);
    r.priority=r.plan>0 && r.plan>=threshold;
  }
  const leaders=ranked.filter(r=>r.priority);
  $('total').parentElement.className=!n.plan?'neutral':n.delta<0?'missed':'met';
  const total={...n,planShare:ratio(n.plan,n.plan)};
  $('total').innerHTML=columns.map(([k,,format=num])=>k==='name'?'<th scope="row">Итого по сети</th>':
    '<td>'+format(total[k])+'</td>').join('');
  $('priorityKey').hidden=!leaders.length;
  if(!leaders.length)return '';
  const late=leaders.filter(r=>r.delta<0).sort((a,b)=>a.delta-b.delta);
  const names=leaders.map(r=>'«'+esc(r.name)+'» ('+pct(r.planShare)+')').join(', ');
  const weight=pct(sum(leaders,'plan')/n.plan);
  const message=late.length?'В первую очередь разберите отставание в '+(late.length===1?'салоне ':'салонах ')+late.map(r=>'«'+esc(r.name)+'» ('+noteMoney(r.delta,true)+')').join(', ')+'.':
    leaders.length===1?'Салон выполняет план.':'Все эти салоны выполняют план.';
  return '<div class="priority-note"><b>В фокусе руководителя</b><p>'+(leaders.length===1?'На салон «'+esc(leaders[0].name)+'» приходится '+weight+' плана сети.':names+' вместе отвечают за '+weight+' плана сети.')+'</p><p>'+message+'</p></div>';
}
function summary(n){
  const over=salons.filter(r=>r.plan>0&&r.delta>0);
  const worst=behind.filter(r=>r.delta===behind[0].delta);
  const count=n=>n%10===1&&n%100!==11?'салон':
    [2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?'салона':'салонов';
  const text=!n.plan?'План сети равен нулю.':
    n.delta<0?'До плана не хватило '+noteMoney(-n.delta):
    n.delta>0?'План превышен на '+noteMoney(n.delta):'План выполнен точно.';
  const lines=[n.rate===null?'Выручка сети составила '+noteMoney(n.fact):'Сеть выполнила план на '+pct(n.rate)+'.'];
  if(n.plan && !n.delta)lines.push('Отклонение составило '+noteMoney(0));
  const loss=behind.length;
  const group=(n,verb)=>n+' '+count(n)+' '+verb+(count(n)==='салон'?'':'и');
  lines.push(loss?group(loss,'недобрал')+' до плана '+noteMoney(-sum(behind,'delta')):'Отстающих нет.');
  if(over.length)lines.push(group(over.length,'превысил')+' план на '+noteMoney(sum(over,'delta')));
  const unplanned=salons.filter(r=>!r.plan && r.fact>0);
  if(n.plan && unplanned.length)lines.push('Выручка салонов с нулевым планом составила '+noteMoney(sum(unplanned,'fact')));
  const detail=lines.map(line=>'<p>'+line+'</p>').join('');
  $('summary').classList.toggle('warn',!!worst.length);
  $('summary').innerHTML='<div><h2>'+text+'</h2>'+detail+planDetails(n)+'</div>'+
    (worst.length?'<aside><small>Наибольшее отставание</small><div class="line"><b>'+
    worst.map(r=>esc(r.name)).join(', ')+'</b><b>'+(worst.length>1?'по ':'')+noteMoney(worst[0].delta,true)+'</b></div></aside>':'')+analysisPanel();
}
function render(data,source){
  salons=data.map(metrics).sort((a,b)=>a.delta-b.delta);
  means=columnMeans(salons);
  behind=salons.filter(r=>r.plan>0&&r.delta<0);
  const n=metrics(Object.fromEntries(['plan','fact','traffic','regs','orders'].map(k=>[k,sum(salons,k)])));
  $('source').textContent=source+'　/　Салонов — '+salons.length;
  $('metrics').innerHTML=[['Выполнение плана',pct(n.rate)],['Выручка',thousands(n.fact)],['План продаж',thousands(n.plan)],['Средний чек',thousands(n.avg)]]
    .map(([label,value],i)=>'<article>'+label+'<div class="line"><strong>'+value+'</strong>'+
    (i?'<span class="money-unit">тыс. руб.</span>':n.rate===null?'':'<meter aria-label="Выполнение плана" value="'+Math.min(1,n.rate)+'"></meter>')+'</div></article>').join('');
  const step=(title,v)=>'<div>'+title+'<strong>'+num(v)+'</strong></div>';
  const arrow=v=>'<b>'+pct(v)+'<i></i></b>';
  $('steps').innerHTML=step('Трафик',n.traffic)+arrow(n.tr)+step('Регистрации',n.regs)+arrow(n.ro)+step('Заказы',n.orders);
  $('conversion').innerHTML='Конверсия трафика в заказ <strong>'+pct(n.to)+'</strong>';
  only=false;key='delta';direction=1;
  $('all').textContent='Все '+salons.length;
  $('below').textContent='Ниже плана  '+behind.length;
  $('note').hidden=!salons.some(r=>!r.plan||!r.orders);
  graph(n.fact);summary(n);setupSearch();table();
  $('start').hidden=true;$('report').hidden=false;
  $('plot').scrollLeft=document.querySelector('.scroll').scrollLeft=0;
}
let ticket=0;
async function load(file){
  const current=++ticket;
  $('error').textContent='';$('loading').textContent='Проверяю данные…';
  try{
    check(/\.xlsx$/i.test(file.name),'Выберите книгу Excel с расширением .xlsx.');
    check(file.size<=16*1024*1024,'Размер файла превышает 16 МБ. Оставьте только таблицу.');
    const data=await readExcel(await file.arrayBuffer());
    if(current===ticket)render(data,file.name);
  }catch(e){
    if(current===ticket)$('error').textContent=(e.constructor===Error?e.message:'Не удалось прочитать книгу. Сохраните её заново как .xlsx.')+($('report').hidden?'':' Предыдущий отчёт сохранён на экране.');
  }finally{if(current===ticket)$('loading').textContent='';}
}
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)load(file);};
// Safari ограничивает download для file://. Оба действия используют одну книгу из памяти вкладки.
function exampleFile(){
  try{
    if(typeof demoData!=='string'||!demoData)return null;
    const bytes=Uint8Array.from(atob(demoData),c=>c.charCodeAt(0));
    return new File([bytes],'Салоны.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }catch{
    return null;
  }
}
const demoBook=exampleFile();
if(demoBook)$('downloadExample').href=URL.createObjectURL(demoBook);
$('demo').onclick=$('example').onclick=()=>{
  if(!demoBook){
    $('error').textContent='Встроенный пример недоступен. Нажмите «Загрузить Excel» и выберите файл «Салоны.xlsx» из папки outputs/01a2a352.'+
      ($('report').hidden?'':' Предыдущий отчёт сохранён на экране.');
    return;
  }
  load(demoBook);
};

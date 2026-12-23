const {chromium}=require('playwright'),zip=require('jszip'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/Applications/Yandex.app/Contents/MacOS/Yandex'});
 try{
 const page=await b.newPage({offline:true,viewport:{width:1280,height:1200}});
 page.setDefaultTimeout(3000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
 await page.goto(require('url').pathToFileURL(__dirname+'/index.html').href);
 const txt=async s=>(await page.innerText(s)).replace(/\s+/g,' ');
 const click=s=>page.click('#'+s);
 const checkTheme=async dark=>{
   assert.equal(await page.locator('body.dark').count(),Number(dark));
   assert.equal(await page.getAttribute('#dark','aria-pressed'),String(dark));
   assert.equal(await page.getAttribute('#light','aria-pressed'),String(!dark));
 };
 await checkTheme(true);
 await page.screenshot({path:'images/start.png',fullPage:true});await click('example');await page.waitForSelector('#report');
 console.log(await txt('#error'),await txt('#metrics'),errors);
 await checkTheme(true);await click('light');await checkTheme(false);await page.mouse.move(0,0);
 await page.screenshot({path:'images/light.png',fullPage:true});
 const shares=()=>page.locator('.pair').evaluateAll(pairs=>pairs.map(p=>[p.querySelector('span').textContent,p.querySelector('.share').textContent]));
 const colors=async status=>{
   const check=await page.evaluate(status=>{
     const bg=e=>getComputedStyle(e).backgroundColor;
     const rows=[...document.querySelectorAll('tfoot tr')];
     const color=bg(rows[0].firstChild);
     const reference=document.createElement('div');
     reference.style.backgroundColor=status==='met'?'var(--met-bg)':status==='missed'?'var(--low-bg)':'var(--bg)';
     document.body.append(reference);
     const result=[rows[0].offsetHeight,rows[1].offsetHeight,rows.every(r=>[...r.children].every(e=>bg(e)===bg(reference)))];
     for(const row of document.querySelectorAll('.priority')){
       reference.style.backgroundColor=row.classList.contains('bad')?'var(--low-bg)':'var(--met-bg)';
       result.push(['.name','.planShare'].every(k=>bg(row.querySelector(k))===bg(reference)));
     }
     reference.remove();return result;
   },status);
   assert.equal(check[0],check[1]);assert(check.slice(2).every(Boolean));
 };
 const checkNote=async()=>{
   const text=(await page.textContent('#summary')).replace(/\s+/g,' ');
   assert.doesNotMatch(text,/₽|(?<!тыс\. )руб\./);
   for(const status of await page.locator('#results header span').allTextContents()){
     assert.match(status.replace(/\s+/g,' '),/тыс\. руб\.$|План равен нулю/);
   }
 };
 const main=async()=>{
 await checkNote();
 await colors('missed');
 const initial=await shares();
 assert(await page.locator('#columns button').evaluateAll(btns=>btns.length===14 && btns.every(el=>getComputedStyle(el).textAlign==='center')));
 assert.equal(await page.locator('tbody .name').first().evaluate(el=>getComputedStyle(el).textAlign),'left');
 assert.equal(await page.locator('tbody .plan').first().evaluate(el=>getComputedStyle(el).textAlign),'right');
 assert.deepEqual(initial,[['Клён','10,9%'],['Кедр','13,3%'],['Ольха','9,8%'],['Ива','7,1%'],['Сосна','10%'],['Бук','9,1%'],['Дуб','11,1%'],['Вяз','7,3%'],['Липа','6,7%'],['Ясень','14,7%']]);
 assert(await page.locator('.share').evaluateAll(items=>items.every(e=>{
   const box=e.getBoundingClientRect(),plot=document.getElementById('plot');
   return box.bottom<=plot.getBoundingClientRect().top+plot.clientHeight && box.width<=e.parentElement.clientWidth;
 })));

 assert.equal(await page.locator('tbody tr').count(),10);
 assert.equal(await page.locator('.pair').count(),10);
 assert.match(await txt('#metrics'),/90%.*9 000\s*тыс. руб.*10 000\s*тыс. руб.*90\s*тыс. руб/);
 assert.match(await txt('#steps'),/1 000.*20%.*200.*50%.*100/);
 assert.match(await txt('#conversion'),/10%/);
 const avgs=(await page.locator('.avg').allTextContents()).map(x=>Number(x.replace(/\s/g,'')));
 assert.equal(new Set(avgs).size,10);assert.equal(Math.min(...avgs),64);assert.equal(Math.max(...avgs),132);
 assert.match(await txt('tbody tr:nth-child(4)'),/\b64\b/);
 assert.match(await txt('tbody tr:nth-child(8)'),/\b132\b/);
 const summary=await txt('#summary');assert.match(summary,/1 000 тыс. руб.*90%.*1 280 тыс. руб.*280 тыс. руб.*Клён.*−420 тыс. руб./);
 assert.equal(await txt('tbody tr:first-child .plan'),'1 400');
 assert.equal(await txt('tbody tr:first-child .fact'),'980');
 assert.equal(await txt('tbody tr:first-child .avg'),'70');
 assert.equal(await page.locator('#summary > div > p').count(),3);
 const marked=async()=>page.locator('tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.querySelectorAll('td.low'),c=>c.classList[0]).join(',')));
 const expected=['avg,tr,to','avg,tr,to','avg,tr,ro,to','traffic,avg,ro','ro,to','traffic,avg,tr','ro,to','traffic,tr,ro,to','traffic,avg,tr','tr,ro,to'];
 assert.deepEqual(await marked(),expected);
 const averages=await txt('#means');
 assert.match(averages,/100.*20,6%.*52,9%.*10,3%/);
 const total=await txt('#total');
 assert.match(total,/Итого по сети 10 000 100% 9 000 90% −1 000 1 000 200 100 90 20% 50% 10% Ниже плана/);
 assert.deepEqual(await page.locator('.priority .name').allTextContents(),['Клён','Кедр','Ясень']);
 assert.match(await txt('.priority-note'),/Кедр.*15%.*Клён.*14%.*Ясень.*12%.*41%.*Клён.*−420 тыс. руб.*Кедр.*−300 тыс. руб./);
 assert.equal(await page.locator('.analysis > .diagnoses .diagnosis').count(),3);
 assert.match(await txt('.analysis > .diagnoses .diagnosis:first-child'),/Клён.*70 тыс. руб.*93,6 тыс. руб..*15%.*20,6%.*10%.*10,3%.*Проверьте/);
 await page.focus('#allAdvice summary');await page.keyboard.press('Enter');
 assert.equal(await page.locator('#allAdvice .diagnosis:visible').count(),10);
 assert.match(await txt('#allAdvice .diagnosis'),/23,6 тыс. руб.*5,56 п. п.*Проверьте/);
 await page.fill('#salonSearch','  кЛЕн ');
 assert.equal(await page.locator('#results .diagnosis:visible').count(),1);
 assert.equal(await txt('#results .diagnosis:visible header b'),'Клён');
 await page.fill('#salonSearch','не найдено');
 assert.equal(await page.locator('#results .diagnosis:visible').count(),0);
 assert.match(await txt('#found'),/Совпадений нет/);
 await click('clearSearch');assert.equal(await page.locator('#results .diagnosis:visible').count(),10);
 await page.focus('#allAdvice summary');await page.keyboard.press('Enter');
 const network=await txt('#metrics');
 await click('below');
 assert.deepEqual(await page.locator('.name').allTextContents(),['Клён','Кедр','Ольха','Ива','Сосна','Бук']);
 assert.deepEqual((await page.locator('.delta').allTextContents()).map(x=>x.replace(/\s/g,'')),['−420','−300','−220','−160','−100','−80']);
 assert.match(await txt('tbody tr:nth-child(2)'),/150.*80.*13,3%.*75%/);
 assert.match(await txt('tbody tr:nth-child(5)'),/100.*100.*30%.*30%/);
 assert.equal(await txt('#summary'),summary);assert.equal(await txt('#metrics'),network);assert.equal(await page.locator('.pair').count(),10);
 assert.deepEqual(await shares(),initial);
 assert.deepEqual(await marked(),expected.slice(0,6));
 assert.equal(await txt('#means'),averages);
 assert.equal(await txt('#total'),total);
 assert.equal(await page.locator('.priority').count(),2);
 await click('all');assert.equal(await page.locator('tbody tr').count(),10);
 };
 await main();await click('dark');await checkTheme(true);await page.mouse.move(0,0);
 await page.screenshot({path:'images/dark.png',fullPage:true});
 await page.click('#allAdvice summary');
 await page.locator('#allAdvice').screenshot({path:'images/analysis.png'});
 await page.click('#allAdvice summary');
 const file='outputs/01a2a352/Салоны.xlsx';
 async function upload(buffer,name='test.xlsx'){
 await page.setInputFiles('#file',{name,mimeType:'application/octet-stream',buffer});
 await page.waitForFunction(()=>!document.querySelector('#loading').textContent);
 return txt('#error');
 }
 const orig=fs.readFileSync(file);
 for(let i=0;i<2;i++){assert.equal(await upload(orig),'');await main()}
 const z=await zip.loadAsync(orig),path='xl/worksheets/sheet1.xml',xml=await z.file(path).async('string');
 async function change(values){
 let s=xml;
 for(const [addr,v] of Object.entries(values)){
 const re=new RegExp('(<x:c r="'+addr+'"[^>]*><x:v>)[^<]*');
 assert(re.test(s),addr);s=s.replace(re,(_,prefix)=>prefix+v);
 }
 z.file(path,s);return z.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
 }
 // Г7. Проверяем карточку, сводку, воронку и строку при точном половинном значении.
 const oneRow=async values=>{
   await change(values);
   const sheet=await z.file(path).async('string');
   z.file(path,sheet.replace(/<x:row r="3".*?<\/x:sheetData>/s,'</x:sheetData>'));
   assert.equal(await upload(await z.generateAsync({type:'nodebuffer'})),'');
 };
 for(const [v,expected] of [[1001,'50,1%'],[1003,'50,2%']]){
   await oneRow({B2:2000,C2:v,D2:2000,E2:v,F2:1});
   for(const sel of ['#metrics','#summary','#steps','.rate','.tr'])assert((await txt(sel)).includes(expected),sel);
   assert.equal(await txt('.share'),'100%');assert.equal(await page.locator('.low').count(),0);
   console.log('Г7',v,expected);
 }
 // Т5 и Г6. Проверяем формат отдельно от округлённого процента выполнения.
 const totalDelta='#total td:nth-child(6)';
 for(const [fact,shown,status] of [
   [999.99,'−0,00001','Ниже плана'],[1000.01,'+0,00001','Выше плана'],
   [1000,'0','План выполнен'],[999.5,'−0,0005','Ниже плана'],
   [1001.01,'+0,00101','Выше плана'],[999,'−0,001','Ниже плана']
 ]){
   await oneRow({B2:1000,C2:fact,D2:10,E2:4,F2:1});
   assert.equal(await txt('.delta'),shown);
   assert.equal(await txt(totalDelta),shown);
   assert.equal(await txt('.status'),status);
   assert((await txt('.diagnosis header')).includes(shown+' тыс. руб.'));
   await click('below');
   assert.equal(await page.locator('tbody tr').count(),Number(fact<1000));
   assert.equal(await txt(totalDelta),shown);
   console.log('Т5',fact,shown,status);
 }
 // Г4. Два одинаковых недобора суммируются. Разнонаправленные отклонения компенсируются.
 for(const [second,net] of [[199.99,'−0,00002'],[200.01,'0']]){
   await change({B2:100,C2:99.99,B3:200,C3:second,D2:10,E2:4,F2:1,D3:10,E3:4,F3:1});
   const sheet=await z.file(path).async('string');
   z.file(path,sheet.replace(/<x:row r="4".*?<\/x:sheetData>/s,'</x:sheetData>'));
   assert.equal(await upload(await z.generateAsync({type:'nodebuffer'})),'');
   assert.equal(await txt(totalDelta),net);
   if(second<200)assert.match(await txt('aside'),/Сосна, Липа по −0,00001/);
   else assert.deepEqual(await page.locator('.delta').allTextContents(),['−0,00001','+0,00001']);
   console.log('Г4',second,net);
 }
 await oneRow({C2:999999.99});
 assert.match(await txt('#summary'),/не хватило 0,00001 тыс. руб./);
 await oneRow({C2:1000000});await colors('met');
 assert.match(await txt('#summary'),/Отклонение составило 0 тыс. руб./);
 await checkNote();
 assert.equal(await txt('.status'),'План выполнен');
 await oneRow({C2:0,F2:0});
 assert.equal(await txt('.share'),'—');assert.match(await txt('#shareHint'),/выручка сети равна нулю/);
 await upload(await change({C2:0,F2:0}));
 assert.equal(new Map(await shares()).get('Сосна'),'0%');
 assert.equal(await upload(orig),'');
 const before=await txt('#report');
 for(const [values,msg] of [[{B1:'План'},'План, ₽'],[{C3:''},'заполните'],[{A3:'Сосна'},'повторяется'],[{B2:-1},'неотрицательное'],[{D2:1.5},'целое'],[{E2:1.1},'целое'],[{F2:2.5},'целое'],[{E2:101},'трафик'],[{F2:31},'регистрации']]){
 const err=await upload(await change(values));console.log(err);assert(err.includes(msg));assert.equal(await txt('#report'),before);
 }
 assert((await upload(Buffer.from('bad'))).includes('прочитать'));
 assert((await upload(orig,'test.csv')).includes('расширением'));assert.equal(await txt('#report'),before);
 await upload(await change({B2:0,D2:10,E2:0,F2:0,D3:0,E3:0,F3:0}));
 const row=async name=> (await page.locator('tbody tr').filter({hasText:name}).innerText()).replace(/\s+/g,' ');
 console.log(await row('Сосна'));assert.match(await row('Сосна'),/—.*— 0% — 0% План равен нулю/);assert.match(await row('Липа'),/— — — —/);
 assert(await page.locator('tbody td.low').evaluateAll(cells=>cells.every(c=>c.textContent!=='—')));
 await click('below');assert(!(await txt('tbody')).includes('Сосна'));
 await upload(await change({B6:1200000}));
 assert.equal(await page.locator('.priority').count(),4);
 await page.click('#columns th:nth-child(3) button');
 assert.equal(await txt('.name'),'Кедр');
 await upload(await change({C2:580000}));assert.match(await txt('aside'),/Сосна, Клён/);
 await upload(await change(Object.fromEntries(Array.from({length:10},(_,i)=>['B'+(i+2),0]))));
 await checkNote();assert.match(await txt('#summary'),/Выручка сети составила 9 000 тыс. руб./);
 await colors('neutral');assert.equal(await page.locator('.priority').count(),0);
 assert.equal(await txt('#total td:nth-child(3)'),'—');
 assert.equal(await page.locator('.analysis > .diagnoses').count(),0);
 assert.equal(await page.locator('#allAdvice .diagnosis').count(),10);
 assert.match(await txt('#summary'),/Отстающих нет/);await click('below');assert(await page.isVisible('#empty'));
 await click('light');await checkTheme(false);await page.reload();await checkTheme(true);assert(await page.isVisible('#start'));assert(await page.isHidden('#report'));
 await page.setViewportSize({width:375,height:812});
 const key=k=>page.keyboard.press(k);
 for(let i=0;i<4;i++)await key('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'upload');
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),key('Enter')]);await picker.setFiles(file);
 await page.waitForSelector('#report');await main();
 await page.focus('#below');await key('Space');await key('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'reverse');await key('Enter');
 assert.equal(await txt('.name'),'Бук');
 await page.focus('#columns th:nth-child(6) button');await key('Enter');assert.equal(await txt('.name'),'Клён');
 await page.selectOption('#sort','delta-1');assert.equal(await txt('.name'),'Бук');await page.selectOption('#sort','delta1');await checkTheme(true);await page.focus('#light');await key('Enter');await checkTheme(false);await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:'images/mobile-light.png',fullPage:true});
 await click('dark');await checkTheme(true);await page.mouse.move(0,0);
 await page.screenshot({path:'images/mobile.png',fullPage:true});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 // Дополнительные книги с восемью салонами.
 const flowers='outputs/01a2a375/';
 assert.equal(await upload(fs.readFileSync(flowers+'01 Цветы — верно.xlsx')),'');
 assert.equal(await page.locator('tbody tr').count(),8);
 assert.match(await txt('#summary'),/912 тыс. руб.*106,2%.*3 салона.*490 тыс. руб.*4 салона.*1 402 тыс. руб./);
 assert.equal(await txt('tbody tr:first-child .avg'),'99');
 assert.equal(await txt('tbody tr:first-child .fact'),'1 584');
 assert.match(await txt('.priority-note'),/Лилия.*Тюльпан.*Ирис.*45,6%.*выполняют план/);
 assert.equal(await txt('#total td:nth-child(6)'),'+912');
 assert.equal(await page.locator('#allAdvice .diagnosis').count(),8);
 assert.equal(await page.locator('.analysis > .diagnoses .at-risk').count(),0);
 await colors('met');
 assert.match(await txt('#metrics'),/15 712.*14 800.*111,433/);
 await checkNote();
 const flowerReport=await page.innerHTML('#report');
 assert.match(await upload(fs.readFileSync(flowers+'02 Цветы — ошибка.xlsx')),/отсутствует столбец «Регистрации»/);
 assert.equal(await page.innerHTML('#report'),flowerReport);
 // Р2. Запрещаем только загрузку локального примера, остальные файлы доступны.
 await page.route('**/demo.js',route=>route.abort());
 await page.reload();await checkTheme(true);
 await click('example');
 assert.match(await txt('#error'),/пример недоступен.*Загрузить Excel/);
 assert(await page.isVisible('#start'));
 assert.equal(await upload(orig),'');await main();
 const saved=await txt('#report');
 await click('demo');assert.match(await txt('#error'),/пример недоступен.*сохранён/);
 assert.equal(await txt('#report'),saved);
 console.log('Р2',await txt('#error'));
 assert.deepEqual(errors,[]);console.log('OK',b.version());
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

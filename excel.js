'use strict';
const fields=['Салон','План, ₽','Факт, ₽','Трафик','Регистрации','Заказы'];
function check(ok,msg='Не удалось прочитать файл. Сохраните книгу заново в формате .xlsx без пароля.'){
  if(!ok) throw new Error(msg);
}

// Читаем только нужные части обычной книги Office Open XML.
async function archive(buffer){
  const view=new DataView(buffer), u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
  const bytes=(i,n)=>new Uint8Array(buffer,i,n), decoder=new TextDecoder();
  let end=buffer.byteLength-22;
  while(end>=0 && end>buffer.byteLength-65558 && u32(end)!==0x06054b50) end--;
  check(end>=0 && u32(end)===0x06054b50);
  let i=u32(end+16), budget=32*1024*1024;
  const files=new Map();
  for(let k=0;k<u16(end+10);k++){
    check(u32(i)===0x02014b50);
    const n=u16(i+28), path=decoder.decode(bytes(i+46,n));
    files.set(path,i);
    i+=46+n+u16(i+30)+u16(i+32);
  }
  return async (path,optional=false)=>{
    const p=files.get(path);
    if(optional && p===undefined)return null;
    check(p!==undefined);
    const h=u32(p+42),method=u16(p+10),size=u32(p+24);
    check(u32(h)===0x04034b50 && !(u16(p+8)&1) && (method===8||method===0));
    budget-=size;
    check(budget>=0,'Объём данных превышает 32 МБ. Оставьте в книге только таблицу.');
    const raw=bytes(h+30+u16(h+26)+u16(h+28),u32(p+20));
    let data=raw;
    if(method===8){
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      data=new Uint8Array(size);
      let pos=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          data.set(value,pos);pos+=value.length;
        }
      }finally{await reader.cancel().catch(()=>{});}
      check(pos===size);
    }
    check(data.length===size);
    let crc=-1;
    for(const b of data){
      crc^=b;
      for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    check((~crc>>>0)===u32(p+16));
    const xml=decoder.decode(data);
    check(!/<!DOCTYPE/i.test(xml));
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    check(!tags(doc,'parsererror').length);
    return doc;
  };
}
const tags=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
const richText=el=>tags(el,'t').map(t=>t.textContent).join('');
async function readExcel(buffer){
  const read=await archive(buffer);
  const sheets=tags(await read('xl/workbook.xml'),'sheet');
  check(sheets.length===1,'Оставьте в книге один лист с данными салонов.');
  const id=Array.from(sheets[0].attributes).find(a=>a.localName==='id')?.value;
  const rel=tags(await read('xl/_rels/workbook.xml.rels'),'Relationship').find(r=>r.getAttribute('Id')===id);
  check(rel?.getAttribute('Type')?.endsWith('/worksheet'));
  const path=rel.getAttribute('Target');
  const sheet=await read(path.startsWith('/')?path.slice(1):'xl/'+path);
  const strings=await read('xl/sharedStrings.xml',true);
  const shared=strings?tags(strings,'si').map(richText):[];
  const rows=[], names=new Set();
  let columns;
  for(const row of tags(sheet,'row')){
    const line=row.getAttribute('r'), cells=new Map();
    for(const c of tags(row,'c')){
      const col=c.getAttribute('r').match(/^[A-Z]+/)[0],type=c.getAttribute('t')||'n';
      let v=tags(c,'v')[0]?.textContent??'';
      if(type==='s')v=shared[v]??'';
      if(type==='inlineStr')v=richText(c);
      if(v.trim()||tags(c,'f').length)cells.set(col,{v:v.trim(),type});
    }
    if(!cells.size)continue;
    if(!columns){
      columns=fields.map(field=>{
        const matches=[...cells].filter(([,c])=>c.v===field);
        check(matches.length===1,'Строка '+line+' — '+(matches.length?'повторяется':'отсутствует')+' столбец «'+field+'».');
        return matches[0][0];
      });
      continue;
    }
    const name=cells.get(columns[0])?.v;
    const values=columns.map((col,j)=>{
      const cell=cells.get(col),prefix='Строка '+line+(name?' («'+name+'»)':'')+', «'+fields[j]+'» — ';
      check(cell?.v,prefix+'заполните ячейку значением.');
      if(!j){
        check(['s','str','inlineStr'].includes(cell.type),prefix+'введите название текстом.');
        const key=name.toLowerCase().replace(/\s+/g,' ');
        check(!names.has(key),prefix+'название повторяется.');
        names.add(key);return name;
      }
      const n=Number(cell.v);
      check(cell.type==='n' && Number.isFinite(n) && n>=0 && n<=Number.MAX_SAFE_INTEGER,prefix+'нужно неотрицательное число в числовой ячейке.');
      check(j<3||Number.isInteger(n),prefix+'нужно целое число.');
      return n;
    });
    const [,plan,fact,traffic,regs,orders]=values;
    const where='Строка '+line+' («'+name+'») — ';
    check(regs<=traffic,where+'«Регистрации» не могут превышать трафик.');
    check(orders<=regs,where+'«Заказы» не могут превышать регистрации.');
    rows.push({name,plan,fact,traffic,regs,orders});
  }
  check(rows.length,'Добавьте заголовки и хотя бы один салон.');
  return rows;
}

'use strict';
const $=id=>document.getElementById(id), KDV=0.20, VALID_DAYS=3;
const nf=(n,d=2)=>n.toLocaleString('tr-TR',{minimumFractionDigits:d,maximumFractionDigits:d});
const kfmt=v=>nf(v,Math.round(v*100)===v*100?2:4); // kur kutusu: tam haneleriyle (55,5764), yuvarlanmış gösterilmesin
const money=(n,c)=>(c==='EUR'?'€ ':'₺ ')+nf(n);
const num=s=>{s=String(s).trim();const v=/^\d+\.\d{1,4}$/.test(s)?parseFloat(s):parseFloat(s.replace(/\./g,'').replace(',','.'));return isFinite(v)?v:0};
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const todayStr=()=>new URLSearchParams(location.search).get('tarih')||new Date().toLocaleDateString('sv-SE');
function pick(raw){const L=raw.lists.filter(l=>l.from<=todayStr()).sort((a,b)=>a.from<b.from?1:-1)[0]||raw.lists[0];
  const d={source:L.label,mode:raw.mode||'klinik',sections:L.sections.slice()};d.sections.sort((a,b)=>(a.currency==='TL')-(b.currency==='TL'));return d}
const NS=location.pathname.replace(/[^a-z0-9]/gi,'_'); // klinik ve bayi uygulaması aynı alan adında: hafıza yolu ile ayrılır
const KS='state'+NS,KP='pin'+NS;
let DATA=null, ST=JSON.parse(localStorage.getItem(KS)||'{"q":{}}');
const save=()=>localStorage.setItem(KS,JSON.stringify(ST));

async function decrypt(pin){
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(ENC.s),iterations:250000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(ENC.i)},key,b64(ENC.c));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function tryUnlock(pin,remember){
  try{DATA=pick(await decrypt(pin))}catch(e){$('lerr').textContent='Kod yanlış.';localStorage.removeItem(KP);return}
  if(remember)localStorage.setItem(KP,pin);
  start();
}
function start(){
  $('lock').classList.add('hide');$('app').classList.remove('hide');$('bar').classList.remove('hide');
  $('src').textContent='· '+DATA.source+' fiyatları';
  if(BAYI()){document.title='Bayi Sipariş Formu';$('htitle').firstChild.nodeValue='Bayi Sipariş Formu ';$('lc').textContent='Bayi / firma adı';$('lr').textContent='Yetkili adı ve telefon';
    $('clinic').placeholder='Firma adı';$('rep').placeholder='Ad Soyad · 05xx xxx xx xx';$('kur').readOnly=true;$('kurget').classList.add('hide');$('kurlbl').textContent='EUR kuru (₺)'}
  init();
}
$('unlock').onclick=()=>tryUnlock($('pin').value,$('rem').checked);
$('pin').onkeydown=e=>{if(e.key==='Enter')$('unlock').click()};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

function init(){
  $('clinic').value=ST.clinic||'';$('rep').value=ST.rep||'';$('kur').value=ST.kur?kfmt(ST.kur):'';
  for(const k of['clinic','rep'])$(k).oninput=()=>{ST[k]=$(k).value;save()};
  $('kur').oninput=()=>{ST.kur=num($('kur').value);ST.kurDate=today();ST.kurManualDate=(ST.kurAuto&&ST.kur===ST.kurAuto)?null:today();save();kurNote();calc()};
  $('kurgo').onclick=()=>{window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>$('kur').focus(),400)};$('q').oninput=render;$('kurget').onclick=()=>loadKur(true);
  $('clear').onclick=()=>{if(confirm('Tüm adetler silinsin mi?')){ST.q={};save();render()}};
  $('pdf').onclick=makePdf;render();kurNote();
  loadKur();
}
async function loadKur(force){
  let j=null;
  try{j=await (await fetch((BAYI()?'../':'')+'kur.json?'+Date.now(),{cache:'no-store'})).json()}catch(e){}
  if(j&&j.eur){ST.kurAuto=j.eur;ST.kurInfo=j.date}
  if(BAYI()){if(ST.kurAuto)ST.kur=ST.kurAuto}   // bayi kuru değiştiremez
  else if(ST.kurAuto&&(force||ST.kurManualDate!==today())){ST.kur=ST.kurAuto;ST.kurManualDate=null}  // temsilci elle yazmadıysa Vakıfbank kuru gelir
  if(ST.kur){ST.kurDate=today();$('kur').value=kfmt(ST.kur)}
  save();kurNote();calc()}
const today=()=>new Date().toLocaleDateString('sv-SE'); // yerel tarih (gece yarısı UTC kayması olmasın)
const BAYI=()=>DATA.mode==='bayi';
function kurNote(){
  const n=$('kurnote');
  const eskiUyari=ST.kurInfo&&(new Date(today())-new Date(ST.kurInfo))/864e5>4?' ⚠ Otomatik kur '+ST.kurInfo.split('-').reverse().join('.')+' tarihli, güncel olmayabilir.':'';
  if(BAYI()){if(ST.kur){n.textContent='Kur Mesopharma tarafından belirlenir'+(ST.kurInfo?' (güncelleme '+ST.kurInfo.split('-').reverse().join('.')+')':'')+'.'+eskiUyari;n.className='note'}else{n.textContent='Kur alınamadı — internet bağlantısını kontrol edip sayfayı yenileyin.';n.className='note warn'}return}
  if(ST.kurAuto&&!BAYI()){
    const d=ST.kurInfo?ST.kurInfo.split('-').reverse().join('.'):'';
    if(ST.kurManualDate===today()&&ST.kur!==ST.kurAuto){n.textContent='Elle girilen kur kullanılıyor. Vakıfbank EUR satış kuru: '+nf(ST.kurAuto,4)+' ('+d+'). Dönmek için "Vakıfbank kuruna dön".'+eskiUyari;n.className='note warn'}
    else{n.textContent='Vakıfbank EUR satış kuru ('+d+'). Farklı bir kur söz verdiyseniz kutuya yazın.'+eskiUyari;n.className='note'}
    return}
  if(!ST.kur){n.textContent='EUR kurunu girin; EUR'+"'"+'lu ürünler bu kurla TL\'ye çevrilir.';n.className='note warn'}
  else if(ST.kurDate!==today()){n.textContent='Bu kur '+ST.kurDate.split('-').reverse().join('.')+' tarihinde girildi — bugünkü kuru kontrol edin.';n.className='note warn'}
  else{n.textContent='Kur bugün girildi.';n.className='note'}
}
const get=(code)=>ST.q[code]||{k:0,m:0,i:0,f:0};
function unit(it,k,f){if(f>0)return f;return it.tiers?(k>=5?it.tiers[2]:k>=3?it.tiers[1]:it.tiers[0]):it.price}
const netUnit=(l)=>(l.q.k>0&&(l.q.m>0||l.q.i>0))?l.tot/(l.q.k+l.q.m):0;
function line(it){const q=get(it.code),p=unit(it,q.k,q.f);return{q,p,tot:q.k*p*(1-q.i/100)}}
function render(){
  const f=$('q').value.toLocaleLowerCase('tr'),L=$('list');L.innerHTML='';let lastCur='';
  for(const s of DATA.sections){
    const its=s.items.filter(i=>!f||(i.name+' '+i.code).toLocaleLowerCase('tr').includes(f));if(!its.length)continue;
    if(s.currency!==lastCur){lastCur=s.currency;const b=document.createElement('div');b.style.cssText='background:#245037;color:#fff;margin:14px 10px 0;padding:9px 12px;border-radius:10px;font-weight:700';b.textContent=s.currency==='EUR'?'€  EURO İLE FİYATLANAN ÜRÜNLER':'₺  TL İLE FİYATLANAN ÜRÜNLER';L.appendChild(b)}
    const h=document.createElement('h2');h.textContent=s.name;L.appendChild(h);
    for(const it of its){
      const d=document.createElement('div'),q=get(it.code);d.className='p'+(q.k||q.m?' on':'');
      const pr=it.tiers?'1-2: '+nf(it.tiers[0],0)+' · 3-4: '+nf(it.tiers[1],0)+' · 5+: '+nf(it.tiers[2],0):money(it.price,s.currency);
      d.innerHTML=`<span class="pp">${pr}</span><span class="net" style="clear:right;float:right;font-size:12px;color:#245037;font-weight:600"></span><div class="pn">${it.name}</div><div class="pf">${it.code} · ${it.form}</div>
      <div class="q"><div><label>Kutu</label><input data-f="k" inputmode="numeric" value="${q.k||''}"></div>
      <div><label>MF</label><input data-f="m" inputmode="numeric" value="${q.m||''}"></div>
      <div><label>İndirim %</label><input data-f="i" inputmode="decimal" value="${q.i||''}"></div>
      ${BAYI()?'':`<div><label>Özel fiyat</label><input data-f="f" inputmode="decimal" value="${q.f||''}"></div>`}</div>`;
      const setNet=()=>{const l=line(it),n=netUnit(l);d.querySelector('.net').textContent=n?'net '+money(n,s.currency):(l.q.f>0?'özel '+money(l.q.f,s.currency):'')};setNet();
      d.querySelectorAll('input').forEach(inp=>inp.oninput=()=>{const c=get(it.code);c[inp.dataset.f]=num(inp.value);ST.q[it.code]=c;
        if(!c.k&&!c.m&&!c.i&&!c.f)delete ST.q[it.code];d.classList.toggle('on',!!(c.k||c.m));setNet();save();calc()});
      L.appendChild(d)}
  }calc()}
function totals(){
  let eur=0,tl=0;
  for(const s of DATA.sections)for(const it of s.items){const l=line(it);if(s.currency==='EUR')eur+=l.tot;else tl+=l.tot}
  const kur=ST.kur||0,eurTl=eur*kur,kh=eurTl+tl;return{eur,tl,kur,eurTl,kh,kdv:kh*KDV,gt:kh*(1+KDV)}}
function calc(){const t=totals();const w=$('kurwarn');const miss=t.eur>0&&!ST.kur;w.classList.toggle('hide',!miss);$('seur').textContent=nf(t.eur);$('stl1').textContent=nf(t.eurTl,0);
  $('stl2').textContent=nf(t.tl,0);$('skh').textContent=nf(t.kh,0);$('sgt').textContent='KDV dahil '+money(t.gt,'TL')}

/* ---------- PDF (canvas -> JPEG -> el yazımı PDF; Türkçe karakter sorunu yok) ---------- */
function rows(){
  const out=[];
  for(const s of DATA.sections){const r=s.items.map(it=>({it,...line(it)})).filter(x=>x.q.k>0||x.q.m>0);
    if(r.length)out.push({sec:s,rows:r})}return out}
async function makePdf(){
  if(!($('clinic').value.trim())){alert(BAYI()?'Bayi / firma adını yazın.':'Klinik / doktor adını yazın.');$('clinic').focus();return}
  const g=rows();if(!g.length){alert('Hiç ürün adedi girilmedi.');return}
  if(!ST.kur&&g.some(x=>x.sec.currency==='EUR')){alert('EUR kurunu girin.');$('kur').focus();return}
  if(!BAYI()&&ST.kurDate!==today()&&!confirm('EUR kuru bugün girilmedi ('+ST.kurDate.split('-').reverse().join('.')+'). Yine de devam edilsin mi?'))return;
  const t=totals(),W=1240,H=1754,M=60,F='-apple-system,Helvetica,Arial,sans-serif',pages=[];
  let cv,x,y;
  const np=()=>{cv=document.createElement('canvas');cv.width=W;cv.height=H;x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);pages.push(cv);y=M};
  const T=(s,px,py,sz,o={})=>{x.font=`${o.b?'bold ':''}${sz}px ${F}`;x.fillStyle=o.c||'#222';x.textAlign=o.a||'left';x.fillText(s,px,py)};
  const clip=(s,w,sz,b)=>{x.font=`${b?'bold ':''}${sz}px ${F}`;while(x.measureText(s).width>w&&s.length>3)s=s.slice(0,-2);return s};
  const d=new Date(),dd=n=>n.toLocaleDateString('tr-TR'),until=new Date(d.getTime()+VALID_DAYS*864e5);
  np();x.fillStyle='#245037';x.fillRect(0,0,W,120);
  T('MESOPHARMA',M,75,44,{b:1,c:'#fff'});T(BAYI()?'BAYİ SİPARİŞ FORMU':'SİPARİŞ / TEKLİF FORMU',W-M,75,34,{b:1,c:'#fff',a:'right'});y=175;
  T(BAYI()?'Bayi / Firma:':'Klinik / Doktor:',M,y,26,{c:'#666'});T($('clinic').value.trim(),M+210,y,30,{b:1});y+=44;
  T(BAYI()?'Yetkili:':'Hazırlayan:',M,y,26,{c:'#666'});T($('rep').value.trim()||'-',M+210,y,28);
  T('Tarih: '+dd(d),W-M,y,28,{a:'right'});y+=40;
  T('Fiyat listesi: '+DATA.source,M,y,26,{c:'#666'});if(g.some(z=>z.sec.currency==='EUR'))T('EUR kuru: '+nf(t.kur,4)+' ₺',W-M,y,28,{a:'right',b:1});y+=30;
  const C={n:M,p:690,k:790,m:860,i:930,t:W-M};
  let hc='EUR';const sym=()=>hc==='EUR'?'€':'₺';
  const head=()=>{x.fillStyle='#DDE4D2';x.fillRect(M-10,y,W-2*M+20,44);
    T('Ürün',C.n,y+31,24,{b:1});T('Birim fiyat '+sym(),C.p+60,y+31,22,{b:1,a:'right'});T('Kutu',C.k+25,y+31,22,{b:1,a:'right'});
    T('MF',C.m+20,y+31,22,{b:1,a:'right'});T('İnd.%',C.i+40,y+31,22,{b:1,a:'right'});T('Tutar '+sym(),C.t,y+31,22,{b:1,a:'right'});y+=58};
  const sumOf=(grp)=>grp.reduce((a,z)=>a+z.rows.reduce((b,r)=>b+r.tot,0),0);
  for(const cur of['EUR','TL']){
    const grp=g.filter(z=>z.sec.currency===cur);if(!grp.length)continue;
    hc=cur;if(y>H-300)np();
    y+=8;x.fillStyle='#245037';x.fillRect(M-10,y,W-2*M+20,50);
    T(cur==='EUR'?'EURO (€) İLE FİYATLANAN ÜRÜNLER':'TÜRK LİRASI (₺) İLE FİYATLANAN ÜRÜNLER',M,y+35,27,{b:1,c:'#fff'});y+=60;head();
    for(const {sec,rows:r} of grp){
      if(y>H-150){np();head()}
      T(sec.name,M,y+26,23,{b:1,c:'#245037'});y+=40;
      for(const z of r){
        if(y>H-110){np();head()}
        T(clip(z.it.name,600,24),C.n,y+20,24,{b:1});T(z.it.form,C.n,y+46,19,{c:'#777'});
        T(nf(z.p),C.p+60,y+30,22,{a:'right'});{const n=netUnit(z);if(n)T('net '+nf(n),C.p+60,y+54,19,{a:'right',b:1,c:'#245037'})}T(String(z.q.k),C.k+25,y+30,22,{a:'right'});
        T(z.q.m?'+'+z.q.m:'-',C.m+20,y+30,22,{a:'right'});T(z.q.i?nf(z.q.i,z.q.i%1?1:0):'-',C.i+40,y+30,22,{a:'right'});
        T(nf(z.tot),C.t,y+30,24,{a:'right',b:1});
        y+=62;x.fillStyle='#eee';x.fillRect(M,y-8,W-2*M,1)}
    }
    if(y>H-110){np();head()}
    x.fillStyle='#DDE4D2';x.fillRect(M-10,y,W-2*M+20,52);
    T(cur==='EUR'?'EURO ÜRÜNLER TOPLAMI':'TL ÜRÜNLER TOPLAMI',M,y+36,26,{b:1,c:'#245037'});
    T(money(sumOf(grp),cur),C.t,y+36,28,{a:'right',b:1,c:'#245037'});y+=80;
  }
  if(y>H-440)np();
  y+=20;const R=(l,v,o={})=>{T(l,W-M-(o.w?o.w-260:330),y,o.sz||26,{a:'right',b:o.b,c:o.c});T(v,W-M-(o.w?10:0),y,o.sz||26,{a:'right',b:o.b,c:o.c});y+=o.h||40};
  T('ÖZET (TL)',M,y+26,24,{b:1,c:'#245037'});y+=14;
  if(g.some(z=>z.sec.currency==='EUR'))R('Euro ürünler: '+money(t.eur,'EUR')+' × '+nf(t.kur,4),money(t.eurTl,'TL'));
  if(g.some(z=>z.sec.currency==='TL'))R('TL ürünler',money(t.tl,'TL'));
  R('Toplam (KDV hariç)',money(t.kh,'TL'),{b:1});R('KDV %20',money(t.kdv,'TL'));
  y+=14;x.fillStyle='#245037';x.fillRect(W-M-720,y-36,720+20,56);R('GENEL TOPLAM (KDV dahil)',money(t.gt,'TL'),{b:1,c:'#fff',sz:28,h:80,w:590});
  const note=BAYI()?['Bu form bir sipariş talebidir.',
   'EUR bazlı ürünler '+nf(t.kur,4)+' ₺ EUR kuru ile TL\'ye çevrilmiştir.',
   'Fiyatlar KDV hariç bayi alış fiyatlarıdır. MF: aynı üründen ücretsiz verilen kutu adedi.']:['Bu teklif düzenlenme tarihinden itibaren '+VALID_DAYS+' gün ('+dd(until)+' tarihine kadar) geçerlidir.',
   'EUR bazlı ürünler teklif tarihindeki EUR kuru ('+nf(t.kur,4)+' ₺) ile TL\'ye çevrilmiştir; kur değişimleri tutara yansıtılır.',
   'Fiyatlar KDV hariç klinik alış fiyatlarıdır. MF: aynı üründen ücretsiz verilen kutu adedi.'];
  note.forEach((s,i)=>T(s,M,y+20+i*34,22,{c:'#555'}));
  const jpgs=await Promise.all(pages.map(p=>new Promise(r=>p.toBlob(b=>b.arrayBuffer().then(a=>r(new Uint8Array(a))),'image/jpeg',.88))));
  const name=(BAYI()?'Bayi_Siparis_':'Siparis_')+$('clinic').value.trim().replace(/[^\p{L}\p{N}]+/gu,'_').slice(0,40)+'_'+today()+'.pdf';
  const file=new File([buildPdf(jpgs,W,H)],name,{type:'application/pdf'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:name});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();
}
function buildPdf(jpgs,w,h){
  const enc=new TextEncoder(),parts=[],off=[];let len=0;
  const add=(b)=>{if(typeof b==='string')b=enc.encode(b);parts.push(b);len+=b.length};
  const obj=(n,body)=>{off[n]=len;add(n+' 0 obj\n');body.forEach(add);add('\nendobj\n')};
  const n=jpgs.length;add('%PDF-1.4\n');
  obj(1,['<</Type/Catalog/Pages 2 0 R>>']);
  obj(2,['<</Type/Pages/Count '+n+'/Kids ['+jpgs.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']>>']);
  jpgs.forEach((j,i)=>{const p=3+i*3;
    obj(p,['<</Type/Page/Parent 2 0 R/MediaBox [0 0 595 842]/Resources<</XObject<</Im0 '+(p+2)+' 0 R>>>>/Contents '+(p+1)+' 0 R>>']);
    const c='q 595 0 0 842 0 0 cm /Im0 Do Q';obj(p+1,['<</Length '+c.length+'>>\nstream\n',c,'\nendstream']);
    obj(p+2,['<</Type/XObject/Subtype/Image/Width '+w+'/Height '+h+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+j.length+'>>\nstream\n',j,'\nendstream'])});
  const xr=len,tot=3+n*3;add('xref\n0 '+tot+'\n0000000000 65535 f \n');
  for(let i=1;i<tot;i++)add(String(off[i]).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<</Size '+tot+'/Root 1 0 R>>\nstartxref\n'+xr+'\n%%EOF');
  return new Blob(parts,{type:'application/pdf'});
}
/* açılış: şifresiz yayında doğrudan başla, şifreli yayında kayıtlı kodu dene */
if(window.PLAIN){DATA=pick(PLAIN);localStorage.removeItem(KP);start()}
else if(location.hash.length>1){ // özel link: adres#kod -> kod yazmadan açılır; kod adres çubuğundan silinir, telefonda hatırlanır
  const kod=decodeURIComponent(location.hash.slice(1));history.replaceState(null,'',location.pathname+location.search);tryUnlock(kod,true)}
else if(localStorage.getItem(KP))tryUnlock(localStorage.getItem(KP),true);

// Vakıfbank günlük finans sayfasından EUR satış kurunu okur, kur.json'u günceller.
// Sayfa verisi tarayıcı JS ile yüklenir; headless Chrome ile açılıp görünen tablo okunur (DevTools protokolü).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const PORT = 9444, URL_ = 'https://www.vakifbank.com.tr/tr/gunluk-finans';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/kur-prof', 'about:blank'], { stdio: 'ignore' });
let sonuc = null;
try {
  let tabs;
  for (let i = 0; i < 20 && !tabs; i++) { await wait(1000); try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${URL_}`, { method: 'PUT' })).json(); } catch {} }
  if (!tabs) throw new Error('Chrome açılmadı');
  const ws = new WebSocket(tabs.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = {}; ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && pend[j.id]) pend[j.id](j); };
  const ev = (e) => new Promise((r) => { pend[++id] = r; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, returnByValue: true } })); }).then((x) => x.result?.result?.value);
  for (let i = 0; i < 30 && !sonuc; i++) {   // tablo yüklenene kadar bekle (en çok ~60 sn)
    await wait(2000);
    const t = (await ev('document.body.innerText')) || '';
    const m = t.match(/EUR - Euro\s+([\d.]+,\d+)\s+([\d.]+,\d+)/);
    if (m) sonuc = { alis: m[1], satis: m[2], tarih: (await ev("document.querySelector('input[type=text][value*=\"/\"], .datepicker, input.date')?.value || ''")) };
  }
} finally { chrome.kill(); }
if (!sonuc) { console.error('EUR satırı okunamadı; kur.json değişmedi.'); process.exit(1); }
const eur = parseFloat(sonuc.satis.replace(/\./g, '').replace(',', '.'));
if (!(eur > 20 && eur < 200)) { console.error('Makul olmayan kur:', sonuc.satis); process.exit(1); }
const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const eski = JSON.parse(readFileSync('kur.json', 'utf8'));
console.log(`Vakıfbank EUR: alış ${sonuc.alis} satış ${sonuc.satis} -> ${eur} (önceki ${eski.eur})`);
writeFileSync('kur.json', JSON.stringify({ eur, date: bugun, kaynak: 'Vakıfbank EUR satış' }));

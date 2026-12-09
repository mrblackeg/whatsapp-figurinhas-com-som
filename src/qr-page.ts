/**
 * Local page (127.0.0.1 only) that links the bot to WhatsApp: QR code or the 8-digit pairing code.
 * It is the only surface the user needs: pick a method, enter the number, get the code with its expiry,
 * and the page follows the connection by itself.
 */
import { createServer, type Server } from 'node:http';
import { spawn } from 'node:child_process';
import QRCode from 'qrcode';
import { log } from './terminal.js';
import { authorized, bindHost, remoteMode } from './remote.js';

export type LinkMode = 'qr' | 'phone';
export type Pairing = { code: string; number: string; expiresAt: number };

type State = {
  qr?: string;
  connected: boolean;
  mode: LinkMode;
  pairing?: Pairing;
  erro?: string;
  /** What the bot found on disk at AUTH_DIR when it started: the difference between "linked already" and "link again". */
  session?: { found: boolean; registered: boolean; dir: string };
};

const state: State = { connected: false, mode: 'qr' };
let server: Server | undefined;

export type LinkHandlers = {
  /** Asks WhatsApp for a pairing code for this number (digits only, E.164). */
  pair: (number: string) => Promise<Pairing>;
  /** Drops the pairing attempt and goes back to the QR code. */
  useQr: () => Promise<void>;
  /** Closes the current session (logs out, wipes the stored credentials) and starts a fresh one. */
  restart: () => Promise<void>;
  /** Turns the uploaded image/video into a sticker with the bot's own pipeline and sends it to this number. */
  sendFile: (input: { number: string; data: Buffer; type?: string; name?: string }) =>
    Promise<{ ok: boolean; to?: string; sound?: boolean; erro?: string }>;
};

let handlers: LinkHandlers | undefined;

/** "20 109 686 6415", "+201096866415", "0020-1096..." -> "201096866415"; anything else -> undefined. */
export function normalizePairingNumber(raw: string): string | undefined {
  const cleaned = (raw ?? '').trim().replace(/[\s().\-+]/g, '');
  if (!/^\d{8,15}$/.test(cleaned)) return undefined;
  if (cleaned.startsWith('0')) return undefined;
  return cleaned;
}

export const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><!--API--><title>ربط البوت</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;overflow-x:hidden;max-width:100%}
  body{background:#eceff3;color:#101828;font:16px/1.6 system-ui,"Noto Sans Arabic",sans-serif;-webkit-font-smoothing:antialiased}
  .wrap{max-width:1080px;margin:0 auto;padding:40px 32px 56px;min-height:100vh;display:flex;flex-direction:column;justify-content:center}
  .top{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px}
  .brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px}
  .dot{width:9px;height:9px;border-radius:50%;background:#1257d6;box-shadow:0 0 0 4px #eaf0fe}
  .pill{display:inline-flex;align-items:center;gap:8px;font-size:13px;padding:7px 14px;border-radius:999px;
        border:1px solid #dfe3ea;background:#fff;color:#667085}
  .pill.on{color:#1257d6;border-color:#1257d6;background:#eaf0fe}
  .pill.off{color:#c01048}
  h1{font-size:30px;line-height:1.3;margin:0 0 10px;font-weight:600;letter-spacing:-.2px}
  .lead{color:#667085;margin:0 0 26px;max-width:52ch}
  .grid{display:grid;gap:24px;grid-template-columns:1fr;max-width:760px;margin:0 auto}
  .card{background:#fff;border:1px solid #dfe3ea;border-radius:22px;padding:24px}
  .steps{margin:0;padding:0;list-style:none;counter-reset:s}
  .steps li{counter-increment:s;position:relative;padding-right:40px;margin-bottom:14px;color:#667085;font-size:15px}
  .steps li:before{content:counter(s);position:absolute;right:0;top:1px;width:26px;height:26px;border-radius:50%;
    background:#eaf0fe;color:#1257d6;font-size:13px;font-weight:700;display:grid;place-items:center}
  .steps b{color:#101828;font-weight:600}
  .tabs{display:inline-flex;gap:4px;padding:4px;background:#eceff3;border:1px solid #dfe3ea;border-radius:999px;margin-bottom:20px}
  .tab{border:0;background:none;border-radius:999px;padding:8px 16px;color:#667085;font-size:15px;cursor:pointer;
       font-family:inherit;flex:0 0 auto;white-space:nowrap}
  .tab[aria-selected="true"]{background:#fff;color:#1257d6;font-weight:700;box-shadow:0 1px 2px rgba(16,24,40,.10)}
  label.f{display:block;font-size:14px;color:#667085;margin-bottom:8px}
  .field{display:flex;gap:10px}
  input.num{flex:1;min-width:0;font:inherit;font-size:17px;letter-spacing:.5px;padding:14px 16px;border-radius:12px;
    border:1px solid #dfe3ea;background:transparent;color:#101828;direction:ltr;text-align:left}
  input.num:focus{outline:2px solid #1257d6;outline-offset:1px;border-color:transparent}
  .hint{font-size:13px;color:#667085;margin:10px 0 0}
  .err{font-size:14px;color:#c01048;margin:10px 0 0;display:flex;gap:8px;align-items:flex-start}
  .err[hidden]{display:none}
  .btn{font:inherit;font-weight:700;font-size:16px;border:0;border-radius:12px;padding:14px 22px;cursor:pointer;
    background:#1257d6;color:#fff;white-space:nowrap;font-family:inherit}
  .btn:disabled{opacity:.55;cursor:default}
  .btn.ghost{background:transparent;color:#101828;border:1px solid #dfe3ea;font-weight:600}
  .qrbox{background:#fff;border:1px solid #dfe3ea;border-radius:14px;padding:14px;display:grid;place-items:center;margin-bottom:18px}
  .qrbox svg{display:block;width:220px;height:220px}
  .code{margin:4px 0 18px}
  .digits{display:flex;gap:8px;justify-content:center;flex-wrap:nowrap;direction:ltr}
  .digits span{width:44px;height:58px;flex:0 0 auto;border:1px solid #dfe3ea;border-radius:10px;display:grid;place-items:center;
    font-size:28px;background:#eceff3;font-variant-numeric:tabular-nums}
  .meta{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;color:#667085;
    border-top:1px solid #dfe3ea;padding-top:14px;margin-top:4px}
  .actions{display:flex;gap:10px;flex-wrap:nowrap;margin-top:16px}
  .actions .btn{flex:1;padding:13px 14px;font-size:15px}
  .field .btn{flex:0 0 auto}
  input.arquivo{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
  .pick{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center}
  .busy{font-size:14px;color:#1257d6;margin:10px 0 0;display:flex;gap:8px;align-items:center}
  .busy[hidden]{display:none}
  .busy .dot{width:10px;height:10px;border-radius:50%;background:#1257d6;animation:pulse 1s infinite ease-in-out}
  @keyframes pulse{0%,100%{opacity:.25}50%{opacity:1}}
  .ok{display:flex;gap:14px;align-items:flex-start}
  .ok .badge{width:40px;height:40px;border-radius:50%;background:#eaf0fe;color:#1257d6;display:grid;place-items:center;font-size:20px}
  .foot{margin-top:26px;font-size:13px;color:#667085}
  .tabs-row{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:20px;flex-wrap:wrap}
  .tabs-row .tabs{margin-bottom:0}
  .btn.linkish{background:none;border:0;padding:0;color:#667085;font-size:13px;font-weight:600;
    text-decoration:underline;text-underline-offset:3px;cursor:pointer;font-family:inherit}
  .btn.linkish:hover{color:#c01048}
  .overlay{position:fixed;inset:0;background:rgba(16,24,40,.45);display:grid;place-items:center;padding:20px;z-index:50}
  .overlay[hidden]{display:none}
  .sheet{background:#fff;border-radius:18px;padding:24px;max-width:430px;width:100%;box-shadow:0 20px 50px rgba(16,24,40,.28)}
  .sheet h2{margin:0 0 8px;font-size:19px}
  .sheet p{margin:0 0 20px;color:#667085;font-size:15px}
  .sheet .actions{display:flex;gap:10px}
  .sheet .actions .btn{flex:1}
  .btn.danger{background:#c01048}
  .btn.danger.ghost{background:transparent;color:#c01048;border:1px solid #f0c2d1}
  [hidden]{display:none !important}
  @media (max-width:820px){
    .wrap{padding:24px 18px 40px;justify-content:flex-start}
    h1{font-size:26px}
    .digits{gap:5px}
    .digits span{width:30px;height:42px;font-size:18px;border-radius:8px}
    .tabs{width:100%;justify-content:center}
    .tabs-row{flex-direction:column-reverse;align-items:stretch;gap:12px}
    .tabs-row .btn.linkish{align-self:flex-start}
    .field{flex-direction:column}
    .btn{width:100%}
    .actions{flex-direction:column}
    .intro{display:none}
    .top{margin-bottom:20px}
  }
@media (max-width:430px){.top{gap:8px}.pill{font-size:12px;padding:6px 10px;white-space:nowrap}}
</style></head><body><div class="wrap">
<div class="top"><div class="brand"><span class="dot"></span>بوت الملصقات الصوتية</div>
  <span class="pill" id="pill">● …</span>
  <span class="pill off" id="sess" title="">● لا جلسة محفوظة</span></div>
<div class="grid">
  <div>
    <h1>ربط واتساب بالبوت</h1>
    <p class="lead">طريقتان للربط: امسح رمز QR، أو اكتب رقم الهاتف واستخدم رمزًا من 8 أرقام.</p>
    <ol class="steps intro" style="margin-bottom:0"><li>اختر الطريقة.</li><li>أكمل الخطوات في واتساب.</li><li>تبقى الجلسة محفوظة بعد الربط.</li></ol>
  </div>
  <div class="card" id="card">
    <div class="tabs-row">
      <div class="tabs" role="tablist">
        <button class="tab" id="tab-qr" role="tab" aria-selected="false">رمز QR</button>
        <button class="tab" id="tab-phone" role="tab" aria-selected="false">رقم الهاتف</button>
      </div>
      <button class="btn linkish" id="reset">إغلاق الجلسة وبدء واحدة جديدة</button>
    </div>

    <div id="view-qr" hidden>
      <div class="qrbox" id="qrbox"><span style="color:#667085;font-size:14px">في انتظار رمز QR…</span></div>
      <ol class="steps"><li><b>افتح واتساب</b> على هاتف البوت.</li>
        <li>اذهب إلى <b>الإعدادات › الأجهزة المرتبطة › ربط جهاز</b>.</li>
        <li>وجّه الكاميرا إلى الرمز.</li></ol>
      <p class="hint">يتغيّر الرمز كل 20 ثانية تقريبًا، وهذه الصفحة تتحدّث تلقائيًا.</p>
    </div>

    <div id="view-phone" hidden>
      <div id="form-phone">
        <label class="f" for="num">رقم واتساب البوت</label>
        <div class="field"><input class="num" id="num" inputmode="numeric" placeholder="201096866415">
          <button class="btn" id="send">أرسل الرمز</button></div>
        <p class="hint">بصيغة دولية: رمز البلد ثم الرقم، بدون + وبدون صفر في البداية.</p>
        <p class="err" id="erro" hidden><span>⚠</span><span id="erro-text"></span></p>
      </div>
      <div id="view-code" hidden>
        <p class="hint" style="margin:0 0 10px">أدخل هذا الرمز في واتساب: <b style="color:#101828">الأجهزة المرتبطة › الربط برقم الهاتف</b></p>
        <div class="code"><div class="digits" id="digits"></div></div>
        <div class="meta"><span id="countdown">ينتهي بعد —</span><span id="shown-number"></span></div>
        <div class="actions"><button class="btn" id="copy">نسخ الرمز</button>
          <button class="btn ghost" id="resend">إرسال رمز جديد</button>
          <button class="btn ghost" id="use-qr">استخدام رمز QR</button></div>
      </div>
    </div>

    <div id="view-connected" hidden>
      <div class="ok"><div class="badge">✓</div><div>
        <h2 style="margin:0 0 6px;font-size:20px">تم الربط</h2>
        <p style="margin:0;color:#667085">البوت يعمل الآن. يمكنك إغلاق هذه الصفحة.</p></div></div>
      <div class="meta"><span>الحالة</span><span id="conn-number">متصل بواتساب</span></div>
      <div style="height:1px;background:#eef0f4;margin:18px 0"></div>
      <label class="f" for="para">أرسل صورة أو فيديو إلى رقم</label>
      <div class="field">
        <input class="arquivo" id="arquivo" type="file" accept="image/*,video/*">
        <button class="btn ghost pick" id="pick" type="button">اختر ملفًا</button>
        <input class="num" id="para" inputmode="numeric" placeholder="201096866415">
        <button class="btn" id="enviar">حوّل وأرسل</button></div>
      <p class="hint" id="nome-arquivo" hidden></p>
      <p class="hint">يحوّل البوت الملف إلى ملصق ويرسله من الجلسة المرتبطة. الفيديو يصل بالصوت إن كان فيه صوت.</p>
      <p class="busy" id="send-busy" hidden><span class="dot"></span><span>جارٍ التحويل والإرسال… الفيديو الطويل يأخذ بعض الوقت.</span></p>
      <p class="err" id="erro-envio" hidden><span>⚠</span><span id="erro-envio-text"></span></p>
      <p class="hint" id="ok-envio" hidden></p>
    </div>
  </div>
</div>
<p class="foot">الصفحة تعمل على هذا الجهاز فقط، ولا تُفتح من الشبكة.</p>
<div class="overlay" id="confirm" hidden>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
    <h2 id="confirm-title">إغلاق الجلسة الحالية؟</h2>
    <p>سيُلغى ربط واتساب الحالي وتُحذف الجلسة المحفوظة، وستحتاج إلى ربط البوت من جديد برمز QR أو برقم الهاتف. لا يمكن التراجع.</p>
    <div class="actions">
      <button class="btn danger" id="confirm-yes">إغلاق وبدء جديدة</button>
      <button class="btn ghost" id="confirm-no">إلغاء</button>
    </div>
  </div>
</div>
</div>
<script>
var API = window.__API || ''; // set by the Vercel build (scripts/build-web.mjs); empty on the bot's own page
var state = { mode: 'qr', pairing: null, connected: false };
var wantPhone = false; // ?metodo=telefone: a página abre direto no formulário do número
var timer = null;
function el(id){ return document.getElementById(id); }
function show(which){
  ['view-qr','view-phone','view-connected'].forEach(function(id){ el(id).hidden = id !== which; });
  el('view-code').hidden = !(which === 'view-phone' && state.pairing);
  el('form-phone').hidden = !!(which === 'view-phone' && state.pairing);
  el('tab-qr').setAttribute('aria-selected', which === 'view-qr' ? 'true' : 'false');
  el('tab-phone').setAttribute('aria-selected', which === 'view-phone' ? 'true' : 'false');
}
function paint(status){
  var pill = el('pill');
  pill.className = 'pill ' + (status.connected ? 'on' : 'off');
  pill.textContent = (status.connected ? '● متصل' : '● غير متصل');
  el('conn-number').textContent = status.connected ? 'متصل بواتساب' : 'غير متصل';
}
function setError(message){
  var box = el('erro');
  if (!message) { box.hidden = true; return; }
  el('erro-text').textContent = message;
  box.hidden = false;
}
function drawCode(pairing){
  var digits = el('digits');
  digits.textContent = '';
  String(pairing.code).replace(/[^0-9]/g, '').split('').forEach(function(c){
    var s = document.createElement('span'); s.textContent = c; digits.appendChild(s);
  });
  el('shown-number').textContent = '+' + pairing.number;
}
function tick(){
  if (!state.pairing) return;
  var left = Math.max(0, Math.round((state.pairing.expiresAt - Date.now()) / 1000));
  var m = Math.floor(left / 60), s = left % 60;
  el('countdown').textContent = left > 0
    ? 'ينتهي بعد ' + m + ':' + (s < 10 ? '0' + s : s)
    : 'انتهت المدة، أرسل رمزًا جديدًا';
  el('copy').disabled = left === 0;
}
function apply(status){
  applySession(status.session);
  var wasPairing = state.pairing;
  state = status;
  paint(status);
  if (status.erro && !status.pairing && !status.connected) setError(status.erro);
  if (status.connected) { show('view-connected'); return; }
  if (status.pairing) {
    if (!wasPairing || wasPairing.code !== status.pairing.code) drawCode(status.pairing);
    show('view-phone');
    tick();
    return;
  }
  if (status.mode === 'phone' || wantPhone) { show('view-phone'); return; }
  show('view-qr');
  if (status.svg) {
    var box = el('qrbox');
    if (box.dataset.qr !== status.qr) { box.innerHTML = status.svg; box.dataset.qr = status.qr; }
  }
}
function applySession(s){
  var box = el('sess');
  if (!s) { box.textContent = '● لا جلسة محفوظة'; box.className = 'pill off'; return; }
  if (s.found && s.registered) { box.textContent = '● جلسة محفوظة'; box.className = 'pill'; box.title = s.dir; return; }
  if (s.found) { box.textContent = '● جلسة غير مكتملة'; box.className = 'pill off'; box.title = s.dir; return; }
  box.textContent = '● لا جلسة محفوظة'; box.className = 'pill off'; box.title = s.dir;
}
function poll(){
  fetch(API + '/estado', { cache: 'no-store' })
    .then(function(r){ return r.json(); })
    .then(apply)
    .catch(function(){ var pill = el('pill'); pill.className = 'pill off'; pill.textContent = '● البوت مغلق'; })
    .then(function(){ setTimeout(poll, 1500); });
}
function post(url, body){
  return fetch(API + url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}) }).then(function(r){
    return r.json().catch(function(){ return {}; }).then(function(data){ return { ok: r.ok, data: data }; });
  });
}
el('tab-qr').onclick = function(){ wantPhone = false; state.pairing = null; show('view-qr'); };
el('tab-phone').onclick = function(){ wantPhone = true; show('view-phone'); };
el('send').onclick = function(){
  var number = el('num').value.trim();
  setError('');
  el('send').disabled = true;
  post('/parear', { number: number }).then(function(res){
    el('send').disabled = false;
    if (!res.ok) { setError(res.data.erro || 'تعذّر إرسال الرمز. حاول مرة أخرى.'); return; }
    state.pairing = res.data; state.mode = 'phone';
    drawCode(res.data); show('view-phone'); tick();
  }).catch(function(){ el('send').disabled = false; setError('تعذّر الوصول إلى البوت.'); });
};
el('resend').onclick = function(){
  el('resend').disabled = true;
  post('/parear/reenviar', {}).then(function(res){
    el('resend').disabled = false;
    if (!res.ok) { setError(res.data.erro || 'تعذّر إرسال رمز جديد.'); return; }
    state.pairing = res.data; drawCode(res.data); tick();
  });
};
el('use-qr').onclick = function(){
  el('use-qr').disabled = true;
  post('/modo', { mode: 'qr' }).then(function(){
    el('use-qr').disabled = false;
    wantPhone = false; state.pairing = null; state.mode = 'qr'; show('view-qr');
  });
};
var arquivo = null;
function nomeArquivo(){
  var label = el('nome-arquivo');
  if (!arquivo) { label.hidden = true; el('pick').textContent = 'اختر ملفًا'; return; }
  el('pick').textContent = 'تغيير الملف';
  label.textContent = arquivo.name + ' · ' + (arquivo.size / 1048576).toFixed(1) + ' م.ب';
  label.hidden = false;
}
el('pick').onclick = function(){ el('arquivo').click(); };
el('arquivo').onchange = function(){
  arquivo = (el('arquivo').files && el('arquivo').files[0]) || null;
  el('erro-envio').hidden = true; el('ok-envio').hidden = true;
  nomeArquivo();
};
function enviando(on){
  el('enviar').disabled = on; el('pick').disabled = on; el('para').disabled = on;
  el('send-busy').hidden = !on;
}
el('enviar').onclick = function(){
  var number = el('para').value.trim();
  var err = el('erro-envio'), ok = el('ok-envio');
  err.hidden = true; ok.hidden = true;
  if (!arquivo) { el('erro-envio-text').textContent = 'اختر صورة أو فيديو أولًا.'; err.hidden = false; return; }
  enviando(true);
  fetch(API + '/enviar?number=' + encodeURIComponent(number), {
    method: 'POST',
    headers: { 'content-type': arquivo.type || 'application/octet-stream', 'x-nome': arquivo.name },
    body: arquivo,
  }).then(function(res){ return res.json().then(function(data){ return { ok: res.ok, data: data }; }); })
    .then(function(res){
      enviando(false);
      if (!res.ok || !res.data.ok) {
        el('erro-envio-text').textContent = res.status === 413
          ? 'الملف أكبر من 4 ميجابايت. اختر ملفًا أصغر.'
          : (res.data.erro || 'تعذّر الإرسال. حاول مرة أخرى.');
        err.hidden = false; return;
      }
      ok.textContent = 'أُرسل إلى ' + (res.data.to || number) + (res.data.sound ? ' بالصوت ✓' : ' ✓'); ok.hidden = false;
    }).catch(function(){
      enviando(false);
      el('erro-envio-text').textContent = 'تعذّر الوصول إلى البوت.'; err.hidden = false;
    });
};
el('reset').onclick = function(){ el('confirm').hidden = false; el('confirm-yes').disabled = false; };
el('confirm-no').onclick = function(){ el('confirm').hidden = true; };
el('confirm-yes').onclick = function(){
  el('confirm-yes').disabled = true;
  post('/reiniciar', {}).then(function(res){
    el('confirm').hidden = true;
    if (!res.ok) { setError(res.data.erro || 'تعذّر إغلاق الجلسة. حاول مرة أخرى.'); return; }
    state = { mode: 'qr', pairing: null, connected: false };
    wantPhone = false;
    setError('');
    paint({ connected: false });
    show('view-qr');
  }).catch(function(){ el('confirm').hidden = true; setError('تعذّر الوصول إلى البوت.'); });
};
el('copy').onclick = function(){
  if (!state.pairing) return;
  var text = String(state.pairing.code);
  if (navigator.clipboard) navigator.clipboard.writeText(text);
  el('copy').textContent = 'تم النسخ';
  setTimeout(function(){ el('copy').textContent = 'نسخ الرمز'; }, 1500);
};
var params = new URLSearchParams(location.search);
if (params.get('numero')) el('num').value = params.get('numero');
if (params.get('metodo') === 'telefone') { wantPhone = true; show('view-phone'); }
poll();
</script></body></html>`;

function openInBrowser(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch { /* no browser: the terminal QR still works */ }
}

async function estado(): Promise<Record<string, unknown>> {
  const svg = state.qr ? await QRCode.toString(state.qr, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' }) : undefined;
  return {
    connected: state.connected,
    mode: state.mode,
    qr: state.qr,
    svg,
    pairing: state.pairing ?? null,
    erro: state.erro ?? null,
    session: state.session ?? null,
  };
}

/** Upload cap for the sticker file. The page runs on the same machine, so this is the only limit that applies. */
export const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

function readRaw(req: import('node:http').IncomingMessage, limit = MAX_UPLOAD_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) { reject(Object.assign(new Error('too-large'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readJson(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise(resolve => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) as Record<string, unknown> : {}); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

export function startQrPage(port: number, options: { open?: boolean; handlers?: LinkHandlers } = {}): void {
  if (options.handlers) handlers = options.handlers;
  if (options.open && !server) setTimeout(() => openInBrowser(`http://localhost:${port}`), 800);
  if (server) return;
  server = createServer(async (req, res) => {
    const send = (code: number, type: string, body: string) => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    // Remote mode (PAGE_HOST=0.0.0.0 + BOT_API_TOKEN): the API needs the bearer token, the page itself stays open.
    if (remoteMode() && path !== '/' && path !== '/index.html' && !authorized(req.headers)) {
      send(401, 'application/json', JSON.stringify({ erro: 'unauthorized' }));
      return;
    }
    try {
      if (req.method === 'GET' && path === '/estado') {
        send(200, 'application/json', JSON.stringify(await estado()));
        return;
      }
      if (req.method === 'POST' && (path === '/parear' || path === '/parear/reenviar')) {
        const body = await readJson(req);
        if (state.connected) { send(409, 'application/json', JSON.stringify({ erro: 'البوت متصل بواتساب بالفعل.' })); return; }
        if (!handlers) { send(503, 'application/json', JSON.stringify({ erro: 'البوت لم يجهّز الربط بعد.' })); return; }
        const asked = path === '/parear/reenviar'
          ? (state.pairing?.number ?? normalizePairingNumber(String(body.number ?? '')))
          : normalizePairingNumber(String(body.number ?? ''));
        if (!asked) {
          state.mode = 'phone';
          state.erro = 'الرقم غير صحيح. اكتبه بصيغة دولية بدون + وبدون صفر في البداية، مثل 201096866415.';
          send(400, 'application/json', JSON.stringify({ erro: state.erro }));
          return;
        }
        state.erro = undefined;
        try {
          const pairing = await handlers.pair(asked);
          setPairing(pairing);
          send(200, 'application/json', JSON.stringify(pairing));
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          log.warn('pairing request failed', text);
          state.mode = 'phone';
          state.erro = 'لم يقبل واتساب هذا الرقم. تأكد أنه رقم واتساب فعّال ثم حاول مرة أخرى.';
          send(502, 'application/json', JSON.stringify({ erro: state.erro }));
        }
        return;
      }
      if (req.method === 'POST' && path === '/enviar') {
        if (!handlers) { send(503, 'application/json', JSON.stringify({ erro: 'البوت لم يجهّز الربط بعد.' })); return; }
        const number = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('number') ?? '';
        let data: Buffer;
        try {
          data = await readRaw(req);
        } catch {
          send(413, 'application/json', JSON.stringify({ ok: false, erro: 'الملف أكبر من 16 ميجابايت. اختر ملفًا أصغر.' }));
          return;
        }
        const result = await handlers.sendFile({
          number,
          data,
          type: String(req.headers['content-type'] ?? ''),
          name: String(req.headers['x-nome'] ?? ''),
        });
        send(result.ok ? 200 : 400, 'application/json', JSON.stringify(result));
        return;
      }
      if (req.method === 'POST' && path === '/reiniciar') {
        if (!handlers) { send(503, 'application/json', JSON.stringify({ erro: 'البوت لم يجهّز الربط بعد.' })); return; }
        await handlers.restart();
        send(200, 'application/json', JSON.stringify({ ok: true }));
        return;
      }
      if (req.method === 'POST' && path === '/modo') {
        const body = await readJson(req);
        if (body.mode === 'qr') {
          state.pairing = undefined;
          state.mode = 'qr';
          state.erro = undefined;
          await handlers?.useQr();
          send(200, 'application/json', JSON.stringify({ ok: true, mode: 'qr' }));
          return;
        }
        send(400, 'application/json', JSON.stringify({ erro: 'mode must be "qr"' }));
        return;
      }
      if (req.method === 'GET' && (path === '/' || path === '/index.html')) { send(200, 'text/html; charset=utf-8', PAGE); return; }
      send(404, 'application/json', JSON.stringify({ erro: 'not found' }));
    } catch (error) {
      log.warn('مشكلة في صفحة الربط', error instanceof Error ? error.message : String(error));
      send(500, 'application/json', JSON.stringify({ erro: 'internal error' }));
    }
  });
  server.listen(port, bindHost());
  server.on('error', error => log.warn(`صفحة رمز QR (المنفذ ${port}) لم تُفتح`, `${error.message} · استخدم رمز QR في النافذة أو غيّر QR_PORT في .env`));
}

/** A fresh QR arrived: back to QR mode, no pairing code on screen. */
export function setQr(qr: string): void {
  state.qr = qr;
  state.connected = false;
  state.mode = 'qr';
  state.pairing = undefined;
}

/** The pairing code was issued for this number; the page shows it with its expiry. */
export function setPairing(pairing: Pairing): void {
  state.pairing = pairing;
  state.mode = 'phone';
  state.connected = false;
  state.erro = undefined;
}

export function clearPairing(): void { state.pairing = undefined; }

/** After a session reset the page starts from zero: nothing linked, nothing paired, no stale error. */
export function resetLinkState(): void {
  state.connected = false;
  state.pairing = undefined;
  state.erro = undefined;
  state.mode = 'qr';
}

export function setLinkMode(mode: LinkMode): void { state.mode = mode; }

/** Records whether a saved session was found at startup, so the page can say so instead of silently asking for a QR. */
export function setSessionInfo(session: { found: boolean; registered: boolean; dir: string }): void {
  state.session = session;
}

/** Marks the bot as connected and closes the page shortly after (it shows "connected" first). */
export function markConnected(): void {
  state.connected = true;
  state.qr = undefined;
  state.pairing = undefined;
}

/** Test helper: stops the local page server. */
export function stopQrPage(): void {
  const current = server;
  server = undefined;
  if (current) current.close();
}

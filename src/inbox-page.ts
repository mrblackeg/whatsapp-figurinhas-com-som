/**
 * "Send files" page of the local inbox (http://localhost:3998): drag photos, GIFs, videos or stickers
 * from this computer and the bot sends the stickers (with sound when there is one) to the WhatsApp of whoever runs it.
 * Only opens on this computer. The page talks to its own server (same origin), no password.
 */
export const INBOX_PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><!--API--><title>إرسال ملصقات</title>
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
  .banner{background:#fdf2f6;border:1px solid #f4c7d7;color:#c01048;border-radius:14px;padding:14px 16px;
          font-size:14px;margin-bottom:18px}
  .zone{border:2px dashed #dfe3ea;border-radius:18px;background:#fff;padding:38px 22px;text-align:center;cursor:pointer;
        transition:border-color .15s,transform .15s}
  .zone.sobre{border-color:#1257d6;transform:scale(1.01)}
  .zone b{display:block;font-size:18px;margin-bottom:6px}
  .zone .pick{color:#667085;font-size:15px}
  .zone .sub{font-size:13px;color:#667085;margin-top:12px;line-height:1.7}
  .chk{display:flex;gap:9px;align-items:center;color:#667085;font-size:14px;margin:16px 0 0}
  .list{list-style:none;margin:18px 0 0;padding:0}
  .list li{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;
    border:1px solid #dfe3ea;border-radius:12px;padding:12px 14px;margin-bottom:10px;font-size:15px}
  .list .st{font-size:14px;white-space:nowrap;color:#667085}
  .list .st.good{color:#1257d6}
  .list .st.warn{color:#c01048}
  .list .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;text-align:left;font-size:14px;color:#667085}
  .foot{margin-top:26px;font-size:13px;color:#667085}
  @media (max-width:820px){
    .wrap{padding:24px 18px 40px;justify-content:flex-start}
    h1{font-size:26px}
    .top{margin-bottom:20px}
  }
</style></head><body><div class="wrap">
<div class="top"><div class="brand"><span class="dot"></span>بوت الملصقات الصوتية</div>
  <span class="pill" id="estado">● …</span></div>
<div class="grid"><div>
  <h1>إرسال ملصقات</h1>
  <p class="lead">اسحب الملفات من الحاسوب، ويحوّلها البوت إلى ملصقات ويرسلها إلى واتساب.</p>
  <div class="card">
    <div class="banner" id="aviso" hidden>البوت لم يتصل بواتساب بعد. الملفات التي تُسقطها الآن تُرفض حتى يكتمل الربط.</div>
    <div class="zone" id="zona" tabindex="0">
      <b>أفلت الملفات هنا</b><span class="pick">أو اضغط للاختيار</span>
      <div class="sub">صورة أو GIF أو فيديو (حتى 30 ثانية بالصوت) أو ملصق .webp.<br>
        ولملصق بصوت: أفلت ملف .webp مع ملف الصوت بالاسم نفسه (.ogg، .mp3).</div>
    </div>
    <input type="file" id="arquivos" multiple hidden accept="image/*,video/*,audio/*,.webp">
    <label class="chk"><input type="checkbox" id="inteiro" checked> الصورة كاملة (مع الأطراف) بدل قطع الوسط</label>
    <ul class="list" id="lista"></ul>
  </div>
</div></div>
<p class="foot">الصفحة تعمل على هذا الجهاز فقط، وتحتاج البوت مفتوحًا.</p>
</div>
<script>
var API = window.__API || ''; // set by the Vercel build (scripts/build-web.mjs); empty on the bot's own page
var SOM = /\\.(ogg|opus|mp3|m4a|aac|wav)$/i;
var base = function(n){ return n.replace(/\\.[^.]+$/, '').toLowerCase(); };
var lista = document.getElementById('lista'), zona = document.getElementById('zona'), input = document.getElementById('arquivos');
var fila = Promise.resolve();

function estado(){
  var pill = document.getElementById('estado'), aviso = document.getElementById('aviso');
  fetch(API + '/estado', { cache: 'no-store' }).then(function(r){ return r.json(); }).then(function(s){
    pill.className = 'pill ' + (s.online ? 'on' : 'off');
    pill.textContent = s.online ? '● متصل' : '● البوت غير متصل';
    aviso.hidden = !!s.online;
  }).catch(function(){
    pill.className = 'pill off';
    pill.textContent = '● البوت مغلق';
    aviso.hidden = false;
  });
}

function linha(nome){
  var li = document.createElement('li');
  var nomeEl = document.createElement('span');
  nomeEl.className = 'nm';
  nomeEl.textContent = nome;
  var stEl = document.createElement('span');
  stEl.className = 'st';
  stEl.textContent = 'في الانتظار…';
  li.appendChild(stEl); li.appendChild(nomeEl);
  lista.insertBefore(li, lista.firstChild);
  return function(text, kind){
    stEl.textContent = text;
    stEl.className = 'st' + (kind ? ' ' + kind : '');
  };
}

function base64(file){
  return new Promise(function(ok, falha){
    var r = new FileReader();
    r.onload = function(){ ok(String(r.result).split(',')[1]); };
    r.onerror = falha;
    r.readAsDataURL(file);
  });
}

function enviar(trabalho){
  var mostrar = linha(trabalho.nome);
  mostrar('جارٍ التنفيذ…');
  return trabalho.fazer().then(function(r){
    return r.json().catch(function(){ return {}; }).then(function(corpo){
      if (!r.ok || !corpo.ok) throw new Error(corpo.erro || 'البوت لم يجب.');
      mostrar('✅ ' + (corpo.comSom ? 'أُرسل بالصوت' : 'أُرسل'), 'good');
    });
  }).catch(function(e){ mostrar('⚠️ ' + e.message, 'warn'); });
}

function receber(arquivos){
  var todos = Array.prototype.slice.call(arquivos);
  var sons = new Map();
  todos.forEach(function(f){ if (SOM.test(f.name)) sons.set(base(f.name), f); });
  var usados = new Set();
  todos.forEach(function(f){
    if (SOM.test(f.name)) return;
    var som = /\\.webp$/i.test(f.name) ? sons.get(base(f.name)) : undefined;
    if (som) {
      usados.add(som);
      fila = fila.then(function(){
        return enviar({ nome: f.name + ' + ' + som.name, fazer: function(){
          return base64(f).then(function(webp){
            return base64(som).then(function(audio){
              return fetch(API + '/figurinha', { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ webp: webp, audio: audio }) });
            });
          });
        } });
      });
    } else {
      var inteiro = document.getElementById('inteiro').checked;
      fila = fila.then(function(){
        return enviar({ nome: f.name, fazer: function(){
          return fetch(API + '/arquivo?ajuste=' + (inteiro ? 'inteiro' : 'cortar'), { method: 'POST',
            headers: { 'content-type': f.type || 'application/octet-stream', 'x-nome': encodeURIComponent(f.name) }, body: f });
        } });
      });
    }
  });
  sons.forEach(function(s){ if (!usados.has(s)) linha(s.name)('⚠️ الصوت وحده لا يصبح ملصقًا', 'warn'); });
}

zona.onclick = function(){ input.click(); };
zona.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' ') input.click(); };
input.onchange = function(){ receber(input.files); input.value = ''; };
zona.ondragover = function(e){ e.preventDefault(); zona.classList.add('sobre'); };
zona.ondragleave = function(){ zona.classList.remove('sobre'); };
zona.ondrop = function(e){ e.preventDefault(); e.stopPropagation(); zona.classList.remove('sobre'); receber(e.dataTransfer.files); };
document.ondragover = function(e){ e.preventDefault(); };
document.ondrop = function(e){ e.preventDefault(); receber(e.dataTransfer.files); };
estado(); setInterval(estado, 5000);
</script></body></html>`;

const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const PDF_SECTIONS = [
  { name: 'Türkçe', short: 'TR', from: 1, to: 20 },
  { name: 'Sosyal Bilgiler', short: 'SOS', from: 21, to: 40 },
  { name: 'Din Kültürü', short: 'DKAB', from: 41, to: 60 },
  { name: 'Matematik', short: 'MAT', from: 61, to: 80 },
  { name: 'Fen Bilimleri', short: 'FEN', from: 81, to: 100 }
];

let pdfjsReady;
function loadPdfJs() {
  if (pdfjsReady) return pdfjsReady;
  pdfjsReady = new Promise((res, rej) => {
    if (window.pdfjsLib) return res(window.pdfjsLib);
    const s = document.createElement('script');
    s.src = PDFJS_CDN + 'pdf.min.js';
    s.onload = () => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_CDN + 'pdf.worker.min.js';
      res(pdfjsLib);
    };
    s.onerror = () => rej(new Error('PDF.js kütüphanesi yüklenemedi.'));
    document.head.append(s);
  });
  return pdfjsReady;
}

async function parseAnswerPdf(file, maxQ) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  let fullText = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    fullText += ' ' + tc.items.map(x => x.str).join(' ');
  }
  const matches = [...fullText.matchAll(/\b(\d{1,3})\s*[\.\-\)\:]?\s*([ABCD])\b/gi)];
  const keys = {}, seen = {};
  const isMultiCol = matches.filter(m => parseInt(m[1], 10) === 1).length >= 2;
  const colSize = isMultiCol ? 20 : 0;

  for (const m of matches) {
    const n = parseInt(m[1], 10), ans = m[2].toUpperCase();
    if (isMultiCol && n >= 1 && n <= colSize) {
      const col = seen[n] || 0;
      const idx = col * colSize + n;
      if (idx <= maxQ) keys[idx] = ans;
      seen[n] = col + 1;
    } else if (!isMultiCol && n >= 1 && n <= maxQ && !keys[n]) {
      keys[n] = ans;
    }
  }
  return keys;
}

async function openPdfAdmin() {
  let keys = {};
  show(`<b>📄 Gerçek PDF Sınav Ekle</b>
  <div class=c>
    <input id=pt placeholder="Sınav adı (örn: Tevfik İleri 2024 Giriş Sınavı)">
    <div style="display:flex;gap:8px">
      <input id=pc type=number value=100 placeholder="Soru sayısı">
      <input id=pd type=number value=120 placeholder="Süre (dk)">
    </div>
    <p><small>1) Soru Kitapçığı — <b>İkisinden birini doldurun:</b></small></p>
    <p style="margin-top:4px"><small>A) Okul Resmî Sınav Linki (URL):</small>
      <input id=purl type=url placeholder="https://...meb.k12.tr/...pdf"></p>
    <p style="margin-top:4px"><small>B) veya Doğrudan PDF Yükle (Özgün Deneme):</small>
      <input id=pf type=file accept=.pdf></p>
    <hr style="border:0;border-top:1px solid #e2e8f0;margin:10px 0">
    <p><small>2) Cevap Anahtarı (PDF - otomatik okur):</small><input id=pkf type=file accept=.pdf></p>
    <p><small>veya hızlı yapıştır (100 harf):</small><input id=pktxt placeholder="ACBAAD..."></p>
    <div id=pkinfo style="font-size:14px;color:#0b6b5c;font-weight:600"></div>
    <div id=pkgrid style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;max-height:220px;overflow:auto;margin-top:8px"></div>
  </div>`);

  const drawGrid = () => {
    const cnt = parseInt($('pc').value || 100, 10);
    const ok = Object.keys(keys).filter(k => keys[k]).length;
    $('pkinfo').textContent = `Okunan cevap: ${ok} / ${cnt}`;
    let h = '';
    for (let i = 1; i <= cnt; i++) {
      const sec = cnt === 100 ? PDF_SECTIONS[Math.floor((i - 1) / 20)] : null;
      const lbl = sec ? `${sec.short}-${((i - 1) % 20) + 1}` : i;
      h += `<label style="font-size:11px;background:#f0f4f3;padding:3px;border-radius:6px;display:flex;align-items:center;justify-content:space-between">
        <b>${lbl}</b>
        <select data-q="${i}" style="font-size:11px;border:0;background:transparent">
          <option value="">-</option>
          ${['A','B','C','D'].map(L=>`<option ${keys[i]==L?'selected':''}>${L}</option>`).join('')}
        </select></label>`;
    }
    $('pkgrid').innerHTML = h;
    $('pkgrid').querySelectorAll('select').forEach(s => s.onchange = () => { keys[s.dataset.q] = s.value; });
  };

  $('pkf').onchange = async e => {
    if (!e.target.files[0]) return;
    $('pkinfo').textContent = 'Cevap anahtarı PDF okunuyor...';
    try {
      keys = await parseAnswerPdf(e.target.files[0], parseInt($('pc').value || 100, 10));
    } catch (err) {
      alert('Cevap PDF okunamadı: ' + err.message);
    }
    drawGrid();
  };
  $('pktxt').oninput = e => {
    const letters = e.target.value.toUpperCase().replace(/[^ABCD]/g, '');
    keys = {};
    [...letters].forEach((ch, idx) => keys[idx + 1] = ch);
    drawGrid();
  };
  drawGrid();

  btn('Sınavı Kaydet ve Yayınla', async () => {
    const title = $('pt').value.trim();
    const url = $('purl').value.trim();
    const file = $('pf').files[0];
    const cnt = parseInt($('pc').value || 100, 10), dur = parseInt($('pd').value || 120, 10);

    if (!title) return alert('Sınav adını girin.');
    if (!file && !url) return alert('Okul sınav linki girin veya bir PDF dosyası seçin.');
    if (!file && !/^https?:\/\//i.test(url)) return alert('Link https:// veya http:// ile başlamalı.');
    if (Object.keys(keys).filter(k => keys[k]).length < cnt)
      if (!confirm('Bazı soruların cevap anahtarı boş. Yine de kaydedilsin mi?')) return;

    let finalUrl = url;
    if (file) {
      const path = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const up = await db.storage.from('exam-pdfs').upload(path, file);
      if (up.error) return alert('PDF yüklenemedi: ' + up.error.message);
      const { data: { publicUrl } } = db.storage.from('exam-pdfs').getPublicUrl(path);
      finalUrl = publicUrl;
    }

    await q(db.rpc('admin_save_pdf_exam', {
      p_title: title, p_pdf_url: finalUrl, p_count: cnt, p_duration: dur, p_keys: keys
    }));
    alert('Sınav kaydedildi!');
    manage();
  });
  btn('Geri', manage, 'o');
}

async function openPdfExamList() {
  const exams = await q(db.from('pdf_exams').select('*').eq('status', 'published').order('created_at', { ascending: false }));
  const atts = await q(db.from('pdf_attempts').select('*').eq('student_id', kid.id).order('submitted_at'));
  const done = {}; atts.forEach(a => done[a.exam_id] = a);
  show('<b>📄 Gerçek Sınavlar (PDF + Optik)</b>' + (exams.length ? '' : '<p>Henüz sınav eklenmedi.</p>'));
  exams.forEach(ex => {
    const a = done[ex.id];
    btn((a ? '✅ ' : '📄 ') + ex.title + (a ? ` (${a.correct_count}D ${a.wrong_count}Y ${a.blank_count}B)` : ` (${ex.question_count} soru)`),
      () => startPdfExam(ex, !!a), 'o');
  });
  btn('Geri', () => { folder = 'mock'; tests(); }, 'o');
}

async function startPdfExam(exam, hasAttempt) {
  let ans = {};
  const qCount = Number(exam.question_count) || 100;
  const isFiveSec = qCount === 100;
  let activeSec = 0, scale = 1.0, pdfDoc = null, finished = false, evalResult = null, splitBigPdf = false, renderToken = 0, tm;

  const oldOv = document.getElementById('pdf-ov');
  if (oldOv) oldOv.remove();

  const ov = document.createElement('div');
  ov.id = 'pdf-ov';
  ov.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;height:100dvh;z-index:9999;background:#e5ecea;display:flex;flex-direction:column;font-family:system-ui,sans-serif';
  ov.innerHTML = `
    <div style="display:flex;align-items:center;gap:6px;padding:6px 10px;background:#0b6b5c;color:#fff;font-size:14px;flex-shrink:0">
      <b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(exam.title)}</b>
      <button id=zmout style="width:auto;padding:4px 10px;margin:0;background:rgba(255,255,255,.2);border:0;color:#fff">−</button>
      <button id=zmin style="width:auto;padding:4px 10px;margin:0;background:rgba(255,255,255,.2);border:0;color:#fff">+</button>
      <button id=px style="width:auto;padding:4px 10px;margin:0;background:#b91c1c;border:0;color:#fff">Çık</button>
    </div>
    <div id=pdf-pane style="flex:6;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;background:#525659;padding:8px;text-align:center">
      <div id=pdf-status style="color:#fff;padding:24px;font-size:14px">Hazırlanıyor...</div>
    </div>
    <div id=mid-bar style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 10px;background:#fff;border-top:2px solid #0b6b5c;border-bottom:1px solid #cbd5e1;font-size:13px;flex-shrink:0">
      <span id=ptm style="font-weight:700;color:#0b6b5c"></span>
      <span id=pcnt>0 / ${qCount}</span>
      <button id=psplit style="width:auto;padding:4px 8px;margin:0;font-size:12px;background:#e2e8f0;color:#1e293b;border:0">⇅ Boyut</button>
      <button id=pfin style="width:auto;padding:5px 12px;margin:0;font-size:13px">Bitir</button>
      <button id=pretry style="display:none;width:auto;padding:5px 10px;margin:0;font-size:12px;background:#0b6b5c;color:#fff;border:0">🔁 Tekrar Çöz</button>
    </div>
    <div id=sec-tabs style="display:${isFiveSec?'flex':'none'};gap:4px;padding:5px 8px;background:#f8fafc;border-bottom:1px solid #e2e8f0;flex-shrink:0"></div>
    <div id=opt-pane style="flex:4;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#fff;padding:8px 10px 24px"></div>
  `;
  document.body.append(ov);

  const startTimer = () => {
    clearInterval(tm);
    if (!exam.duration_minutes) { ov.querySelector('#ptm').textContent = ''; return; }
    const end = Date.now() + exam.duration_minutes * 60000;
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      ov.querySelector('#ptm').textContent = `⏱ ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
      if (!s && !finished) finish(true);
    };
    tm = setInterval(tick, 1000); tick();
  };

  const drawTabs = () => {
    if (!isFiveSec) return;
    const tb = ov.querySelector('#sec-tabs');
    tb.innerHTML = PDF_SECTIONS.map((s, idx) => {
      let filled = 0;
      for (let i = s.from; i <= s.to; i++) if (ans[i]) filled++;
      const act = idx === activeSec;
      return `<button data-sec="${idx}" style="flex:1;padding:5px 2px;margin:0;font-size:12px;border-radius:8px;border:1px solid ${act?'#0b6b5c':'#cbd5e1'};background:${act?'#0b6b5c':'#fff'};color:${act?'#fff':'#334155'}">${s.short}<br><small>${filled}/20</small></button>`;
    }).join('');
    tb.querySelectorAll('button').forEach(b => b.onclick = () => {
      activeSec = parseInt(b.dataset.sec, 10);
      drawTabs(); drawOptik(true);
    });
  };

  const drawOptik = (resetScroll) => {
    const pane = ov.querySelector('#opt-pane');
    const scrollPos = resetScroll ? 0 : pane.scrollTop;
    const from = isFiveSec ? PDF_SECTIONS[activeSec].from : 1;
    const to = isFiveSec ? PDF_SECTIONS[activeSec].to : qCount;
    let h = '';

    if (evalResult) {
      let secSummary = '';
      if (isFiveSec) {
        secSummary = '<div style="margin-top:6px;font-size:12.5px;display:grid;grid-template-columns:1fr 1fr;gap:4px">' +
          PDF_SECTIONS.map(s => {
            let d = 0, y = 0, b = 0;
            for (let i = s.from; i <= s.to; i++) {
              if (!ans[i]) b++;
              else if (ans[i] === evalResult.answer_key[i]) d++;
              else y++;
            }
            return `<div><b>${s.short}:</b> ${d}D ${y}Y ${b}B</div>`;
          }).join('') + '</div>';
      }
      h += `<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:10px;margin-bottom:8px;font-size:14px">
        <b>Toplam:</b> ✅ ${evalResult.correct} Doğru · ❌ ${evalResult.wrong} Yanlış · ⚪ ${evalResult.blank} Boş${secSummary}
      </div>`;
    }

    for (let i = from; i <= to; i++) {
      const dispNo = isFiveSec ? (i - from + 1) : i;
      const sel = ans[i] || '';
      const key = evalResult ? evalResult.answer_key[i] : '';
      h += `<div style="display:flex;align-items:center;gap:8px;padding:5px 4px;border-bottom:1px solid #f1f5f9">
        <span style="width:32px;font-weight:700;font-size:14px;color:#334155">${dispNo}.</span>
        ${['A','B','C','D'].map(L => {
          let bg = '#fff', col = '#1e293b', brd = '#cbd5e1';
          if (evalResult) {
            if (L === key) {
              if (!sel) { bg = '#1e293b'; col = '#fff'; brd = '#0f172a'; }
              else { bg = '#16a34a'; col = '#fff'; brd = '#16a34a'; }
            }
            else if (L === sel && sel !== key) { bg = '#dc2626'; col = '#fff'; brd = '#dc2626'; }
          } else if (sel === L) {
            bg = '#0b6b5c'; col = '#fff'; brd = '#0b6b5c';
          }
          return `<button data-q="${i}" data-l="${L}" style="width:38px;height:38px;border-radius:50%;padding:0;margin:0;font-size:14px;font-weight:700;background:${bg};color:${col};border:2px solid ${brd}">${L}</button>`;
        }).join('')}
        ${evalResult ? `<span style="margin-left:auto;font-size:13px">${!sel?'⚪':(sel===key?'✅':'❌ ('+key+')')}</span>` : ''}
      </div>`;
    }
    pane.innerHTML = h;
    pane.scrollTop = scrollPos;
    if (!finished) {
      pane.querySelectorAll('button[data-q]').forEach(b => b.onclick = () => {
        const qn = b.dataset.q, L = b.dataset.l;
        if (ans[qn] === L) delete ans[qn]; else ans[qn] = L;
        ov.querySelector('#pcnt').textContent = `${Object.keys(ans).length} / ${qCount}`;
        drawTabs(); drawOptik(false);
      });
    }
  };

  const renderPdf = async (keepPos) => {
    if (!pdfDoc) return;
    const myToken = ++renderToken;
    const pane = ov.querySelector('#pdf-pane');
    const ratioY = keepPos && pane.scrollHeight > 0 ? pane.scrollTop / pane.scrollHeight : 0;
    const ratioX = keepPos && pane.scrollWidth > 0 ? pane.scrollLeft / pane.scrollWidth : 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    const items = [];
    const frag = document.createDocumentFragment();
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      if (myToken !== renderToken) return;
      const page = await pdfDoc.getPage(p);
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.cssText = `display:block;width:${vp.width}px;height:${vp.height}px;max-width:none;margin:0 auto 10px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.35)`;
      frag.append(c);
      items.push({ page, vp, c });
    }
    if (myToken !== renderToken) return;
    pane.innerHTML = '';
    pane.append(frag);
    if (keepPos) {
      pane.scrollTop = Math.round(ratioY * pane.scrollHeight);
      pane.scrollLeft = Math.round(ratioX * pane.scrollWidth);
    }

    for (const { page, vp, c } of items) {
      if (myToken !== renderToken) return;
      await page.render({
        canvasContext: c.getContext('2d'),
        viewport: vp,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
      }).promise;
    }
  };

  const showSchoolLinkBox = () => {
    const pane = ov.querySelector('#pdf-pane');
    pane.innerHTML = `
      <div style="max-width:420px;margin:18px auto;background:#fff;border-radius:16px;padding:18px;text-align:left;color:#1e293b;box-shadow:0 4px 16px rgba(0,0,0,.25)">
        <div style="font-weight:800;font-size:15px;margin-bottom:8px">📄 Sınav Kitapçığı (Resmî Kaynak)</div>
        <p style="font-size:13.5px;color:#475569;margin:0 0 12px;line-height:1.45">
          Kitapçığı okulun resmî sitesinden indirip aşağıdan seçerek bu ekranda optik formla birlikte çözebilirsin.
        </p>
        <a href="${esc(exam.pdf_url)}" target="_blank" rel="noopener" download
           style="display:block;text-align:center;text-decoration:none;background:#0b6b5c;color:#fff;font-weight:700;padding:11px 14px;border-radius:12px;margin-bottom:8px;font-size:14px">
          🔗 1. Okul Sitesinden Kitapçığı Aç / İndir
        </a>
        <button type="button" id="copy-pdf-url"
           style="display:block;width:100%;text-align:center;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;font-weight:700;padding:9px 14px;border-radius:12px;margin:0 0 10px;font-size:13px;box-shadow:none">
          📋 Kitapçık Linkini Kopyala
        </button>
        <label style="display:block;text-align:center;background:#eff6ff;color:#1d4ed8;border:1.5px dashed #93c5fd;font-weight:700;padding:11px 14px;border-radius:12px;cursor:pointer;font-size:14px">
          📂 2. İndirdiğin PDF'i Bu Ekrana Yükle
          <input id="local-pdf-in" type="file" accept=".pdf" style="display:none">
        </label>
        <div id="local-pdf-msg" style="font-size:12px;color:#64748b;margin-top:10px;line-height:1.45">
          💡 <b>İpucu:</b> PDF açıldığında indirme butonu görünmüyorsa ekranın ortasına bir kez dokunup sağ üstteki <b>⋮ → İndir</b> seçeneğini kullanabilir, ya da linki kopyalayıp Chrome'a yapıştırabilirsin.
        </div>
      </div>`;
    const cpBtn = pane.querySelector('#copy-pdf-url');
    cpBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(exam.pdf_url || '');
        cpBtn.textContent = '✅ Link Kopyalandı (Chrome’a yapıştırabilirsin)';
      } catch (e) {
        prompt('Linki kopyalamak için seçin:', exam.pdf_url || '');
      }
      setTimeout(() => { cpBtn.textContent = '📋 Kitapçık Linkini Kopyala'; }, 2500);
    };
    pane.querySelector('#local-pdf-in').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      const msg = pane.querySelector('#local-pdf-msg');
      if (msg) msg.textContent = 'PDF açılıyor...';
      try {
        const lib = await loadPdfJs();
        const buf = await f.arrayBuffer();
        pdfDoc = await lib.getDocument({ data: buf }).promise;
        renderPdf(false);
      } catch (err) {
        if (msg) msg.textContent = '❌ PDF açılamadı: ' + (err.message || err);
      }
    };
  };

  const setReviewMode = () => {
    finished = true;
    clearInterval(tm);
    ov.querySelector('#ptm').textContent = '✅ Çözüldü';
    ov.querySelector('#pcnt').textContent = `${Object.keys(ans).length} / ${qCount}`;
    ov.querySelector('#pfin').style.display = 'none';
    ov.querySelector('#pretry').style.display = 'inline-block';
  };

  const finish = async (auto) => {
    if (finished) return;
    const empty = qCount - Object.keys(ans).length;
    if (!auto && !confirm(`${empty} boş soru var. Optik formu değerlendirilsin mi?`)) return;
    finished = true; clearInterval(tm);
    evalResult = await q(db.rpc('submit_pdf_exam', { p_student: kid.id, p_exam: exam.id, p_answers: ans }));
    setReviewMode();
    drawOptik(true);
  };

  ov.querySelector('#zmin').onclick = () => { scale = Math.min(2.2, scale + 0.2); renderPdf(true); };
  ov.querySelector('#zmout').onclick = () => { scale = Math.max(0.5, scale - 0.2); renderPdf(true); };
  ov.querySelector('#psplit').onclick = () => {
    splitBigPdf = !splitBigPdf;
    ov.querySelector('#pdf-pane').style.flex = splitBigPdf ? '7.5' : '6';
    ov.querySelector('#opt-pane').style.flex = splitBigPdf ? '2.5' : '4';
  };
  ov.querySelector('#pfin').onclick = () => finish(false);
  ov.querySelector('#pretry').onclick = () => {
    if (!confirm('Sınavı baştan tekrar çözmek istiyor musun?')) return;
    ans = {};
    finished = false;
    evalResult = null;
    ov.querySelector('#pfin').style.display = 'inline-block';
    ov.querySelector('#pretry').style.display = 'none';
    ov.querySelector('#pcnt').textContent = `0 / ${qCount}`;
    startTimer();
    drawTabs();
    drawOptik(true);
  };
  ov.querySelector('#px').onclick = () => {
    if (!finished && !confirm('Sınavdan çıkılsın mı?')) return;
    renderToken++; clearInterval(tm); ov.remove(); openPdfExamList();
  };

  if (hasAttempt) {
    try {
      const rev = await q(db.rpc('get_pdf_exam_review', { p_student: kid.id, p_exam: exam.id }));
      if (rev) {
        ans = rev.answers || {};
        evalResult = rev;
        setReviewMode();
      }
    } catch (e) { console.warn(e); }
  }
  if (!finished) startTimer();

  drawTabs();
  drawOptik(true);

  const isSupabaseFile = /supabase\.co\/storage/i.test(exam.pdf_url || '');
  if (!isSupabaseFile) {
    showSchoolLinkBox();
  } else {
    try {
      const lib = await loadPdfJs();
      const resp = await fetch(exam.pdf_url);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const buf = await resp.arrayBuffer();
      pdfDoc = await lib.getDocument({ data: buf }).promise;
      renderPdf(false);
    } catch (err) {
      showSchoolLinkBox();
    }
  }
}

// Gelişimim ekranı: konu değerlendirmeleri + yapay zeka notu. index.html'deki report() yerine geçer.
report = async function (sec) {
  const r = await q(db.from('attempt_answers').select('is_correct,selected_option,attempts!inner(student_id,tests(kind,title)),questions(subject_code,topic_name)').eq('attempts.student_id', kid.id));
  const subj = {}, top = {}, mock = {}, mdet = {};
  const ekle = (m, k, x) => { const a = m[k] ??= { d: 0, n: 0, bos: 0 }; a.n++; if (x.is_correct) a.d++; else if (!x.selected_option) a.bos++; };
  r.forEach(x => {
    const c = x.questions.subject_code, t = x.attempts.tests;
    if (t.kind == 'mock') { ekle(mock, DERS[c], x); ekle(mdet[t.title] ??= {}, DERS[c], x); }
    else { ekle(subj, c, x); ekle(top[c] ??= {}, x.questions.topic_name, x); }
  });
  const pc = a => Math.round(a.d / a.n * 100);
  const kural = a => { const p = pc(a); return p >= 85 ? 'Güçlü. Kısa tekrar yeterli.' : p >= 70 ? 'İyi, birkaç eksik var.' : p >= 50 ? 'Konuyu tekrar edip testi yeniden çöz.' : 'Öncelikli tekrar konusu.'; };
  const kart = (k, a, id) => '<div class=c><b>' + esc(k) + '</b><p>%' + pc(a) + ' · ' + a.d + ' doğru, ' + (a.n - a.d - a.bos) + ' yanlış, ' + a.bos + ' boş</p><progress max=' + a.n + ' value=' + a.d + '></progress><p data-ai="' + esc(id) + '">💡 ' + kural(a) + '</p></div>';
  const genel = '<details class=c><summary><b>Genel değerlendirme</b></summary><p data-ai="genel">Çözdükçe burada öncelikli konular yazacak.</p></details>';

  if (!sec) {
    show('<b>Gelişimim</b>' + (r.length ? '' : '<p>Henüz çözülen test yok.</p>'));
    Object.keys(DERS).filter(c => subj[c]).forEach(c => btn('📂 ' + DERS[c] + ' · %' + pc(subj[c]), () => report(c), 'o'));
    if (Object.keys(mock).length) btn('📂 Denemeler', () => report('mock'), 'o');
    if (r.length) app.insertAdjacentHTML('beforeend', genel);
    btn('Geri', tests, 'o');
  } else {
    if (sec == 'mock') {
      show('<b>📂 Denemeler</b>' + Object.entries(mdet).map(([t, m]) => '<p><b>' + esc(t) + '</b></p>' + Object.entries(m).map(([k, a]) => kart(k, a, k + '|Deneme')).join('')).join('') + genel);
    } else {
      show('<b>📂 ' + DERS[sec] + '</b>' + Object.entries(top[sec]).sort((a, b) => pc(a[1]) - pc(b[1])).map(([k, a]) => kart(k, a, DERS[sec] + '|' + k)).join('') + '<div class=c><b>Ders yorumu</b><p data-ai="ders|' + DERS[sec] + '">…</p></div>' + genel);
    }
    btn('Geri', () => report(), 'o');
  }
  if (!r.length) return;

  const nodes = [...app.querySelectorAll('[data-ai]')];
  app.insertAdjacentHTML('afterbegin', '<small id=aid>Yapay zeka değerlendirmesi hazırlanıyor…</small>');
  const { data, error } = await db.functions.invoke('ai-degerlendir', { body: { student_id: kid.id } });
  const durum = $('aid');
  if (!nodes[0] || !nodes[0].isConnected) return;
  if (error || !data?.dersler) { if (durum) durum.textContent = 'Yapay zeka yorumu şu an alınamadı.'; return; }
  if (durum) durum.textContent = '🤖 Yorumlar yapay zeka tahminidir, hata içerebilir.';
  nodes.forEach(n => {
    const [a, b] = n.dataset.ai.split('|');
    const t = a == 'genel' ? data.genel : a == 'ders' ? data.dersler[b]?.ders : data.dersler[a]?.konular?.[b];
    if (t) n.textContent = '🤖 ' + t;
  });
};

// Sonuç ekranı index.html'den gelir (doğru/yanlış/boş, geçmiş, tekrar çöz). Burada yalnızca çözüm açıklaması eklenir.
const asilSonuc = result;
result = async function (id, testObj) {
  await asilSonuc(id, testObj);
  const [{ data: rows }, { data: ex }] = await Promise.all([
    db.from('attempt_answers').select('question_id,questions(question_text)').eq('attempt_id', id),
    db.rpc('attempt_explanations', { p_attempt: id })
  ]);
  const coz = Object.fromEntries((ex || []).map(x => [x.question_id, x.explanation]));
  const metin = new Map((rows || []).filter(x => coz[x.question_id]).map(x => [x.questions.question_text, coz[x.question_id]]));
  app.querySelectorAll('.c').forEach(k => {
    const p = k.querySelector('p'), a = p && metin.get(p.textContent);
    if (a && !k.querySelector('.exp-box')) k.insertAdjacentHTML('beforeend', '<div class=exp-box><b>💡 Çözüm:</b> ' + esc(a) + '</div>');
  });
};

// Yönetim: açıklaması eksik soruları Gemini için indir (100'er)
const eskiYonetim = manage;
manage = async function () {
  await eskiYonetim();
  btn('Açıklamasız soruları indir', async () => {
    const d = await q(db.rpc('admin_export_missing'));
    if (!d.questions.length) return alert('Tüm soruların açıklaması var.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
    a.download = 'aciklamasiz_' + d.questions[0].question_id + '.json';
    a.click();
    alert(d.questions.length + ' soru indirildi. Toplam eksik: ' + d.kalan);
  }, 'o');
};

// Yönetici önizlemesi: çözüm açıklaması da görünür
preview = async function (t) {
  const r = await q(db.rpc('admin_preview', { p_test: t.id }));
  show('<b>' + esc(t.title) + '</b><p>Yönetici önizlemesi. Öğrenci cevap anahtarını görmez.</p>' + r.map((x, i) => '<div class=c>' + (x.img ? '<img style=max-width:100% src="' + esc(x.img) + '">' : '') +
    '<p>' + (i + 1) + '. ' + esc(x.question_text) + '\nA) ' + esc(x.a) + '\nB) ' + esc(x.b) + '\nC) ' + esc(x.c) + '\nD) ' + esc(x.d) + '\nAnahtar: ' + esc(x.correct) + '</p><p>💡 ' + esc(x.explanation || 'Açıklama yok') + '</p></div>').join(''));
  if (t.status != 'published') btn('Onayla ve yayınla', async () => { await q(db.rpc('admin_publish', { p_test: t.id })); manage(); });
  btn('Geri', manage, 'o');
};

// Yönetici: testi sil
const eskiOnizleme = preview;
preview = async function (t) {
  await eskiOnizleme(t);
  btn('🗑️ Bu testi sil', async () => {
    const n = await q(db.rpc('admin_test_attempts', { p_test: t.id }));
    if (!confirm('"' + t.title + '" ve soruları kalıcı olarak silinecek.' + (n ? ' Bu teste ait ' + n + ' öğrenci sonucu da silinecek.' : '') + ' Emin misin?')) return;
    await q(db.rpc('admin_delete_test', { p_test: t.id }));
    alert('Test silindi.');
    manage();
  }, 'o');
};

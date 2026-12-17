/* single-file bundle: the analysis sheet in its own scope, then the map app */
window.openWing = (function(){
// The analysis sheet: every line carries a number that came from a request.
async function openWing(lat, lon, label, modelKey) {
  const CZ = window.CZ;
  const sheet = document.querySelector('#wing');
  sheet.classList.add('on');
  sheet.setAttribute('aria-hidden', 'false');
  const where = label || ('نقطة ' + lat.toFixed(2) + ', ' + lon.toFixed(2));
  sheet.innerHTML = '<div class="pt-h"><b>التحليل</b><span class="pt-c">' + where + '</span><button class="pt-x">×</button></div>'
    + '<div class="pt-load">كنقراو 8 نماذج و51 عضو فهاد النقطة…</div>';
  const x = sheet.querySelector('.pt-x');
  x.onclick = () => { sheet.classList.remove('on'); sheet.setAttribute('aria-hidden', 'true'); };

  let d = null, ens = null;
  try { d = await CZ.readPoint(lat, lon); } catch (e) {
    sheet.innerHTML = '<div class="pt-h"><b>التحليل</b><span class="pt-c">' + where + '</span><button class="pt-x">×</button></div>'
      + '<div class="pt-load">تعذر تحميل المعطيات: ' + e.message + '</div>';
    sheet.querySelector('.pt-x').onclick = () => sheet.classList.remove('on');
    return;
  }
  try { ens = await readEnsemble(lat, lon); } catch (e) { ens = null; }

  const model = modelKey || CZ.model;
  const M = d.perModel[model] || d.perModel.ecmwf;
  const keys = CZ.MODELS.map(m => m[0]).filter(k => d.perModel[k]);
  const now = M.now;
  const day0 = M.days[0] || {}, day1 = M.days[1] || {}, day2 = M.days[2] || {};
  const tz = d.tz || 'UTC';

  // 48 hour trend of the active model, straight from the hourly series
  const series = (varName, up) => {
    const h = d.raw.hourly, a = h[varName + '_' + up] || h[varName];
    return a || [];
  };
  const up = CZ.MODELS.find(m => m[0] === model)[2];
  const tNow = series('temperature_2m', up)[0], t24 = series('temperature_2m', up)[24], t48 = series('temperature_2m', up)[47];
  const pNow = series('pressure_msl', up)[0], p24 = series('pressure_msl', up)[24];
  const trendAr = (a, b, eps) => (a == null || b == null) ? null : (b - a > eps ? 'up' : b - a < -eps ? 'down' : 'flat');
  const TR = { up: '↑ كيزيد', down: '↓ كينقص', flat: '= مستقر' };
  const hh = (i) => { const t = (d.raw.hourly.time || [])[i]; return t ? t.slice(11, 16) + ' ' + (i === 0 ? '' : '+') : '—'; };

  const out = [];
  out.push('<div class="pt-h"><b>التحليل</b><span class="pt-c">' + where + '</span><button class="pt-x">×</button></div>');
  out.push('<div class="pt-when">' + CZ.dmy(new Date().toISOString().slice(0, 10)) + ' · توقيت ' + tz + ' · النموذج النشيط ' + CZ.MODEL_AR[model]
    + ' · آخر تحديث ' + CZ.hm(M.updated || new Date().toISOString()) + ' UTC</div>');

  // ---- 1. the one sentence ----
  const rain24 = [day0, day1, day2].map(x => x.rain == null ? null : Math.round(x.rain * 10) / 10);
  const spreadRain = spreadOf(d, keys, 0, 'rain');
  const spreadT = spreadOf(d, keys, 0, 'tmax');
  const wetP = ens ? ens.pWet : null;
  let sentence = '';
  if (rain24[0] != null) {
    if (rain24[0] < 1 && (wetP == null || wetP < 0.35)) {
      sentence = 'اليوم ف' + where + ': المطر أقل من 1 مم فالنماذج كاملة (أقصى قيمة ' + CZ.n1(rain24[0]) + ' مم)، والقصوى ' + CZ.n1(day0.tmax) + '°.';
    } else if (rain24[0] >= 1) {
      sentence = 'اليوم ف' + where + ': ' + CZ.n1(rain24[0]) + ' مم متوقعة ف' + CZ.MODEL_AR[model] + (spreadRain != null ? '، والفرق بين النماذج ' + CZ.n1(spreadRain) + ' مم' : '') + '.';
    } else {
      sentence = 'اليوم ف' + where + ': المطر ضعيف (' + CZ.n1(rain24[0]) + ' مم)، و' + (wetP != null ? Math.round(wetP * 100) + '% من 51 عضو كيعطيو مطر' : 'الـensemble ما وصلش') + '.';
    }
    sentence += spreadRain != null && spreadRain >= 5 ? ' الثقة ضعيفة فالمطر.' : ' الثقة معقولة.';
  }
  out.push('<div class="wg-h">القراءة النهائية</div><div class="wg-art"><p>' + sentence + '</p></div>');

  // ---- 2. the ten indicators, each with value, unit, model, update, 48h trend ----
  const rows = [];
  const addRow = (name, val, unit, trend, why, warn) => rows.push({ name, val, unit, trend, why, warn });
  addRow('الحرارة عند مترين', CZ.n1(now.temp), '°C', trendAr(tNow, t48, 1.0),
    'حرارة الهواء على ارتفاع مترين. العتبة: فوق 40° خطر على الصحة، وتحت 0° صقيع.', now.temp > 40 || now.temp < 0);
  addRow('الإحساس الفعلي', CZ.n1(now.app), '°C', trendAr(tNow, t48, 1.0),
    'الحرارة اللي كيحس بها الجسم مع الريح والرطوبة. كتفرق على الحرارة الحقيقية بأكثر من 4° فالعادة.', Math.abs((now.app || 0) - (now.temp || 0)) > 4);
  addRow('نقطة الندى', CZ.n1(dewOf(d, up)), '°C', null,
    'الحرارة اللي كيبدا عندها التكاثف. فوق 18° رطوبة خانقة، وتحت 5° هواء جاف.', (dewOf(d, up) || 0) > 18);
  addRow('الرطوبة النسبية', CZ.n1(now.rh), '%', null,
    'نسبة بخار الماء فالهواء من 100. فوق 80% إحساس بالخنقة، وتحت 30% جفاف.', now.rh > 80 || now.rh < 30);
  addRow('الضغط عند سطح البحر', CZ.n0(now.mslp), 'hPa', trendAr(pNow, p24, 1.5),
    'الضغط الجوي. فوق 1020 مرتفع يصدّ السحب، وتحت 1005 منخفض كيجذب الجبهات والمطر.', now.mslp > 1020 || now.mslp < 1005);
  addRow('الريح عند 10 أمتار', CZ.n1(now.wind == null ? null : now.wind * 3.6), 'كم/س', null,
    'سرعة الريح واتجاهها (' + CZ.dirAr(now.dir) + '). فوق 50 كم/س ريح قوية، وفوق 75 عاصفة.', (now.wind || 0) * 3.6 > 50);
  addRow('الهبات', CZ.n1(day0.gmax), 'كم/س', null,
    'أقوى هبّة قصيرة فاليوم. فوق 80 كم/س كتقلع الأشياء الخفيفة.', day0.gmax > 80);
  addRow('تغطية السحاب', CZ.n0(day0.cloud), '%', null,
    'نسبة السماء المغطاة. فوق 70% سماء مسدودة، وتحت 20% صافية.', false);
  addRow('المطر اليوم', CZ.n1(rain24[0]), 'مم', null,
    'مجموع المطر ف24 ساعة. فوق 10 مم مطر مهم، وفوق 40 مم خطر فيضان فالمدن.', rain24[0] > 10);
  addRow('طاقة عدم الاستقرار CAPE', CZ.n0(day0.cape), 'J/kg', null,
    'طاقة الهواء الصاعد. فوق 1000 J/kg عواصف رعدية ممكنة، وفوق 2500 قوية.', day0.cape > 1000);
  out.push('<div class="wg-h">المؤشرات العشرة (' + CZ.MODEL_AR[model] + ' · ' + CZ.hm(M.updated || '') + ' UTC)</div>');
  for (const r of rows) {
    out.push('<div class="fr' + (r.warn ? ' weak' : '') + '"><div class="fr-n">' + r.name + '</div>'
      + '<div class="fr-v"><bdi dir="ltr">' + r.val + ' ' + r.unit + '</bdi>' + (r.trend ? ' <bdi dir="ltr" class="tr">' + TR[r.trend] + '</bdi>' : '') + '</div>'
      + '<div class="fr-m">' + r.why + '</div></div>');
  }

  // ---- 3. models side by side ----
  out.push('<div class="wg-h">اتفاق واختلاف النماذج — اليوم</div>');
  out.push('<table class="pt-tab"><tr><th>النموذج</th><th>القصوى</th><th>الدنيا</th><th>مطر</th><th>ريح</th></tr>'
    + keys.map(k => {
      const dd = d.perModel[k].days[0] || {};
      return '<tr' + (k === model ? ' class="on"' : '') + '><td>' + CZ.MODEL_AR[k] + '</td><td>' + CZ.n1(dd.tmax) + '°</td><td>'
        + CZ.n1(dd.tmin) + '°</td><td>' + CZ.n1(dd.rain) + ' مم</td><td>' + CZ.n1(dd.wmax) + '</td></tr>';
    }).join('') + '</table>');
  const verdict = [];
  if (spreadRain != null) verdict.push('تفاوت المطر ' + CZ.n1(spreadRain) + ' مم');
  if (spreadT != null) verdict.push('تفاوت الحرارة القصوى ' + CZ.n1(spreadT) + '°');
  if (verdict.length) out.push('<div class="pt-note">' + verdict.join(' · ') + '. '
    + ((spreadRain != null && spreadRain >= 5) || (spreadT != null && spreadT >= 3)
      ? 'الثقة ضعيفة: النماذج ما متفقينش، خد المدى ماشي رقم واحد.' : 'النماذج متقاربة، الثقة معقولة فهاد المدى.') + '</div>');

  // ---- 4. scenarios from the 51 members ----
  if (ens && ens.n > 1) {
    out.push('<div class="wg-h">السيناريوهات — ' + ens.n + ' عضو من ensemble ECMWF، 24 ساعة الجاية</div>');
    const pct = (x) => Math.round(x * 100) + '%';
    out.push('<div class="scen"><div class="scen-bar"><i class="dry" style="width:' + pct(ens.pDry) + '">' + pct(ens.pDry) + '</i>'
      + '<i class="near" style="width:' + pct(ens.pMid) + '">' + pct(ens.pMid) + '</i>'
      + '<i class="wet" style="width:' + pct(ens.pWet) + '">' + pct(ens.pWet) + '</i></div></div>');
    out.push('<div class="scen-key">جاف أقل من 1 مم · متوسط 1 إلى 10 مم · ممطر أكثر من 10 مم</div>');
    const sc = [['جاف', ens.pDry, ens.dry], ['متوسط', ens.pMid, ens.mid], ['ممطر', ens.pWet, ens.wet]];
    for (const [nm, p, s] of sc) {
      if (!s || !s.n) continue;
      out.push('<div class="scen-row"><span class="sr-n">' + nm + ' — ' + pct(p) + ' من ' + ens.n + ' عضو</span>'
        + '<span class="sr-v" dir="ltr">' + CZ.n1(s.rain) + ' مم</span>'
        + '<span class="sr-d">فهاد السيناريو: متوسط القصوى ' + CZ.n1(s.tmax) + '° · الريح ' + CZ.n1(s.wmax) + ' كم/س · أعلى مطر ' + CZ.n1(s.rainMax) + ' مم</span></div>');
    }
    out.push('<div class="pt-foot">كل نسبة هي عدد الأعضاء اللي عطاو هاد النتيجة مقسوم على ' + ens.n + '. ما هيش احتمال حقيقي بالمعنى الإحصائي، هي توزيع النماذج.</div>');
  } else {
    out.push('<div class="wg-h">السيناريوهات</div><div class="pt-note">الـensemble ما وصلش دابا، إذن ما كنعطيوش نسب. المحاولة كتعاود فالتحديث الجاي.</div>');
  }

  // ---- 4b. the jet stream over Morocco and the near Atlantic ----
  try {
    out.push(await CZ.jetBlock(model));
  } catch (e) {
    out.push('<div class="wg-h">التيار النفاث</div><div class="pt-note">تعذر تحميل معطيات التيار النفاث: ' + e.message + '</div>');
  }

  // ---- 5. sources and thresholds ----
  out.push('<div class="wg-h">المصادر والعتبات</div><div class="src">'
    + srcRow('المعطيات الساعية', 'Open-Meteo، نماذج ' + keys.map(k => CZ.MODEL_AR[k]).join(' · '), 'كل ساعة، تحديث ' + CZ.hm(M.updated || '') + ' UTC')
    + srcRow('السيناريوهات', 'ECMWF IFS ensemble، ' + (ens ? ens.n : '—') + ' عضو', 'كل 6 ساعات')
    + srcRow('عتبات الخطر', 'مطر 10 مم/24س · ريح 50 كم/س · هبات 80 كم/س · CAPE 1000 J/kg · ضغط 1005/1020 hPa', 'ثابتة، مكتوبة فالتطبيق')
    + '</div>');
  out.push('<div class="wg-foot">القيمة عند النقطة هي أقرب خلية فالنموذج ماشي محطة أرضية. كل رقم فوق مقروء من طلب حقيقي؛ إلا غاب رقم كتلقى «—» بلا تفسير مخترع.</div>');

  sheet.innerHTML = out.join('');
  sheet.querySelector('.pt-x').onclick = () => { sheet.classList.remove('on'); sheet.setAttribute('aria-hidden', 'true'); };
}

function srcRow(a, b, c) {
  return '<div class="src-row"><b>' + a + '</b><span class="src-s">' + b + '</span><span class="src-c">' + c + '</span></div>';
}
function spreadOf(d, keys, dayIdx, fieldName) {
  const vals = ['ecmwf', 'gfs', 'icon'].filter(k => d.perModel[k] && d.perModel[k].days[dayIdx])
    .map(k => d.perModel[k].days[dayIdx][fieldName]).filter(v => v != null);
  return vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : null;
}
function dewOf(d, up) {
  const h = d.raw.hourly, a = h['dew_point_2m_' + up] || h['dew_point_2m'];
  return a ? a[0] : null;
}
async function readEnsemble(lat, lon) {
  const url = 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3)
    + '&hourly=precipitation,temperature_2m,wind_speed_10m&models=ecmwf_ifs025&forecast_days=2&timezone=auto';
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('ensemble ' + r.status);
  const j = await r.json();
  const h = j.hourly;
  const keys = Object.keys(h).filter(k => k.startsWith('precipitation'));
  const members = keys.map(k => {
    const sfx = k === 'precipitation' ? '' : k.slice('precipitation'.length);
    const rain = h[k] || [];
    const temp = h['temperature_2m' + sfx] || [];
    const wind = h['wind_speed_10m' + sfx] || [];
    let tot = 0;
    for (let i = 0; i < Math.min(24, rain.length); i++) if (rain[i] != null) tot += rain[i];
    const tv = temp.slice(0, 24).filter(v => v != null), wv = wind.slice(0, 24).filter(v => v != null);
    return { tot, tmax: tv.length ? Math.max(...tv) : null, wmax: wv.length ? Math.max(...wv) * 3.6 : null };
  }).filter(m => Number.isFinite(m.tot));
  const n = members.length;
  const cls = (f) => {
    const arr = members.filter(f);
    if (!arr.length) return { n: 0 };
    return { n: arr.length, rain: arr.reduce((a, b) => a + b.tot, 0) / arr.length,
      rainMax: Math.max(...arr.map(b => b.tot)),
      tmax: arr.reduce((a, b) => a + (b.tmax || 0), 0) / arr.length,
      wmax: arr.reduce((a, b) => a + (b.wmax || 0), 0) / arr.length };
  };
  return { n, dry: cls(m => m.tot < 1), mid: cls(m => m.tot >= 1 && m.tot <= 10), wet: cls(m => m.tot > 10),
    pDry: members.filter(m => m.tot < 1).length / n, pMid: members.filter(m => m.tot >= 1 && m.tot <= 10).length / n,
    pWet: members.filter(m => m.tot > 10).length / n };
}

return openWing;
})();
(function(){
// Climat Zaim v3 — world map, three models side by side, live from Open-Meteo.
// Every number on screen comes from a request made by this page; nothing is invented.
const MODELS = [
  ['ecmwf', 'ECMWF', 'ecmwf_ifs025'], ['gfs', 'GFS', 'gfs_seamless'], ['icon', 'ICON', 'icon_seamless'],
  ['meteofrance', 'Météo-France', 'meteofrance_seamless'], ['ukmo', 'UKMO', 'ukmo_seamless'],
  ['jma', 'JMA', 'jma_seamless'], ['gem', 'GEM', 'gem_seamless'], ['cma', 'CMA', 'cma_grapes_global'],
];
const MODEL_AR = { ecmwf: 'ECMWF IFS', gfs: 'GFS', icon: 'ICON', meteofrance: 'Météo-France', ukmo: 'UKMO', jma: 'JMA', gem: 'GEM', cma: 'CMA' };
const MODEL_UP = {}; for (const [k, , u] of MODELS) MODEL_UP[k] = u;
const LAYERS = {
  temp:  { field: 'temp',   dir: null,     unit: '°C',    scale: 1,   alpha: 0.66, iso: 5,    floor: null, dec: 1,
           ar: 'حرارة الهواء عند مترين', read: 'كل لون درجة حرارة. الأزرق بارد، والأحمر حار. الخطوط البيضاء كل 5 درجات.' },
  rain:  { field: 'precip', dir: null,     unit: 'ملم/س', scale: 1,   alpha: 0.90, iso: null, floor: 0.1,  dec: 1,
           ar: 'المطر في الساعة', read: 'المطر بالساعة. أقل من 0.1 ملم يبقى شفافاً حتى لا تُصبغ الخريطة كلها.' },
  wind:  { field: 'wspeed', dir: 'wdir',   unit: 'كم/س',  scale: 3.6, alpha: 0.62, iso: null, floor: 1,    dec: 0,
           ar: 'سرعة الريح عند 10 أمتار', read: 'الأسهم تشير إلى اتجاه هبوب الريح. الأخضر هادئ والأحمر عاصف.' },
  gust:  { field: 'wgust',  dir: null,     unit: 'كم/س',  scale: 3.6, alpha: 0.60, iso: null, floor: 1,    dec: 0,
           ar: 'الهبات (أقوى ريح قصيرة)', read: 'أقوى هبّة في الساعة نفسها. دائماً أعلى من متوسط الريح.' },
  mslp:  { field: 'mslp',   dir: null,     unit: 'هكتوباسكال', scale: 1,   alpha: 0.62, iso: 4,    floor: null, dec: 0,
           ar: 'الضغط عند سطح البحر', read: 'الخطوط كل 4 هكتوباسكال. الأزرق منخفض ويجذب الجبهات، والأحمر مرتفع يصدّها.' },
  ua:    { field: 'ua',     dir: null,     unit: 'م',     scale: 1,   alpha: 0.62, iso: 60,   floor: null, dec: 0,
           ar: 'ارتفاع 500 هكتوباسكال', read: 'خطوط الارتفاع كل 60 متر. الأزرق منخفض (أخدود) والأحمر مرتفع (حيد).' },
  jet:   { field: 'jspeed', dir: 'jdir',   unit: 'كم/س',  scale: 3.6, alpha: 0.74, iso: null,  floor: 2,    dec: 0,
           ar: 'التيار النفاث عند 250 هكتوباسكال', read: 'اللون هو سرعة الريح فـ250 هكتوباسكال (حوالي 10,600 م). الأسهم اتجاه هبوبها. البنفسجي والأحمر فوق 150 كم/س: هادوك هوما محور التيار النفاث.' },
  uaanom:{ field: 'anom',   dir: null,     unit: 'م',     scale: 1,   alpha: 0.66, iso: 60,   floor: null, dec: 0,
           ar: 'انحراف 500 هكتوباسكال عن معدل \u20661991-2020\u2069', read: 'الأزرق تحت المعدل والأحمر فوق المعدل. الخطوط هي الارتفاع المطلق كل 60 متر.', ref: '' },
  cloud: { field: 'cloud',  dir: null,     unit: '%',     scale: 1,   alpha: 0.80, iso: null, floor: 8,    dec: 0,
           ar: 'تغطية السماء بالسحاب', read: 'نسبة السماء المغطاة. الرمادي الغامق سماء مسدودة، والفاتح سماء صافية.' },
  marine:{ field: 'wave',   dir: 'curdir', unit: 'م',     scale: 1,   alpha: 0.70, iso: null, floor: 0.05, dec: 1,
           ar: 'علو الأمواج وقوة التيارات البحرية', read: 'اللون هو علو الموج بالأمتار. الأسهم هي اتجاه التيار البحري وسرعته. الأفق البحري 8 أيام، أقصر من أفق الجو، والمناطق القطبية الجنوبية بلا معطيات. تيارات Open-Meteo محسوبة على شبكة 0.08° ودقتها قرب السواحل محدودة، وماشي صالحة للملاحة.' },
};
const RAMPS = {
  temp: [[-30, 120, 60, 200], [-15, 90, 90, 215], [-5, 70, 130, 235], [3, 60, 175, 240], [11, 80, 210, 220], [17, 130, 225, 160], [23, 250, 232, 110], [29, 252, 178, 70], [36, 240, 105, 75], [44, 200, 45, 95]],
  wind: [[0, 130, 160, 185], [6, 70, 140, 225], [12, 55, 175, 235], [20, 60, 205, 190], [28, 120, 220, 120], [36, 240, 226, 95], [46, 250, 170, 65], [58, 238, 105, 70], [72, 205, 65, 125], [90, 165, 60, 190]],
  gust: [[0, 140, 165, 190], [10, 80, 145, 225], [25, 60, 180, 225], [40, 90, 220, 165], [60, 245, 220, 90], [80, 250, 160, 65], [100, 215, 70, 95]],
  rain: [[0.1, 150, 205, 240], [1, 90, 175, 240], [3, 65, 135, 235], [8, 75, 215, 185], [15, 240, 225, 90], [25, 248, 160, 65], [40, 225, 65, 80], [60, 155, 50, 175]],
  cloud: [[8, 236, 241, 246], [35, 205, 216, 228], [65, 158, 174, 192], [100, 92, 108, 126]],
  ua: [[4800, 40, 60, 120], [5100, 55, 105, 175], [5300, 80, 160, 200], [5450, 150, 205, 190], [5560, 225, 220, 140], [5650, 245, 175, 90], [5750, 225, 105, 80], [5850, 175, 60, 105], [6000, 120, 45, 145]],
  uaanom: [[-200, 40, 45, 140], [-120, 65, 105, 195], [-60, 120, 165, 225], [-20, 190, 215, 240], [0, 245, 245, 245], [20, 250, 215, 190], [60, 235, 160, 130], [120, 205, 95, 80], [200, 150, 35, 55]],
  jet: [[0, 228, 236, 244], [25, 180, 215, 238], [50, 120, 185, 232], [75, 70, 160, 205], [100, 110, 195, 150], [125, 245, 225, 110], [150, 250, 175, 70], [175, 238, 105, 80], [200, 180, 60, 150]],
  mslp: [[975, 130, 85, 205], [995, 65, 140, 225], [1010, 60, 185, 175], [1018, 235, 215, 105], [1026, 245, 160, 85], [1036, 195, 75, 105]],
  marine: [[0.05, 225, 240, 248], [0.5, 150, 210, 240], [1, 85, 170, 235], [2, 65, 135, 220], [3, 90, 110, 205], [4.5, 130, 85, 190], [6, 175, 70, 160], [8, 210, 60, 120]],
};
const S = { layer: 'temp', model: 'ecmwf', idx: 0, fields: {}, src: {}, box: {}, times: [], grid: null, bbox: null,
  touched: false, loading: null, pending: false, imgId: null, playing: null, ready: false, place: null, point: null };
const q = (s) => document.querySelector(s);
// lightweight in-page performance counters, readable as window.CZ_PERF (used by the perf probe)
const PERF = (window.CZ_PERF = { paints: 0, phases: {}, calls: {} });
function pt(name, t0) { const d = performance.now() - t0; PERF.phases[name] = +(((PERF.phases[name] || 0) + d).toFixed(1)); PERF.calls[name] = (PERF.calls[name] || 0) + 1; return performance.now(); }
// the layer rail floats over the right edge of the map: keep map text and markers out from under it
function railGuard() {
  const rail = q('#rail');
  const cb = map.getContainer().getBoundingClientRect();
  if (!rail) return 24;
  const r = rail.getBoundingClientRect();
  return Math.max(24, cb.right - r.left + 10);
}
const n1 = (v) => (v == null || !Number.isFinite(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1));
const n0 = (v) => (v == null || !Number.isFinite(v) ? '—' : String(Math.round(v)));
const dmy = (iso) => { const s = String(iso || ''); return s.length >= 10 ? s.slice(8, 10) + '-' + s.slice(5, 7) : '—'; };
const hm = (iso) => { const s = String(iso || ''); return s.length >= 16 ? s.slice(11, 16) : '—'; };
function ramp(name, v) {
  const st = RAMPS[name];
  if (!st || v == null || !Number.isFinite(v)) return null;
  if (v <= st[0][0]) return st[0].slice(1);
  const last = st[st.length - 1];
  if (v >= last[0]) return last.slice(1);
  for (let i = 1; i < st.length; i++) if (v <= st[i][0]) {
    const a = st[i - 1], b = st[i], t = (v - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  }
  return last.slice(1);
}
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 180 / 2));
const invMerc = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
function showErr(msg, retry) {
  const el = q('#err');
  el.hidden = false;
  el.innerHTML = '<span>' + msg + '</span>';
  if (retry) {
    const b = document.createElement('button');
    b.textContent = 'إعادة المحاولة';
    b.onclick = () => { el.hidden = true; retry(); };
    el.append(b);
  }
}
function clearErr() { const el = q('#err'); el.hidden = true; el.innerHTML = ''; }

// ---------- map ----------
const REMOTE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
function localStyle() {
  const data = (window.CZ_WORLD && window.CZ_WORLD.countries) || { type: 'FeatureCollection', features: [] };
  return { version: 8, sources: { land: { type: 'geojson', data } }, layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': '#d7e3ee' } },
    { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#fbfcfd' } },
    { id: 'coast', type: 'line', source: 'land', paint: { 'line-color': '#bccdda', 'line-width': 0.8 } },
  ] };
}
// Arabic needs the RTL text plugin: without it MapLibre draws disconnected, reversed letters.
try {
  maplibregl.setRTLTextPlugin('vendor/rtl.js', false, (err) => { if (err) console.error('rtl plugin: ' + err); });
} catch (e) { console.error('rtl plugin: ' + e); }
const map = new maplibregl.Map({ container: 'map', style: REMOTE_STYLE, center: [-6.8, 31.8], zoom: 4.6,
  attributionControl: { compact: true }, dragRotate: false, maxZoom: 11, minZoom: 1 });
map.touchZoomRotate.disableRotation();
window.MAP = map;
let localBasemap = false, ownLabels = true;
function useLocalBasemap() {
  if (localBasemap || !window.CZ_WORLD) return;
  localBasemap = true;
  S.imgId = null; S.pendingImg = false;
  map.setStyle(localStyle());
}
map.on('error', (e) => {
  (window.__maperr = window.__maperr || []).push(String((e && e.error && e.error.message) || e));
  if (!map.isStyleLoaded() && !S.ready) useLocalBasemap();
});
setTimeout(() => { if (!map.isStyleLoaded() && !S.ready) useLocalBasemap(); }, 4500);

function hideStyleLabels() {
  // Our own Arabic names replace the style's country and sea labels. For the rest we keep the
  // style's layers but ask for the Arabic name only, so the map reads in one language.
  const arabicName = ['coalesce', ['get', 'name:nonlatin'], ['get', 'name']];
  for (const l of (map.getStyle().layers || [])) {
    if (l.type !== 'symbol') continue;
    if (/country|state|continent|water|ocean|sea/i.test(l.id)) {
      try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch (e) {}
      continue;
    }
    try { map.setLayoutProperty(l.id, 'text-field', arabicName); } catch (e) {}
  }
}

// ---------- our own labels: the style's fonts carry no Arabic ----------
const OCEANS = [
  ['المحيط الأطلسي', 25, -32], ['المحيط الهادئ', 0, -150], ['المحيط الهندي', -25, 76],
  ['البحر المتوسط', 35.2, 18], ['البحر الأحمر', 20, 38.4], ['الخليج العربي', 27, 51],
  ['بحر العرب', 14, 63], ['بحر الشمال', 56, 3], ['البحر الكاريبي', 15, -75],
  ['خليج المكسيك', 25, -90], ['بحر الصين الجنوبي', 14, 114], ['المحيط الجنوبي', -55, 20],
];
const labels = [];
let lcv = null, lctx = null, lRAF = 0;
// All map text is drawn on one canvas instead of ~190 DOM markers: no per-frame
// marker transforms, Arabic shapes natively, and collisions are pure maths.
function labelCanvas() {
  if (lcv) return;
  lcv = document.createElement('canvas');
  lcv.id = 'lbl';
  lcv.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2';
  map.getContainer().appendChild(lcv);
  lctx = lcv.getContext('2d');
  sizeLabelCanvas();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { for (const L of labels) L.fk = ''; placeLabels(); });
}
function sizeLabelCanvas() {
  if (!lcv) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = map.getContainer().clientWidth, h = map.getContainer().clientHeight;
  lcv.width = Math.round(w * dpr); lcv.height = Math.round(h * dpr);
  lcv.style.width = w + 'px'; lcv.style.height = h + 'px';
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function addLabel(text, lat, lon, kind, minZ, pop) {
  const big = kind === 'big';
  const font = kind === 'ocean' ? 'italic 600 11px Tajawal, system-ui, sans-serif'
    : (big ? '800 12px Tajawal, system-ui, sans-serif' : '700 10.5px Tajawal, system-ui, sans-serif');
  const color = kind === 'ocean' ? 'rgba(30,66,96,.78)' : (big ? 'rgba(14,34,52,.9)' : 'rgba(22,44,64,.84)');
  labels.push({ text, lat, lon, minZ, pop: pop || 0, font, color, size: kind === 'ocean' ? 11 : (big ? 12 : 10.5), w: 0, fk: '' });
}
function buildLabels() {
  for (const [t, lat, lon] of OCEANS) addLabel(t, lat, lon, 'ocean', 0, 120);
  const list = (window.CZ_WORLD && window.CZ_WORLD.labels) || [];
  for (const c of list) {
    const r = c.rank || 5;
    const minZ = r <= 2 ? 0 : r <= 3 ? 2.4 : r <= 4 ? 3.6 : 5.2;
    addLabel(c.ar, c.lat, c.lon, r <= 3 ? 'big' : 'small', minZ, 100 - r);
  }
  labels.sort((a, b) => b.pop - a.pop);
}
function measureLabels() { /* widths are measured on the canvas, nothing to do here */ }
function placeLabels() { if (lRAF) return; lRAF = requestAnimationFrame(drawLabels); }
const PLACED = [];          // every rect already drawn: cards win, then names, then numbers
const HL_H = 22;
function hits(r) {
  for (const p of PLACED) if (!(r.x + r.w < p.x || p.x + p.w < r.x || r.y + r.h < p.y || p.y + p.h < r.y)) return true;
  return false;
}
// one line per marker: the name reads first, the value sits after it in small type
function hlCardW(name, val) {
  labelCanvas();
  if (!lctx) return 54;
  lctx.font = '700 11px Tajawal, system-ui, sans-serif';
  const a1 = lctx.measureText(name || '').width;
  lctx.font = '900 10px Tajawal, system-ui, sans-serif';
  const b1 = lctx.measureText(val || 'H 1029').width;
  return Math.ceil(a1 + b1 + 20);
}
function drawLabels() {
  lRAF = 0;
  const tL = performance.now();
  if (!ownLabels) return;
  labelCanvas();
  if (!lctx) return;
  const box = map.getContainer().getBoundingClientRect();
  const w = box.width, h = box.height, z = map.getZoom(), guard = railGuard();
  lctx.clearRect(0, 0, w, h);
  lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
  PLACED.length = 0;
  // pressure cards are drawn last and own their space, so they are reserved first
  if (S.layer === 'mslp') for (const c of hlPicks) {
    const pt = map.project([c.lon, c.lat]);
    const cw = hlCardW(c.name, c.type + ' ' + n0(c.v));
    PLACED.push({ x: pt.x - cw / 2 - 2, y: pt.y - HL_H / 2 - 2, w: cw + 4, h: HL_H + 4 });
  }
  for (const L of labels) {
    if (z < L.minZ) continue;
    const pt = map.project([L.lon, L.lat]);
    if (pt.x < 14 || pt.y < 12 || pt.x > w - guard - 10 || pt.y > h - 104) continue;
    if (L.fk !== L.font) { lctx.font = L.font; L.w = Math.ceil(lctx.measureText(L.text).width); L.fk = L.font; }
    const cw = L.w + 10, ch = L.size + 8;
    const cand = { x: pt.x - cw / 2, y: pt.y - ch / 2, w: cw, h: ch };
    if (hits(cand)) continue;
    PLACED.push(cand);
    lctx.font = L.font;
    lctx.lineWidth = 3; lctx.strokeStyle = 'rgba(255,255,255,.94)';
    lctx.strokeText(L.text, pt.x, pt.y);
    lctx.fillStyle = L.color;
    lctx.fillText(L.text, pt.x, pt.y);
  }
  drawValues();   // numbers yield to names and cards, and to each other
  drawHL();       // cards last: nothing is ever drawn under a card
  pt('labels', tL);
}
function drawValues() {
  if (!lctx) return;
  if (S.layer !== 'temp' && S.layer !== 'mslp' && S.layer !== 'ua' && S.layer !== 'uaanom') return;
  const f = field();
  if (!f || !S.ready) return;
  const g = f.grid;
  const sample = sampler(seriesOf(LAYERS[S.layer].field));
  if (!sample) return;
  const box = map.getContainer().getBoundingClientRect();
  const w = box.width, h = box.height, guard = railGuard();
  const z = map.getZoom();
  const step = z < 2 ? 3 : z < 3.2 ? 2 : 1;
  const dec = S.layer === 'temp' ? 1 : 0, unit = S.layer === 'temp' ? '°' : '';
  const stepUA = (S.layer === 'ua' || S.layer === 'uaanom') ? (z < 3 ? 2 : 1) : step;
  lctx.font = '700 12px Tajawal, system-ui, sans-serif';
  lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
  for (let j = 0; j < g.ny; j += stepUA) for (let i = 0; i < g.nx; i += stepUA) {
    const la = g.lat[j], lo = g.lon[i];
    const v = sample(la, lo);
    if (v == null) continue;
    const pt = map.project([lo, la]);
    if (pt.x < 26 || pt.y < 26 || pt.x > w - guard - 26 || pt.y > h - 112) continue;
    const txt = (S.layer === 'uaanom' ? (v > 0 ? '+' : '') : '') + (dec ? n1(v) : n0(v)) + unit;
    const tw = Math.ceil(lctx.measureText(txt).width) + 6;
    const cand = { x: pt.x - tw / 2, y: pt.y - 8, w: tw, h: 16 };
    if (hits(cand)) continue;
    PLACED.push(cand);
    lctx.lineWidth = 3; lctx.strokeStyle = 'rgba(6,16,26,.55)';
    lctx.strokeText(txt, pt.x, pt.y);
    lctx.fillStyle = '#fff';
    lctx.fillText(txt, pt.x, pt.y);
  }
}
let GRID_MULT = 1;   // the marine layer asks for a finer grid: its data is cheap and the ocean is thin
function gridSize(bb) {
  const span = Math.abs(bb[2] - bb[0]);
  const m = GRID_MULT;
  // Open-Meteo bills (points x models x variables)/10 against 5000 per hour:
  // these sizes keep one full map load near 110 units.
  if (span > 150) return [Math.round(18 * m), Math.round(12 * m)];
  if (span > 60) return [Math.round(14 * m), Math.round(10 * m)];
  if (span > 18) return [Math.round(12 * m), Math.round(9 * m)];
  return [Math.round(9 * m), Math.round(7 * m)];
}
const VARS = { wind_speed_10m: 'wspeed', wind_direction_10m: 'wdir', wind_gusts_10m: 'wgust',
  precipitation: 'precip', temperature_2m: 'temp', pressure_msl: 'mslp', cloud_cover: 'cloud',
  wave_height: 'wave', wave_period: 'wper', ocean_current_velocity: 'cur', ocean_current_direction: 'curdir',
  wind_speed_250hPa: 'jspeed', wind_direction_250hPa: 'jdir', geopotential_height_250hPa: 'jhgt' };
// one layer needs one or two variables: fetching the other five costs 5x the quota
// and 5x the payload for numbers nobody is looking at
const LAYER_VARS = {
  temp: ['temperature_2m'], rain: ['precipitation'],
  wind: ['wind_speed_10m', 'wind_direction_10m'], gust: ['wind_gusts_10m'],
  mslp: ['pressure_msl'], cloud: ['cloud_cover'],
  jet: ['wind_speed_250hPa', 'wind_direction_250hPa', 'geopotential_height_250hPa'],
  marine: ['wave_height', 'wave_period', 'ocean_current_velocity', 'ocean_current_direction'],
};
const TTL = 30 * 60 * 1000;
const BATCH = 40;
// Session memory only: nothing is written to the device, nothing is served from disk.
const MEM = new Map();
async function cGet(k) { return MEM.get(k) || null; }
async function cPut(k, v) { MEM.set(k, v); if (MEM.size > 40) MEM.delete(MEM.keys().next().value); }

function viewBox() {
  const b = map.getBounds();
  let w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
  if (e - w > 300) { w = -180; e = 180; }
  const padX = (e - w) * 0.12, padY = (n - s) * 0.12;
  w = Math.max(-179.9, w - padX); e = Math.min(179.9, e + padX);
  s = Math.max(-84, s - padY); n = Math.min(84, n + padY);
  return [w, s, e, n];
}
function gridFor(bb) {
  const [w, s, e, n] = bb;
  const [NX, NY] = gridSize(bb);
  const lat = [], lon = [], pts = [];
  for (let j = 0; j < NY; j++) lat.push(+(s + (n - s) * (j / (NY - 1))).toFixed(3));
  for (let i = 0; i < NX; i++) lon.push(+(w + (e - w) * (i / (NX - 1))).toFixed(3));
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) pts.push([lat[j], lon[i]]);
  return { grid: { lat, lon, nx: NX, ny: NY }, pts };
}
const boxKey = (bb) => bb.map(v => v.toFixed(1)).join(',');
const covers = (key, bb) => {
  const box = S.box[key];
  if (!box) return false;
  const [w, s, e, n] = box, [w2, s2, e2, n2] = bb;
  const inside = w2 >= w - 0.5 && e2 <= e + 0.5 && s2 >= s - 0.5 && n2 <= n + 0.5;
  // a world grid cannot answer a city view: the box has to be at most ~3x the view
  const okSpan = (e - w) <= (e2 - w2) * 2.4;
  return inside && okSpan;
};

async function fetchField(bb, key, need, layer) {
  const marine = layer === 'marine';
  const { grid, pts } = gridFor(bb);
  const vars = (need && need.length ? need : Object.keys(VARS));
  const hourly = vars.join(',');
  const up = MODEL_UP[key];
  // The chunks do not depend on each other, so they travel together: fetching them one
  // after another (with a pause between) was what kept the first paint waiting a second.
  const chunks = [];
  for (let k = 0; k < pts.length; k += BATCH) chunks.push(pts.slice(k, k + BATCH));
  const urls = chunks.map(ch => (marine
    ? 'https://marine-api.open-meteo.com/v1/marine?latitude=' + ch.map(p => p[0]).join(',')
      + '&longitude=' + ch.map(p => p[1]).join(',') + '&hourly=' + hourly
      + '&forecast_days=8&timezone=UTC'
    : 'https://api.open-meteo.com/v1/forecast?latitude=' + ch.map(p => p[0]).join(',')
      + '&longitude=' + ch.map(p => p[1]).join(',') + '&hourly=' + hourly + '&models=' + up
      + '&wind_speed_unit=ms&forecast_days=15&timezone=UTC'));
  const parts = new Array(chunks.length);
  let waits = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < urls.length) {
      const i = cursor++;
      const url = urls[i];
      let r = await fetchT(url, { cache: 'no-store' }, 14000);
      if (r.status === 429 && waits < 1) {
        waits++;
        const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
        S.quotaReset = reset || null;
        const wait = (reset || Date.now() + 30000) - Date.now() + 1500;
        if (wait > 70000) throw new Error('تجاوزنا سقف Open-Meteo المجاني حتى ' + hm(new Date(reset).toISOString()) + ' UTC');
        await new Promise(res => setTimeout(res, Math.max(4000, wait)));
        r = await fetchT(url, { cache: 'no-store' }, 14000);
      }
      if (r.status === 429) {
        const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
        S.quotaReset = reset || null;
        throw new Error('تجاوزنا سقف Open-Meteo المجاني' + (reset ? ' حتى ' + hm(new Date(reset).toISOString()) + ' UTC' : ''));
      }
      if (!r.ok) throw new Error('Open-Meteo ' + r.status);
      const j = await r.json();
      const arr = Array.isArray(j) ? j : [j];
      if (arr.length !== chunks[i].length) throw new Error('عدد النقاط ما تطابقش');
      for (const x of arr) { if (!x.hourly || !x.hourly.time) throw new Error('رد بلا معطيات'); }
      parts[i] = arr;
    }
  }
  // 4 at a time keeps us far under the 600/minute ceiling while the chunks overlap
  await Promise.all(Array.from({ length: Math.min(4, urls.length) }, worker));
  const recs = [].concat.apply([], parts);
  // 15 days on the axis: hourly for the first 3 days, then every 3rd hour, which is
  // the resolution the models actually run at further out
  const all = recs[0].hourly.time;
  const keep = [];
  for (let i = 0; i < all.length; i++) if (i <= 72 || i % 3 === 0) keep.push(i);
  const times = keep.map(i => all[i]);
  const f = { model: key, modelAr: MODEL_AR[key], upstream: up, source: 'Open-Meteo', updated: new Date().toISOString(),
    live: true, grid, times, resolution: +((grid.lat[1] - grid.lat[0]) || 0.5).toFixed(2) };
  f.have = vars.slice();
  for (const api of vars) {
    const name = VARS[api];
    if (!name) continue;
    const col = api + '_' + up;
    f[name] = keep.map(t => recs.map(x => {
      const raw = x.hourly[col] !== undefined ? x.hourly[col] : x.hourly[api];
      const v = raw ? raw[t] : null;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }));
  }
  return { data: f, times, grid, updated: f.updated, bbox: bb };
}


// Every request gets a hard timeout: a request that never answers must say so, not hang.
async function fetchT(url, opts, ms) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctl) ctl.abort(); }, ms || 12000);
  try {
    const o = Object.assign({}, opts || {});
    if (ctl) o.signal = ctl.signal;
    return await fetch(url, o);
  } catch (e) {
    if (e && (e.name === 'AbortError' || String(e).indexOf('abort') >= 0)) throw new Error('انتهت المهلة (12 ثانية) بلا جواب');
    throw new Error((e && e.message) ? e.message : 'فشل الطلب');
  } finally { clearTimeout(timer); }
}

const field = () => {
  if (S.layer === 'ua' || S.layer === 'uaanom') return (typeof UA !== 'undefined' && UA.field) ? UA.field : null;
  return S.fields[S.model] || null;
};
function seriesOf(name) { const f = field(); if (!f || !f[name]) return null; return f[name][Math.min(S.idx, f[name].length - 1)] || null; }

// The marine field must end at the real coastline, not at the edges of a grid cell:
// the country polygons the app already carries are rasterised once per raster box and
// used to punch the land out of the field.
let MASKC = null;      // the coastline mask, drawn once per zoom bucket at a fixed size
let LAND50 = null, LAND50_P = null;

// the app's own world outline is 1:110m and bulges offshore by up to half a degree, which
// leaves grey bands over the sea; the marine mask uses a 1:50m coastline instead
function ensureLand() {
  if (LAND50 || LAND50_P) return LAND50_P || Promise.resolve(LAND50);
  LAND50_P = fetchT('data/land50.json', {}, 20000).then(r => {
    if (!r.ok) throw new Error('ملف الساحل ' + r.status);
    return r.json();
  }).then(j => {
    const d = j.d, rings = [];
    let i = 0;
    while (i < d.length) {
      const n = d[i++], ring = new Array(n);
      for (let k = 0; k < n; k++) { ring[k] = [d[i++], d[i++]]; }
      rings.push(ring);
    }
    LAND50 = rings;
    MASKC = null;
    return rings;
  }).catch(e => { console.error('land50: ' + (e && e.message ? e.message : e)); LAND50 = []; return LAND50; });
  return LAND50_P;
}

// Draw the land once into a fixed 1024x1024 mercator canvas, then reuse it: every paint is a
// single drawImage, not a 28k-point path. Rebuilt only when the zoom moves by 0.5 or the raster
// needs a box the cached one does not cover.
function maskCanvas(x0, x1, yN, yS) {
  const z = map.getZoom();
  const covers = (M) => M && Math.abs(M.z - z) < 0.5
    && x0 >= M.X0 && x1 <= M.X1 && yN >= M.Y0 && yS <= M.Y1;
  if (covers(MASKC)) return MASKC;
  const b = map.getBounds();
  const w = Math.max(-180, b.getWest()), e = Math.min(180, b.getEast());
  const so = Math.max(-80, b.getSouth()), n = Math.min(84, b.getNorth());
  const padX = (e - w) * 0.9, padY = (n - so) * 0.9;
  const X0 = Math.max(-180, w - padX), X1 = Math.min(180, e + padX);
  const Y0 = merc(Math.min(85, n + padY)), Y1 = merc(Math.max(-85, so - padY));
  const SZ = 1024;
  const cv = document.createElement('canvas');
  cv.width = SZ; cv.height = SZ;
  const c2 = cv.getContext('2d');
  c2.fillStyle = '#000';
  const X = lo => (lo - X0) / (X1 - X0) * SZ;
  const Y = la => (merc(la) - Y0) / (Y1 - Y0) * SZ;
  const rings = (LAND50 && LAND50.length) ? LAND50 : null;
  if (rings) {
    for (const ring of rings) {
      c2.beginPath();
      for (let i = 0; i < ring.length; i++) {
        const px = X(ring[i][0]), py = Y(ring[i][1]);
        if (i === 0) c2.moveTo(px, py); else c2.lineTo(px, py);
      }
      c2.closePath();
      c2.fill();
    }
  } else {
    const feats = (window.CZ_WORLD && window.CZ_WORLD.countries && window.CZ_WORLD.countries.features) || [];
    for (const f of feats) {
      const g = f && f.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) {
        c2.beginPath();
        for (const ring of poly) {
          for (let i = 0; i < ring.length; i++) {
            const px = X(ring[i][0]), py = Y(ring[i][1]);
            if (i === 0) c2.moveTo(px, py); else c2.lineTo(px, py);
          }
          c2.closePath();
        }
        c2.fill('evenodd');
      }
    }
  }
  MASKC = { cv, X0, X1, Y0, Y1, z, SZ };
  return MASKC;
}

function sampler(values, lenient) {
  const f = field();
  if (!f || !values) return () => null;
  const { lat, lon, nx, ny } = f.grid;
  const lat0 = lat[0], dlat = lat[1] - lat[0], lon0 = lon[0], dlon = lon[1] - lon[0];
  return (la, lo) => {
    const fy = (la - lat0) / dlat, fx = (lo - lon0) / dlon;
    if (!(fx >= 0 && fy >= 0 && fx <= nx - 1 && fy <= ny - 1)) return null;
    const x0 = Math.min(nx - 2, Math.floor(fx)), y0 = Math.min(ny - 2, Math.floor(fy));
    const tx = fx - x0, ty = fy - y0;
    const a = values[y0 * nx + x0], b = values[y0 * nx + x0 + 1], c = values[(y0 + 1) * nx + x0], d = values[(y0 + 1) * nx + x0 + 1];
    if (a == null || b == null || c == null || d == null) {
      // a field with holes (marine data has none over land) must still read as a continuous
      // field over the water: average whatever corners are valid, weighted by distance
      if (!lenient) return null;
      let sw = 0, sv = 0;
      const w = [[a, (1 - tx) * (1 - ty)], [b, tx * (1 - ty)], [c, (1 - tx) * ty], [d, tx * ty]];
      for (const it of w) { if (it[0] != null) { sw += it[1]; sv += it[0] * it[1]; } }
      return sw > 0.02 ? sv / sw : null;
    }
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}
function idxForNow(times) {
  const now = new Date().toISOString().slice(0, 13);
  let best = 0;
  for (let i = 0; i < times.length; i++) if (String(times[i]).slice(0, 13) <= now) best = i;
  return best;
}

// ---------- painting ----------
function paint() {
  PERF.paintCalls = (PERF.paintCalls || 0) + 1;
  try { paintInner(); } catch (e) { window.__paintErr = String(e && e.stack ? e.stack : e); console.error('paint failed: ' + (e && e.stack ? e.stack : e)); }
}
function paintInner() {
  const f = field();
  if (!f || !S.ready) return;
  if (S.pendingImg) {
    // a raster update can sit unanswered for a long time on a busy map; never let that stop the paint
    if (!S.retry) S.retry = setTimeout(() => { S.retry = null; S.pendingImg = false; paint(); }, 260);
    return;
  }
  if (map.isMoving()) { S.wantPaint = true; return; }
  const now = Date.now();
  if (S.lastPaint && now - S.lastPaint < 250) return;
  // the raster is geo-referenced, so panning inside the area it already covers needs no new
  // paint at all: no pixel loop, no PNG encode. Only a real change of view or data repaints.
  const bb = map.getBounds();
  const R = S.raster;
  if (R && R.layer === S.layer && R.model === S.model && R.idx === S.idx
    && Math.abs(map.getZoom() - R.z) < 0.9
    && bb.getWest() > R.x0 + 1.5 && bb.getEast() < R.x1 - 1.5
    && bb.getSouth() > R.y1 + 1.5 && bb.getNorth() < R.y0 - 1.5) return;
  S.lastPaint = now;
  const tStart = performance.now();
  const meta = LAYERS[S.layer];
  const values = seriesOf(meta.field);
  const marine = S.layer === 'marine';
  const sample = sampler(values, marine);
  const g = f.grid;
  const south = g.lat[0], north = g.lat[g.lat.length - 1], west = g.lon[0], east = g.lon[g.lon.length - 1];
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cw = map.getContainer().clientWidth, chh = map.getContainer().clientHeight;
  // the field is smooth and the numbers now live on the screen canvas, so the raster
  // can stay small: fewer pixels to blend, same look, far less work per repaint.
  // The first paint runs at a lower cap so the map is never blank while the phone
  // encodes a megapixel PNG; the full-quality repaint follows a moment later.
  const smallFirst = !window.__firstField;
  const k = Math.min(dpr, (smallFirst ? 640 : 1024) / Math.max(1, Math.max(cw, chh)));
  const iw = Math.max(320, Math.round(cw * k));
  const ih = Math.max(320, Math.round(chh * k));
  const cv = document.createElement('canvas');
  cv.width = iw; cv.height = ih;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(iw, ih);
  const px = img.data;
  const extX = Math.max(0.4, (east - west) * 0.16), extY = Math.max(0.4, (north - south) * 0.16);
  // mercator is undefined past 85 degrees: the margin must never push the image off the projection
  const x0 = west - extX, x1 = east + extX, y0 = Math.min(85, north + extY), y1 = Math.max(-85, south - extY);
  const yN = merc(y0), yS = merc(y1);
  const fadeX = iw * (extX / (x1 - x0)), fadeY = ih * (extY / (y0 - y1));
  S.raster = { x0, x1, y0, y1, z: map.getZoom(), layer: S.layer, model: S.model, idx: S.idx };
  const fx = new Float32Array(iw), fy = new Float32Array(ih);
  for (let x = 0; x < iw; x++) fx[x] = Math.min(1, Math.min(x, iw - 1 - x) / fadeX);
  for (let y = 0; y < ih; y++) fy[y] = Math.min(1, Math.min(y, ih - 1 - y) / fadeY);
  const rows = new Float32Array(ih);
  for (let y = 0; y < ih; y++) rows[y] = invMerc(yN + ((y + 0.5) / ih) * (yS - yN));
  for (let y = 0; y < ih; y++) {
    const la = Math.max(south, Math.min(north, rows[y]));
    for (let x = 0; x < iw; x++) {
      const lo = Math.max(west, Math.min(east, x0 + ((x + 0.5) / iw) * (x1 - x0)));
      const v = sample(la, lo);
      const i = (y * iw + x) * 4;
      if (v == null) { px[i + 3] = 0; continue; }
      const vv = v * meta.scale;
      let edge = 1;
      if (meta.floor != null) {
        if (vv <= 0) { px[i + 3] = 0; continue; }
        edge = Math.min(1, vv / (meta.floor * 2.5));
      }
      const c = ramp(S.layer, vv);
      if (!c) { px[i + 3] = 0; continue; }
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
      px[i + 3] = Math.round(meta.alpha * 255 * fx[x] * fy[y] * edge);
    }
  }
  let nz = 0; for (let i = 3; i < px.length; i += 4) if (px[i]) nz++;
  S.pxCount = nz;
  ctx.putImageData(img, 0, 0);
  let tp = pt('pixels', tStart);
  // the iso step is written in display units (km/h, °C, hPa) while the field is stored raw,
  // so it has to be divided by the layer scale or the line lands where no value exists
  if (meta.iso) drawIso(ctx, iw, ih, rows, x0, x1, S.layer === 'uaanom' ? sampler(seriesOf('ua')) : sample, S.layer === 'uaanom' ? 60 : meta.iso / (meta.scale || 1));
  if (meta.dir) drawArrows(ctx, iw, ih, yN, yS, x0, x1, sample, sampler(seriesOf(meta.dir), marine));
  if (marine) {
    // punch the land out of the finished raster so the field ends on the coastline
    const M = maskCanvas(x0, x1, yN, yS);
    const sx = (x0 - M.X0) / (M.X1 - M.X0) * M.SZ;
    const sw = (x1 - x0) / (M.X1 - M.X0) * M.SZ;
    const sy = (yN - M.Y0) / (M.Y1 - M.Y0) * M.SZ;
    const sh = (yS - yN) / (M.Y1 - M.Y0) * M.SZ;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(M.cv, sx, sy, sw, sh, 0, 0, iw, ih);
    ctx.restore();
  }

  if (S.layer === 'mslp') pickHL();
  tp = pt('draw', tp);
  if (S.imgId && !map.getSource(S.imgId)) { S.imgId = null; S.pendingImg = false; }
  const coords = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const px2 = imgSrc(cv, ctx);
  tp = pt('encode', tp);
  // the style spec only accepts a string url for a new image source, so the source starts
  // blank and the first frame goes in through updateImage (which takes raw pixels)
  if (!S.imgId || !map.getSource(S.imgId)) {
    S.imgId = 'field';
    PERF.adds = (PERF.adds || 0) + 1;
    map.addSource(S.imgId, { type: 'image', url: BLANK_PNG, coordinates: coords });
    map.addLayer({ id: 'field-layer', type: 'raster', source: S.imgId, paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } });
  }
  S.pendingImg = true;
  map.getSource(S.imgId).updateImage({ url: px2, coordinates: coords });
  pt('upload', tp);
  PERF.paints++;
  // measured from the moment the page started to the moment a field is actually on screen
  if (!window.__firstField) window.__firstField = Math.round(performance.now());
  PERF.tPaint = Math.round(performance.now());
  if (smallFirst) setTimeout(() => { S.raster = null; S.lastPaint = 0; paint(); }, 300);
  placeLabels();
}
const BLANK_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// hand MapLibre the pixels instead of a PNG: encoding the raster costs ~10x more
function imgSrc(cv, ctx) {
  // this MapLibre build only accepts a string url for updateImage, so the raster travels
  // as a PNG data URL; the raster itself is kept small so that encode stays short
  return cv.toDataURL('image/png');
}
function drawIso(ctx, iw, ih, rows, west, east, sample, step) {
  const gx = 100, gy = 100;
  const vals = new Float32Array(gx * gy);
  for (let j = 0; j < gy; j++) {
    const la = rows[Math.min(ih - 1, Math.round((j / (gy - 1)) * (ih - 1)))];
    for (let i = 0; i < gx; i++) {
      const v = sample(la, west + (i / (gx - 1)) * (east - west));
      vals[j * gx + i] = v == null ? NaN : v;
    }
  }
  // a coarse model grid makes bilinear contours look angular: two light box-blur passes
  // round the corners off without moving the line
  for (let pass = 0; pass < 2; pass++) {
    const cp = new Float32Array(vals);
    for (let j = 1; j < gy - 1; j++) for (let i = 1; i < gx - 1; i++) {
      let sum = 0, cnt = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const v = vals[(j + dj) * gx + i + di];
        if (Number.isFinite(v)) { sum += v; cnt++; }
      }
      cp[j * gx + i] = cnt ? sum / cnt : NaN;
    }
    vals.set(cp);
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of vals) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!Number.isFinite(lo)) return;
  const sx = iw / (gx - 1), sy = ih / (gy - 1);
  for (let L = Math.ceil(lo / step) * step; L <= hi; L += step) {
    const segs = [];
    for (let j = 0; j < gy - 1; j++) for (let i = 0; i < gx - 1; i++) {
      const a = vals[j * gx + i], b = vals[j * gx + i + 1], c = vals[(j + 1) * gx + i], d = vals[(j + 1) * gx + i + 1];
      if (![a, b, c, d].every(Number.isFinite)) continue;
      const pts = [], ip = (v1, v2) => (L - v1) / (v2 - v1);
      if ((a - L) * (b - L) < 0) pts.push([(i + ip(a, b)) * sx, j * sy]);
      if ((b - L) * (d - L) < 0) pts.push([(i + 1) * sx, (j + ip(b, d)) * sy]);
      if ((c - L) * (d - L) < 0) pts.push([(i + ip(c, d)) * sx, (j + 1) * sy]);
      if ((a - L) * (c - L) < 0) pts.push([i * sx, (j + ip(a, c)) * sy]);
      if (pts.length === 2) segs.push(pts);
    }
    if (!segs.length) continue;
    ctx.beginPath();
    for (const [p, r] of segs) { ctx.moveTo(p[0], p[1]); ctx.lineTo(r[0], r[1]); }
    ctx.strokeStyle = 'rgba(8,16,24,.45)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
}
// Wind arrows: direction is where the wind comes from, so the arrow points where it goes.
function drawArrows(ctx, iw, ih, yN, yS, x0, x1, speed, dir) {
  const f = field();
  const g = f.grid;
  const pxPerDeg = iw / (x1 - x0);
  const stepPx = Math.max(52, 900 / g.nx);
  const gstep = Math.max(1, Math.round(stepPx / pxPerDeg / ((g.lon[1] - g.lon[0]) || 1)));
  ctx.lineCap = 'round';
  for (let j = 0; j < g.ny; j += gstep) for (let i = 0; i < g.nx; i += gstep) {
    const la = g.lat[j], lo = g.lon[i];
    const sp = speed(la, lo), dg = dir(la, lo);
    if (sp == null || dg == null || sp < 1.2) continue;
    const X = ((lo - x0) / (x1 - x0)) * iw;
    const Y = ((merc(la) - yN) / (yS - yN)) * ih;
    if (X < 16 || Y < 16 || X > iw - 16 || Y > ih - 16) continue;
    const len = 10 + Math.min(20, sp * 3.6 * 0.22) * (iw / 1000);
    const rad = ((dg + 180) * Math.PI) / 180;
    const dx = Math.sin(rad) * len, dy = -Math.cos(rad) * len;
    const draw = (color, w) => {
      ctx.strokeStyle = color; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(X - dx / 2, Y - dy / 2); ctx.lineTo(X + dx / 2, Y + dy / 2); ctx.stroke();
      const hx = X + dx / 2, hy = Y + dy / 2, a1 = rad + 2.6, a2 = rad - 2.6, hl = len * 0.32;
      ctx.beginPath();
      ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.sin(a1) * hl, hy - Math.cos(a1) * hl);
      ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.sin(a2) * hl, hy - Math.cos(a2) * hl);
      ctx.stroke();
    };
    draw('rgba(6,14,22,.55)', 3.4 * (iw / 900));
    draw('rgba(255,255,255,.95)', 1.5 * (iw / 900));
  }
}

// ---------- legend + readout ----------
function legend() {
  const meta = LAYERS[S.layer], st = RAMPS[S.layer];
  const lo = st[0][0], hi = st[st.length - 1][0];
  const css = st.map(([x, r, g, b]) => 'rgb(' + r + ',' + g + ',' + b + ') ' + Math.round(((x - lo) / (hi - lo)) * 100) + '%').join(',');
  const mid = st[Math.floor(st.length / 2)][0];
  const fmt = (v) => (S.layer === 'rain' ? (v < 1 ? String(v) : String(Math.round(v))) : String(Math.round(v)));
  q('#legend').innerHTML =
    '<div class="lg-top"><b>' + meta.ar + '</b><span dir="ltr">' + meta.unit + '</span></div>'
    + '<div class="lg-bar" style="background:linear-gradient(90deg,' + css + ')"></div>'
    + '<div class="lg-ticks" dir="ltr"><span>' + fmt(lo) + '</span><span>' + fmt(mid) + '</span><span>' + fmt(hi) + '</span></div>'
    + '<div class="lg-read">' + meta.read + '</div>'
    + (meta.ref ? '<div class="lg-src">' + meta.ref + '</div>' : '');
}
function readout() {
  const f = field(), meta = LAYERS[S.layer];
  q('#model').textContent = f ? f.modelAr : MODEL_AR[S.model];
  if (!f) { q('#value').textContent = '—'; q('#note').textContent = 'كنجيبو المعطيات…'; return; }
  const c = map.getCenter();
  let v = sampler(seriesOf(meta.field))(c.lat, c.lng);
  if (v != null) v = v * meta.scale;
  q('#value').textContent = v == null ? '—' : (meta.dec ? n1(v) : n0(v)) + ' ' + meta.unit;
  const t = f.times[Math.min(S.idx, f.times.length - 1)] || '';
  q('#when').textContent = hm(t) + ' UTC';
  q('#stamp').textContent = dmy(t) + ' · ' + hm(t);
  const prov = 'مباشر';
  q('#note').textContent = prov + ' · تحديث ' + hm(f.updated) + ' UTC · ' + f.modelAr
    + ' · شبكة ' + f.grid.nx + '×' + f.grid.ny + ' · ' + f.resolution + '°' + (localBasemap ? ' · خريطة محلية' : '');
  legend();
  const rail = q('#rail');
  let d = 2.4;
  if (v != null) {
    if (S.layer === 'wind' || S.layer === 'gust') d = 2.6 - Math.min(1, v / 90) * 1.9;
    else if (S.layer === 'rain') d = 1.9 - Math.min(1, v / 12) * 1.35;
    else if (S.layer === 'cloud') d = 6.2 - Math.min(1, v / 100) * 4.0;
    else if (S.layer === 'mslp') d = 4.2 - Math.min(1, Math.abs(v - 1013) / 30) * 2.2;
    else d = 3.6 - Math.min(1, Math.abs(v - 20) / 35) * 1.8;
  }
  rail.style.setProperty('--d', Math.max(0.55, d).toFixed(2) + 's');
}

// ---------- loading ----------
function apply(res, key) {
  PERF.tApply = Math.round(performance.now());
  S.raster = null;   // new numbers for the same box must repaint, not be skipped as 'already covered'
  S.fields[key] = res.data;
  S.box[key] = res.bbox;
  S.src[key] = 'live';
  if (key === S.model) {
    if (!S.touched) S.idx = idxForNow(res.times);
    S.idx = Math.min(S.idx, res.times.length - 1);
    q('#slider').max = String(res.times.length - 1);
    q('#slider').value = String(S.idx);
    paint(); readout(); setTimeout(() => { if (key === S.model) paint(); }, 350);
  }
}
async function load(force, key) {
  key = key || S.model;
  if (S.loading) { S.pending = key; return S.loading; }
  let bb = viewBox();
  // the marine API rejects the polar south (a -84 grid returns 400), so the marine raster
  // covers the oceans it actually serves instead of failing the whole layer
  if (S.layer === 'marine') bb = [bb[0], Math.max(bb[1], -70), bb[2], Math.min(bb[3], 80)];
  GRID_MULT = 1;   // the coastline mask does the clipping now, so the marine data can stay coarse
  if (S.layer === 'marine') { try { await ensureLand(); } catch (e) {} }
  const have = (S.fields[key] && S.fields[key].have) || [];
  const missing = (LAYER_VARS[S.layer] || Object.keys(VARS)).some(v => have.indexOf(v) < 0);
  if (!force && S.fields[key] && covers(key, bb) && !missing) { if (key === S.model) { paint(); readout(); } return; }
  const need = LAYER_VARS[S.layer] || Object.keys(VARS);
  const ck = 'live|' + key + '|' + need.join('+') + '|' + boxKey(bb);
  S.loading = (async () => {
    const hit = await cGet(ck);
    if (hit && Date.now() - hit.at < TTL && !force) { apply(hit, key); return; }
    try {
      const res = await fetchField(bb, key, need, S.layer);
      res.at = Date.now();
      await cPut(ck, res);
      apply(res, key);
      if (key === S.model) clearErr();
    } catch (e) {
      console.error('field error: ' + (e && e.stack ? e.stack : e));
      if (hit) {
        apply(hit, key);
        showErr('تعذر تحديث ' + MODEL_AR[key] + ' الآن (' + e.message + ') — آخر قراءة فهاد الجلسة من ' + hm(hit.updated) + ' UTC');
      } else if (S.fields[key]) {
        showErr('تعذر تحديث ' + MODEL_AR[key] + ' الآن (' + e.message + ') — الخريطة كتبين آخر قراءة وصلات', () => load(true, key));
      } else {
        showErr('تعذر تحميل المعطيات من Open-Meteo: ' + e.message + '. تحقق من اتصال الإنترنت.', () => load(true, key));
      }
    }
  })().finally(() => {
    S.loading = null;
    if (S.pending) { const nk = S.pending; S.pending = null; setTimeout(() => load(false, nk), 400); }
  });
  return S.loading;
}

// ---------- controls ----------
async function setLayer(name) {
  if (!LAYERS[name]) return;
  S.layer = name;
  document.querySelectorAll('#rail button').forEach(b => {
    const on = b.dataset.layer === name;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  legend(); paint(); readout();
  if ((name === 'ua' || name === 'uaanom') && typeof ensureUA === 'function' && !UA.field) ensureUA();
  else if (LAYER_VARS[name] && typeof load === 'function') load(false, S.model);
}
function setModel(key) {
  S.model = key;
  document.querySelectorAll('#chips button').forEach(b => {
    const on = b.dataset.model === key;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const f = S.fields[key];
  if (f) {
    if (!S.touched) S.idx = idxForNow(f.times);
    S.idx = Math.min(S.idx, f.times.length - 1);
    q('#slider').max = String(f.times.length - 1);
    q('#slider').value = String(S.idx);
    paint(); readout();
  } else {
    q('#note').textContent = 'كنجيبو ' + MODEL_AR[key] + '…';
    paint(); readout();
  }
  if (S.layer === 'ua' || S.layer === 'uaanom') ensureUA(true);
  else if (!covers(key, viewBox())) load(false, key);
}
function setTime(i) {
  const f = field();
  if (!f) return;
  S.touched = true;
  S.idx = Math.max(0, Math.min(i, f.times.length - 1));
  q('#slider').value = String(S.idx);
  paint(); readout();
}

let booted = false;
// The numbers come from Open-Meteo, not from the basemap: start the fetch the moment the
// script runs instead of waiting for the style and tiles to finish (that wait was ~1 s).
try { load(false).catch(() => {}); } catch (e) { console.error('early load: ' + e); }
async function boot() {
  if (booted) return;
  booted = true;
  S.ready = true;
  PERF.tBoot = Math.round(performance.now());
  hideStyleLabels();
  if (ownLabels && !labels.length) { buildLabels(); measureLabels(); }
  placeLabels();
  legend();
  // the field data never depended on the basemap: if the early fetch already landed, this
  // is instant; if it failed, fetch now for real
  if (!S.fields[S.model]) await load(true); else await load(false);
  paint(); readout(); placeLabels();
}
map.on('load', boot);
map.on('styledata', () => {
  if (!S.ready || !field()) return;
  if (S.imgId && map.getSource(S.imgId)) return;
  setTimeout(() => paint(), 80);
});
map.on('style.load', () => {
  PERF.tStyleLoad = Math.round(performance.now());
  hideStyleLabels();
  // the style is parsed here; 'load' would wait for every tile to finish rendering, which
  // is what held the first field back by two and a half seconds
  boot();
  if (localBasemap) {
    // setStyle drops every source and layer we added, the field raster included: rebuild it
    S.imgId = null; S.pendingImg = false;
    boot();
    paint(); placeLabels();
  }
});
function clearPending() {
  S.pendingImg = false;
  if (S.wantPaint) { S.wantPaint = false; paint(); }
}
map.on('sourcedata', (e) => { if (e.sourceId === 'field' && e.isSourceLoaded) clearPending(); });
map.on('idle', () => clearPending());
let moveTimer = null;
map.on('move', placeLabels);
window.addEventListener('resize', () => { sizeLabelCanvas(); placeLabels(); });
map.on('moveend', () => {
  placeLabels(); readout();
  clearTimeout(moveTimer);
  moveTimer = setTimeout(() => { paint(); if (!covers(S.model, viewBox())) load(false); }, 420);
});

// ---------- search: any city on earth ----------
function sheetOpen(id) { const s = q(id); s.classList.add('on'); s.setAttribute('aria-hidden', 'false'); return s; }
function sheetClose(id) { const s = q(id); s.classList.remove('on'); s.setAttribute('aria-hidden', 'true'); }
function head(title, extra) {
  return '<div class="pt-h"><b>' + title + '</b>' + (extra || '') + '<button class="pt-x" aria-label="سد">×</button></div>';
}
function bindClose(sheet) { const x = sheet.querySelector('.pt-x'); if (x) x.onclick = () => sheet.classList.remove('on'); }

async function openSearch() {
  const sheet = sheetOpen('#search');
  sheet.innerHTML = head('ابحث عن مدينة') + '<input class="ct-search" id="sq" placeholder="مثال: باريس، القاهرة، طوكيو" autocomplete="off">'
    + '<div id="sres" class="sres"></div><div class="pt-foot">البحث من Open-Meteo Geocoding، ويشمل مدن العالم كله.</div>';
  bindClose(sheet);
  const input = sheet.querySelector('#sq');
  const out = sheet.querySelector('#sres');
  let timer = null;
  const run = async () => {
    const term = input.value.trim();
    if (term.length < 2) { out.innerHTML = ''; return; }
    out.innerHTML = '<div class="pt-load">كنقلبو…</div>';
    try {
      const list = await geocode(term);
      if (!list.length) { out.innerHTML = '<div class="pt-load">ما لقيناش مدينة بهاد الاسم</div>'; return; }
      out.innerHTML = '';
      for (const c of list) {
        const b = document.createElement('button');
        b.className = 'srow';
        b.innerHTML = '<b>' + c.name + '</b><span>' + [c.admin, c.country].filter(Boolean).join(' · ') + '</span>'
          + '<i dir="ltr">' + c.lat.toFixed(2) + ', ' + c.lon.toFixed(2) + '</i>';
        b.onclick = () => {
          sheetClose('#search');
          map.flyTo({ center: [c.lon, c.lat], zoom: 6.6, duration: 900 });
          S.place = c;
          setTimeout(() => { placeLabels(); openPoint({ lat: c.lat, lng: c.lon, name: c.name, country: c.country }); }, 950);
        };
        out.append(b);
      }
    } catch (e) { out.innerHTML = '<div class="pt-load">تعذر البحث: ' + e.message + '</div>'; }
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 320); };
  input.focus();
}

// ---------- guide ----------
function openGuide() {
  const s = sheetOpen('#guide');
  s.innerHTML = head('كيفاش تقرا هاد التطبيق')
    + '<ol class="guide">'
    + '<li><b>اختار الطبقة</b> من الشريط على اليمين: حرارة، مطر، رياح، هبات، ضغط، سحاب. الطبقة النشيطة بوحدها كتترسم فوق الخريطة، وكل واحدة عندها مقياس بالألوان ووحدة القياس تحت.</li>'
    + '<li><b>اختار النموذج</b>: ECMWF أو GFS أو ICON. كل واحد كيحسب بوحدو، والتطبيق ما كيخلطش بيناتهم. إلا بغيت تقارن، بدل النموذج وشوف واش الطبقة كتبدل.</li>'
    + '<li><b>حرّك الوقت</b> بالمنزلق أو بزر التشغيل: كل خطوة ساعة، ومجموع الخطوات 48 ساعة. الساعة المكتوبة هي توقيت UTC.</li>'
    + '<li><b>قرّب على المدينة</b>: اضغط على الخريطة في أي بلاصة، أولا ابحث على مدينة. كتطلع لك قراءة فيها أرقام 3 نماذج فنفس النقطة.</li>'
    + '<li><b>شوف الفرق بين النماذج</b>: إلا كان الفرق صغير، التوقع قوي. إلا كان كبير، الثقة ضعيفة، والقراءة كتقول ليك بشحال.</li>'
    + '<li><b>افتح «التحليل»</b>: فيه جدول 3 نماذج لثلاثة أيام، ونسب السيناريوهات من 51 عضو من الـensemble، وتحليل مكتوب بالأرقام.</li>'
    + '<li><b>شك فالرقم؟</b> كل جدول فيه المصدر ووقت التحديث. إلا كانت القراءة محفوظة ماشي مباشرة، السطر كيقولها ليك.</li>'
    + '</ol>'
    + '<div class="pt-foot">مثال حقيقي: باريس، نهار الخميس. ECMWF كيعطي 18 مم، GFS كيعطي 6 مم — الفرق 12 مم، يعني الثقة في المطر ضعيفة. هاد الجملة كتبنى من الأرقام اللي كتكون فالتطبيق، ماشي من كلام عام.</div>';
  bindClose(s);
}

// ---------- point reading: one request, all models, seven days ----------
const POINT_VARS = ['temperature_2m', 'apparent_temperature', 'dew_point_2m', 'relative_humidity_2m',
  'pressure_msl', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'cloud_cover', 'precipitation', 'cape'];
const pointCache = {};
async function readPoint(lat, lon) {
  const key = lat.toFixed(2) + ',' + lon.toFixed(2);
  if (pointCache[key] && Date.now() - pointCache[key].at < TTL) return pointCache[key];
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(4) + '&longitude=' + lon.toFixed(4)
    + '&hourly=' + POINT_VARS.join(',') + '&models=' + MODELS.map(m => m[2]).join(',')
    + '&wind_speed_unit=ms&forecast_days=7&timezone=auto';
  const r = await fetchT(url, { cache: 'no-store' }, 14000);
  if (!r.ok) throw new Error('Open-Meteo ' + r.status);
  const j = await r.json();
  const out = { at: Date.now(), raw: j, tz: j.timezone || 'UTC', utcOffset: j.utc_offset_seconds || 0,
    elev: j.elevation, lat: j.latitude, lon: j.longitude, perModel: {} };
  const h = j.hourly, times = h.time;
  for (const [k, , up] of MODELS) {
    const col = (v) => {
      const a = h[v + '_' + up] !== undefined ? h[v + '_' + up] : h[v];
      return a || null;
    };
    const temp = col('temperature_2m'), app = col('apparent_temperature'), rain = col('precipitation');
    const wind = col('wind_speed_10m'), gust = col('wind_gusts_10m'), cloud = col('cloud_cover');
    const rh = col('relative_humidity_2m'), mslp = col('pressure_msl'), cape = col('cape');
    if (!temp) continue;
    const days = {};
    for (let i = 0; i < times.length; i++) {
      const d = times[i].slice(0, 10);
      const day = days[d] || (days[d] = { d, tmax: null, tmin: null, amax: null, rain: 0, wmax: 0, gmax: 0, cloud: [], rh: [], cape: null, hours: 0 });
      const t = temp[i];
      if (t != null) { day.tmax = day.tmax == null ? t : Math.max(day.tmax, t); day.tmin = day.tmin == null ? t : Math.min(day.tmin, t); }
      if (app && app[i] != null) day.amax = day.amax == null ? app[i] : Math.max(day.amax, app[i]);
      if (rain && rain[i] != null) day.rain += rain[i];
      if (wind && wind[i] != null) day.wmax = Math.max(day.wmax, wind[i] * 3.6);
      if (gust && gust[i] != null) day.gmax = Math.max(day.gmax, gust[i] * 3.6);
      if (cloud && cloud[i] != null) day.cloud.push(cloud[i]);
      if (rh && rh[i] != null) day.rh.push(rh[i]);
      if (cape && cape[i] != null) day.cape = day.cape == null ? cape[i] : Math.max(day.cape, cape[i]);
      day.hours++;
    }
    const list = Object.values(days).map(x => ({ ...x, cloud: x.cloud.length ? x.cloud.reduce((a, b) => a + b, 0) / x.cloud.length : null,
      rh: x.rh.length ? x.rh.reduce((a, b) => a + b, 0) / x.rh.length : null }));
    out.perModel[k] = { updated: new Date().toISOString(), days: list, now: { temp: temp[0], app: app ? app[0] : null, wind: wind ? wind[0] : null,
      dir: col('wind_direction_10m') ? col('wind_direction_10m')[0] : null, mslp: mslp ? mslp[0] : null,
      rh: rh ? rh[0] : null, cloud: cloud ? cloud[0] : null, cape: cape ? cape[0] : null } };
  }
  out.times = times;
  pointCache[key] = out;
  return out;
}
const dirAr = (d) => {
  if (d == null) return '—';
  const names = ['شمالية', 'شمالية شرقية', 'شرقية', 'جنوبية شرقية', 'جنوبية', 'جنوبية غربية', 'غربية', 'شمالية غربية'];
  return names[Math.round(((d % 360) / 45)) % 8];
};
function sheetTable(days, keys) {
  const head = '<tr><th>اليوم</th>' + keys.map(k => '<th>' + MODEL_AR[k] + '</th>').join('') + '</tr>';
  const rows = days.map((d, i) => '<tr><td>' + (i === 0 ? 'اليوم ' : i === 1 ? 'غداً ' : '') + '<bdi dir="ltr">' + dmy(d.d) + '</bdi></td>'
    + keys.map(k => {
      const x = d.per[k];
      return '<td><bdi dir="ltr">' + (x ? n1(x.tmax) + '° / ' + n1(x.tmin) + '° · ' + n1(x.rain) + ' مم' : '—') + '</bdi></td>';
    }).join('') + '</tr>').join('');
  return '<table class="pt-tab">' + head + rows + '</table>';
}
async function openPoint(ll) {
  const sheet = sheetOpen('#point');
  const label = ll.name ? ll.name : 'نقطة ' + ll.lat.toFixed(2) + ', ' + ll.lng.toFixed(2);
  sheet.innerHTML = head('قراءة النقطة') + '<div class="pt-where">' + label + (ll.country ? ' · ' + ll.country : '') + '</div>'
    + '<div class="pt-load">كنقراو 8 نماذج فهاد النقطة…</div>';
  bindClose(sheet);
  let d;
  try { d = await readPoint(ll.lat, ll.lng); }
  catch (e) { sheet.innerHTML = head('قراءة النقطة') + '<div class="pt-where">' + label + '</div><div class="pt-load">تعذر التحميل: ' + e.message + '</div>'; bindClose(sheet); return; }
  const keys = MODELS.map(m => m[0]).filter(k => d.perModel[k]);
  const now = d.perModel[S.model] || d.perModel[keys[0]];
  const tzName = d.tz;
  const out = [];
  out.push(head('قراءة النقطة', '<span class="pt-c">' + label + '</span>'));
  out.push('<div class="pt-big"><bdi class="bigv" dir="ltr">' + n1(now.now.temp) + ' °C</bdi><span>الآن · الإحساس <bdi dir="ltr">' + n1(now.now.app) + ' °C</bdi></span></div>');
  const t0 = now.days[0];
  out.push('<div class="pt-two"><div><bdi dir="ltr">' + n1(t0.tmax) + ' °C</bdi><span>القصوى اليوم</span></div><div><bdi dir="ltr">' + n1(t0.tmin) + ' °C</bdi><span>الدنيا اليوم</span></div>'
    + '<div><bdi dir="ltr">' + n1(now.now.wind == null ? null : now.now.wind * 3.6) + ' كم/س</bdi><span>الريح ' + dirAr(now.now.dir) + '</span></div>'
    + '<div><bdi dir="ltr">' + n1(now.now.rh) + ' %</bdi><span>الرطوبة</span></div></div>');
  out.push('<div class="pt-when">النموذج النشيط: ' + MODEL_AR[S.model] + ' · توقيت ' + tzName + ' · ارتفاع ' + n0(d.elev) + ' م</div>');
  // model comparison for the next three days
  const days = [];
  for (let i = 0; i < 3; i++) {
    const row = { d: (now.days[i] || {}).d || '', per: {} };
    for (const k of keys) row.per[k] = d.perModel[k].days[i];
    days.push(row);
  }
  out.push('<div class="wg-h">ثلاثة أيام، ثلاثة نماذج: القصوى/الدنيا والمطر</div>');
  out.push(sheetTable(days, ['ecmwf', 'gfs', 'icon'].filter(k => keys.includes(k))));
  const spread = (i, f) => {
    const vals = ['ecmwf', 'gfs', 'icon'].filter(k => keys.includes(k) && d.perModel[k].days[i]).map(k => d.perModel[k].days[i][f]).filter(v => v != null);
    return vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : null;
  };
  const sp = [0, 1, 2].map(i => spread(i, 'rain')).filter(v => v != null);
  const st = [0, 1, 2].map(i => spread(i, 'tmax')).filter(v => v != null);
  if (sp.length) out.push('<div class="pt-note">فرق المطر بين ECMWF وGFS وICON: ' + sp.map(v => n1(v) + ' مم').join(' · ') + '. فرق الحرارة القصوى: ' + st.map(v => n1(v) + '°').join(' · ') + '.</div>');
  const full = [];
  for (const k of keys) {
    const m = d.perModel[k], dd = m.days[0];
    full.push('<tr><td>' + MODEL_AR[k] + '</td><td><bdi dir="ltr">' + n1(dd.tmax) + '° / ' + n1(dd.tmin) + '°</bdi></td><td><bdi dir="ltr">' + n1(dd.rain) + ' مم</bdi></td><td><bdi dir="ltr">' + n1(dd.wmax) + '</bdi></td><td><bdi dir="ltr">' + n0(dd.cloud) + '%</bdi></td></tr>');
  }
  out.push('<div class="wg-h">كل النماذج اليوم</div><table class="pt-tab"><tr><th>النموذج</th><th>قصوى/دنيا</th><th>مطر</th><th>ريح</th><th>سحاب</th></tr>' + full.join('') + '</table>');
  if (S.layer === 'jet') {
    try {
      const j = await jetPoint(ll.lat, ll.lng, S.model);
      out.push('<div class="wg-h">التيار النفاث فوق هاد النقطة · 250 هكتوباسكال</div>'
        + '<div class="pt-two"><div><bdi dir="ltr">' + n0(j.speed) + ' كم/س</bdi><span>السرعة</span></div>'
        + '<div><bdi dir="ltr">' + n0(j.dir) + '°</bdi><span>' + dirAr(j.dir) + '</span></div>'
        + '<div><bdi dir="ltr">' + n0(j.hgt) + ' م</bdi><span>ارتفاع السطح</span></div>'
        + '<div><bdi dir="ltr">' + hm(j.time) + '</bdi><span>UTC</span></div></div>'
        + '<div class="pt-note">قراءة للحالة الحالية عند 250 هكتوباسكال، ماشي تنبؤ. المصدر: Open-Meteo · ' + MODEL_AR[S.model] + '.</div>');
    } catch (e) {
      out.push('<div class="wg-h">التيار النفاث</div><div class="pt-note">تعذر تحميل قراءة 250 هكتوباسكال: ' + e.message + '</div>');
    }
  }
  out.push('<div class="pt-foot">المصدر: Open-Meteo (ECMWF IFS، NOAA GFS، DWD ICON، Météo-France، UKMO، JMA، GEM، CMA). القيمة عند النقطة هي أقرب خلية فالنموذج، ماشي محطة أرضية. وقت التحديث ' + hm(new Date().toISOString()) + ' UTC.</div>');
  sheet.innerHTML = out.join('');
  bindClose(sheet);
}

// ---------- moving wind particles ----------
let pcv = null, pctx = null, parts = [], pRAF = null, pPrev = 0, pIdle = 0, pMap = null;
function particleCanvas() {
  if (pcv) return;
  pcv = document.createElement('canvas');
  pcv.id = 'ptcl';
  document.body.append(pcv);
  pctx = pcv.getContext('2d');
  resizeParticles();
}
function resizeParticles() {
  if (!pcv) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = map.getContainer().clientWidth, h = map.getContainer().clientHeight;
  pcv.width = Math.round(w * dpr); pcv.height = Math.round(h * dpr);
  pcv.style.width = w + 'px'; pcv.style.height = h + 'px';
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  parts = [];
}
function seedParticles() {
  const w = map.getContainer().clientWidth, h = map.getContainer().clientHeight;
  const n = Math.round(Math.min(1500, Math.max(600, (w * h) / 380)));
  parts = new Array(n);
  for (let i = 0; i < n; i++) parts[i] = { x: Math.random() * w, y: Math.random() * h, age: Math.random() * 90, life: 60 + Math.random() * 90 };
  const b = map.getBounds();
  pMap = { w, h, wLon: b.getWest(), eLon: b.getEast(), yN: merc(Math.min(84, b.getNorth())), yS: merc(Math.max(-84, b.getSouth())) };
}
function windAt(spS, dgS, la, lo) {
  const sp = spS(la, lo);
  const dg = dgS(la, lo);
  if (sp == null || dg == null) return null;
  return { u: -sp * Math.sin((dg * Math.PI) / 180), v: -sp * Math.cos((dg * Math.PI) / 180) };
}
function particleFrame(ts) {
  pRAF = null;
  if (!pctx || !pMap || !field()) return;
  const dt = Math.min(0.05, (ts - pPrev) / 1000 || 0.016);
  pPrev = ts;
  const { w, h, wLon, eLon, yN, yS } = pMap;
  const K = 28000;  // visual exaggeration: particles show the flow, they are not a trajectory model
  pctx.globalCompositeOperation = 'destination-in';
  pctx.fillStyle = 'rgba(0,0,0,0.92)';
  pctx.fillRect(0, 0, w, h);
  pctx.globalCompositeOperation = 'source-over';
  pctx.lineWidth = 1.35;
  pctx.strokeStyle = 'rgba(255,255,255,0.95)';
  pctx.beginPath();
  const spS = sampler(seriesOf('wspeed')), dgS = sampler(seriesOf('wdir'));
  if (!spS || !dgS) return;
  for (const p of parts) {
    const la = invMerc(yN + (p.y / h) * (yS - yN));
    const lo = wLon + (p.x / w) * (eLon - wLon);
    const wv = windAt(spS, dgS, la, lo);
    p.age++;
    if (!wv || p.age > p.life || p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) {
      p.x = Math.random() * w; p.y = Math.random() * h; p.age = 0; p.life = 60 + Math.random() * 90;
      continue;
    }
    const dLon = (wv.u * dt * K) / (111320 * Math.max(0.2, Math.cos((la * Math.PI) / 180)));
    const dLat = (wv.v * dt * K) / 110540;
    const nx = p.x + (dLon / (eLon - wLon)) * w;
    const ny = p.y - ((merc(la + dLat) - merc(la)) / (yS - yN)) * h;
    pctx.moveTo(p.x, p.y);
    pctx.lineTo(nx, ny);
    PERF.segSum = (PERF.segSum || 0) + Math.abs(nx - p.x) + Math.abs(ny - p.y);
    PERF.segN = (PERF.segN || 0) + 1;
    p.x = nx; p.y = ny;
  }
  pctx.stroke();
  PERF.frames = (PERF.frames || 0) + 1;
  PERF.parts = parts.length;
  pIdle++;
  if (pIdle < 60 * 12) pRAF = requestAnimationFrame(particleFrame);
}
function startParticles() {
  particleCanvas();
  if (S.layer !== 'wind' && S.layer !== 'gust') { stopParticles(); return; }
  if (pRAF) return;
  if (!parts.length) seedParticles();
  pIdle = 0; pPrev = performance.now();
  pRAF = requestAnimationFrame(particleFrame);
}
function stopParticles() { if (pRAF) cancelAnimationFrame(pRAF); pRAF = null; }
function wakeParticles() { pIdle = 0; if (!pRAF && (S.layer === 'wind' || S.layer === 'gust') && !document.hidden) { pPrev = performance.now(); pRAF = requestAnimationFrame(particleFrame); } }

// ---------- pressure systems: H / L with their real names ----------
const SYSTEMS = [
  // --- highs: the subtropical ridges and the continental winter highs ---
  { ar: 'المرتفع الأزوري', type: 'H', box: [-45, 22, -8, 44] },
  { ar: 'المرتفع الصحراوي', type: 'H', box: [-18, 12, 35, 36] },
  { ar: 'المرتفع السيبيري', type: 'H', box: [55, 42, 140, 68] },
  { ar: 'المرتفع الهاوايي', type: 'H', box: [160, 22, -135, 48] },
  { ar: 'المرتفع الجنوب أطلسي', type: 'H', box: [-40, -38, 10, -14] },
  { ar: 'المرتفع الجنوب هادي', type: 'H', box: [-130, -45, -70, -20] },
  { ar: 'المرتفع الهندي الجنوبي', type: 'H', box: [30, -45, 100, -20] },
  { ar: 'المرتفع الأسترالي', type: 'H', box: [110, -40, 160, -18] },
  // --- lows: the subpolar troughs and the regional thermal lows ---
  { ar: 'منخفض أيسلندا', type: 'L', box: [-50, 52, -5, 72] },
  { ar: 'منخفض ألوشيان', type: 'L', box: [160, 45, -150, 62] },
  { ar: 'منخفض خليج جنوى', type: 'L', box: [5, 40, 20, 48] },
  { ar: 'منخفض البحر المتوسط', type: 'L', box: [-5, 30, 40, 46] },
  { ar: 'منخفض البحر الأحمر', type: 'L', box: [30, 12, 45, 30] },
  { ar: 'منخفض السودان الحراري', type: 'L', box: [10, 5, 40, 20] },
];
let hlPicks = [];
function clearHL() { hlPicks = []; placeLabels(); }
// Every high and low gets a name taken from where its centre actually sits: a curated
// system box first, then the country underneath, then the nearest named sea or ocean.
function hlName(type, la, lo) {
  const pre = type === 'H' ? 'مرتفع ' : 'منخفض ';
  for (const s2 of SYSTEMS) {
    if (s2.type !== type) continue;
    const [w2, s2a, e2, n2] = s2.box;
    const inLon = e2 >= w2 ? (lo >= w2 && lo <= e2) : (lo >= w2 || lo <= e2);  // a box may cross the dateline
    if (inLon && la >= s2a && la <= n2) return s2.ar;
  }
  let bn = null, bd = 1e9;
  for (const oc of OCEANS) {
    const d = Math.hypot(oc[1] - la, (oc[2] - lo) * Math.cos((la * Math.PI) / 180));
    if (d < bd) { bd = d; bn = oc[0]; }
  }
  let bc = null, bcd = 1e9;
  for (const c2 of ((window.CZ_WORLD && window.CZ_WORLD.labels) || [])) {
    if (!c2.ar || c2.ar.length > 16) continue;
    const d = Math.hypot(c2.lat - la, (c2.lon - lo) * Math.cos((la * Math.PI) / 180));
    if (d < bcd) { bcd = d; bc = c2.ar; }
  }
  if (bc && bcd < bd) return pre + 'فوق ' + bc;
  return pre + bn;
}
function pickHL() {
  hlPicks = [];
  const f = field();
  if (!f || S.layer !== 'mslp') { placeLabels(); return; }
  const vals = seriesOf('mslp');
  if (!vals) { placeLabels(); return; }
  const g = f.grid, nx = g.nx, ny = g.ny;
  const idx = (j, i) => vals[j * nx + i];
  const found = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = idx(j, i);
    if (v == null) continue;
    let isMax = true, isMin = true, seen = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!dj && !di) continue;
      const jj = j + dj, ii = i + di;
      if (jj < 0 || ii < 0 || jj >= ny || ii >= nx) continue;
      const n = idx(jj, ii);
      if (n == null) continue;
      seen++;
      if (n > v) isMax = false;
      if (n < v) isMin = false;
    }
    if (seen < 3) continue;
    if (isMax && v >= 1015) found.push({ j, i, v, type: 'H' });
    else if (isMin && v <= 1008) found.push({ j, i, v, type: 'L' });
  }
  found.sort((a, b) => Math.abs(b.v - 1013) - Math.abs(a.v - 1013));
  const box = map.getContainer().getBoundingClientRect();
  const guard = railGuard();
  const taken = [], picked = [];
  for (const c of found) {
    if (picked.length >= 6) break;
    if (picked.some(k => Math.hypot(k.j - c.j, k.i - c.i) < 2.5)) continue;
    const lo = g.lon[c.i], la = g.lat[c.j];
    const pt = map.project([lo, la]);
    const full = hlName(c.type, la, lo);
    const cands = [full, full.replace('فوق ', '')];
    let name = null, cw = 0;
    for (const nm of cands) {
      const w2 = hlCardW(nm, c.type + ' ' + n0(c.v));
      if (pt.x - w2 / 2 >= 8 && pt.x + w2 / 2 <= box.width - guard - 8 && pt.y >= 60 && pt.y <= box.height - 122) { name = nm; cw = w2; break; }
    }
    if (!name) continue;   // no room for a card at this centre: skip it rather than show a nameless one
    const chh = HL_H;
    const cand = { x: pt.x - cw / 2, y: pt.y - chh / 2, w: cw, h: chh };
    if (taken.some(t => !(cand.x + cand.w < t.x || t.x + t.w < cand.x || cand.y + cand.h < t.y || t.y + t.h < cand.y))) continue;
    taken.push(cand);
    picked.push({ type: c.type, v: c.v, lon: lo, lat: la, name });
  }
  hlPicks = picked;
  placeLabels();
}
function drawHL() {
  if (!lctx || !hlPicks.length || S.layer !== 'mslp') return;
  lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
  for (const c of hlPicks) {
    const pt = map.project([c.lon, c.lat]);
    const nm = c.name || '';
    const val = c.type + ' ' + n0(c.v);
    const cw = hlCardW(nm, val), chh = HL_H;
    const x = pt.x - cw / 2, y = pt.y - chh / 2;
    lctx.beginPath();
    if (lctx.roundRect) lctx.roundRect(x, y, cw, chh, 8); else lctx.rect(x, y, cw, chh);
    lctx.fillStyle = 'rgba(255,255,255,.94)'; lctx.fill();
    lctx.strokeStyle = 'rgba(10,20,30,.16)'; lctx.lineWidth = 1; lctx.stroke();
    const my = y + chh / 2;
    lctx.textAlign = 'left';
    lctx.font = '700 11px Tajawal, system-ui, sans-serif';
    lctx.fillStyle = 'rgba(16,32,48,.96)';
    lctx.fillText(nm, x + 7, my);
    const nw = lctx.measureText(nm).width;
    lctx.font = '900 10px Tajawal, system-ui, sans-serif';
    lctx.fillStyle = c.type === 'H' ? '#9d1f1f' : '#123f8a';
    lctx.fillText(val, x + 7 + nw + 5, my + 0.5);
    lctx.textAlign = 'center';
  }
}


// ---------- the jet stream at 250 hPa ----------
// The jet is the fast upper-level wind band that steers fronts and troughs. It is read
// here at 250 hPa (~10,600 m) from the same free Open-Meteo API as the rest of the map:
// wind_speed_250hPa and wind_direction_250hPa, plus the height of that surface.
const JET = { lat0: 20, lat1: 45, lon0: -20, lon1: 10, nx: 13, ny: 9 };
const JET_TTL = 30 * 60 * 1000;
const JET_VARS = ['wind_speed_250hPa', 'wind_direction_250hPa', 'geopotential_height_250hPa'];
function jetGrid() {
  const pts = [];
  for (let j = 0; j < JET.ny; j++) for (let i = 0; i < JET.nx; i++)
    pts.push([+(JET.lat0 + (JET.lat1 - JET.lat0) * (j / (JET.ny - 1))).toFixed(2),
      +(JET.lon0 + (JET.lon1 - JET.lon0) * (i / (JET.nx - 1))).toFixed(2)]);
  return pts;
}
async function jetFetch(pts, key) {
  const up = MODEL_UP[key] || MODEL_UP.ecmwf;
  const n = Math.ceil(pts.length / 40);
  const parts = new Array(n).fill(null);
  let cursor = 0;
  async function worker() {
    while (cursor < n) {
      const i = cursor++;
      const ch = pts.slice(i * 40, i * 40 + 40);
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + ch.map(p => p[0]).join(',')
        + '&longitude=' + ch.map(p => p[1]).join(',') + '&hourly=' + JET_VARS.join(',')
        + '&models=' + up + '&wind_speed_unit=ms&forecast_days=2&timezone=UTC';
      const r = await fetchT(url, { cache: 'no-store' }, 14000);
      if (r.status === 429) throw new Error('تجاوزنا سقف Open-Meteo المجاني دابا');
      if (!r.ok) throw new Error('Open-Meteo ' + r.status);
      const j = await r.json();
      const arr = Array.isArray(j) ? j : [j];
      if (arr.length !== ch.length) throw new Error('عدد النقاط ما تطابقش');
      parts[i] = arr;
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return [].concat.apply([], parts);
}
// the request starts at 00:00 UTC, so index 0 is midnight: the reading has to be the hour
// closest to now, the same hour the map is showing
const jetIdx = (x) => idxForNow((x.hourly || {}).time || []);
const jetCol = (x, name, up) => { const h = x.hourly || {}; const a = h[name + '_' + up] || h[name] || []; return a[jetIdx(x)]; };
// one point, used by the tap card when the jet layer is on
async function jetPoint(lat, lon, key) {
  key = key || S.model;
  const ck = 'jetpt|' + key + '|' + lat.toFixed(2) + ',' + lon.toFixed(2);
  const hit = MEM.get(ck);
  if (hit && Date.now() - hit.at < JET_TTL) return hit;
  const arr = await jetFetch([[+lat.toFixed(2), +lon.toFixed(2)]], key);
  const up = MODEL_UP[key] || MODEL_UP.ecmwf;
  const sp = jetCol(arr[0], 'wind_speed_250hPa', up);
  if (sp == null) throw new Error('ما كاينش معطى 250 هكتوباسكال');
  const out = { speed: sp * 3.6, dir: jetCol(arr[0], 'wind_direction_250hPa', up),
    hgt: jetCol(arr[0], 'geopotential_height_250hPa', up), time: (((arr[0].hourly || {}).time || [])[jetIdx(arr[0])]) || '', at: Date.now() };
  MEM.set(ck, out);
  return out;
}
function jetRegion(lat, lon) {
  if (lat >= 40) return lon < -10 ? 'شمال المحيط الأطلسي' : 'غرب أوروبا';
  if (lat >= 33) return lon < -10 ? 'المحيط الأطلسي قبالة البرتغال' : 'جنوب أوروبا وغرب المتوسط';
  if (lat >= 27) return lon < -8 ? 'المحيط الأطلسي قبالة المغرب' : 'شمال إفريقيا والمغرب';
  return lon < -10 ? 'المحيط الأطلسي فالعروض شبه المدارية' : 'الصحراء وشمال الساحل';
}
// the block that sits inside the analysis sheet: every sentence carries a number that
// came from the request, and the implication is the textbook rule, said as a rule.
async function jetBlock(modelKey) {
  const key = modelKey || S.model;
  const ck = 'jetblock|' + key;
  let data = MEM.get(ck);
  if (!data || Date.now() - data.at >= JET_TTL) {
    const pts = jetGrid();
    const arr = await jetFetch(pts, key);
    const up = MODEL_UP[key] || MODEL_UP.ecmwf;
    const rows = arr.map((x, i) => ({ lat: pts[i][0], lon: pts[i][1],
      sp: jetCol(x, 'wind_speed_250hPa', up), di: jetCol(x, 'wind_direction_250hPa', up),
      hg: jetCol(x, 'geopotential_height_250hPa', up), t: (((x.hourly || {}).time || [])[jetIdx(x)]) || '' }))
      .filter(r => r.sp != null);
    if (!rows.length) throw new Error('ما كاينش معطى 250 هكتوباسكال');
    data = { rows, at: Date.now() };
    MEM.set(ck, data);
  }
  const rows = data.rows;
  const kmh = (v) => Math.round(v * 3.6);
  const strongest = rows.reduce((a, b) => (b.sp > a.sp ? b : a), rows[0]);
  // bilinear on the coarse grid: reading the nearest node would quote a value up to two
  // degrees away from the place the sentence names
  const bil = (arr, lat, lon) => {
    const fi = (lon - JET.lon0) / (JET.lon1 - JET.lon0) * (JET.nx - 1);
    const fj = (lat - JET.lat0) / (JET.lat1 - JET.lat0) * (JET.ny - 1);
    const i0 = Math.max(0, Math.min(JET.nx - 2, Math.floor(fi))), j0 = Math.max(0, Math.min(JET.ny - 2, Math.floor(fj)));
    const tx = fi - i0, ty = fj - j0;
    const g = (j, i) => arr[j * JET.nx + i];
    const a = g(j0, i0), b = g(j0, i0 + 1), c = g(j0 + 1, i0), d = g(j0 + 1, i0 + 1);
    if (a == null || b == null || c == null || d == null) return null;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  // direction is interpolated as a vector, never as an angle (359° and 1° are neighbours)
  const U = rows.map(r => r.sp * Math.sin(r.di * Math.PI / 180));
  const V = rows.map(r => r.sp * Math.cos(r.di * Math.PI / 180));
  const mu = bil(U, 31.5, -6.5), mv = bil(V, 31.5, -6.5), mh = bil(rows.map(r => r.hg), 31.5, -6.5);
  const mSp = (mu == null || mv == null) ? null : Math.sqrt(mu * mu + mv * mv);
  const mDi = (mu == null || mv == null) ? null : (Math.atan2(mu, mv) * 180 / Math.PI + 360) % 360;
  // the axis: the speed-weighted latitude of the band above 100 km/h, read upstream
  const band = rows.filter(r => r.lon <= 0 && r.sp * 3.6 >= 100);
  const wsum = band.reduce((a, r) => a + r.sp, 0);
  const axisLat = band.length ? band.reduce((a, r) => a + r.lat * r.sp, 0) / wsum : null;
  const axisKmh = band.length ? kmh(Math.max.apply(null, band.map(r => r.sp))) : null;
  const sep = axisLat == null ? null : axisLat - 32;
  const P = [];
  P.push('أقوى سرعة فهاد المجال (' + JET.lon0 + '° إلى ' + JET.lon1 + '° شرق، ' + JET.lat0 + '° إلى ' + JET.lat1 + '° شمال): <bdi dir="ltr">'
    + kmh(strongest.sp) + ' كم/س</bdi>، فـ<bdi dir="ltr">' + strongest.lat.toFixed(1) + '°</bdi> شمال و<bdi dir="ltr">'
    + Math.abs(strongest.lon).toFixed(1) + '°</bdi> ' + (strongest.lon < 0 ? 'غرب' : 'شرق') + ' — ' + jetRegion(strongest.lat, strongest.lon) + '.');
  P.push('فوق المغرب (حوالي 31.5° شمال، 6.5° غرب) الريح فـ250 هكتوباسكال <bdi dir="ltr">' + (mSp == null ? '—' : kmh(mSp) + ' كم/س') + '</bdi>'
    + (mDi == null ? '' : ' من اتجاه <bdi dir="ltr">' + n0(mDi) + '°</bdi> (' + dirAr(mDi) + ')')
    + '، وارتفاع هاد السطح <bdi dir="ltr">' + (mh == null ? '—' : n0(mh) + ' م') + '</bdi>.');
  P.push(axisLat == null
    ? 'ما كاين حتى بلاصة فوق 100 كم/س غرب غرينتش فهاد المجال، إذن التيار ضعيف دابا.'
    : 'محور التيار (فوق 100 كم/س) كيدوز فـ<bdi dir="ltr">' + axisLat.toFixed(1) + '°</bdi> شمال بأقصى سرعة <bdi dir="ltr">'
      + axisKmh + ' كم/س</bdi>، أي <bdi dir="ltr">' + Math.abs(sep).toFixed(1) + '°</bdi> ' + (sep >= 0 ? 'شمال' : 'جنوب') + ' عرض المغرب (32°).');
  if (kmh(strongest.sp) < 80) {
    P.push('القاعدة: ملي كيكون التيار ضعيف (<80 كم/س) الهواء العلوي كيدور ببطء، والسحب والجبهات كتتحرك بشوية فوق المنطقة.');
  } else if (axisLat >= 38) {
    P.push('القاعدة: ملي كيدوز المحور بعيد فالشمال على المغرب، الهواء العلوي فوق البلاد أهدأ من المحور، والتقلبات كتجي غالباً من عوامل السطح (الضغط والرطوبة) ماشي من التيار.');
  } else if (axisLat >= 30) {
    P.push('القاعدة: ملي كيدوز المحور فوق المغرب ولا قريب منو، الهواء العلوي سريع فوق البلاد، وهادشي كيخلي الجبهات تتقدم بسرعة وكتزيد فرص التقلب ملي كيكون الضغط فالسطح منخفض.');
  } else {
    P.push('القاعدة: ملي كيكون المحور جنوب المغرب، الهواء العلوي كيجي من الجنوب، وهاد الوضع غالباً كيخلي الطقس مستقر وحار فالسطح.');
  }
  return '<div class="wg-h">التيار النفاث · 250 هكتوباسكال</div>'
    + '<div class="wg-art"><p>' + P.join(' ') + '</p></div>'
    + '<div class="pt-note">قراءة للحالة الحالية، ماشي تنبؤ. المصدر: Open-Meteo · ' + MODEL_AR[key]
    + ' · شبكة ' + JET.nx + '×' + JET.ny + ' فوق ' + JET.lon0 + '°–' + JET.lon1 + '° شرق و' + JET.lat0 + '°–' + JET.lat1 + '° شمال · آخر تحديث '
    + hm(rows[0].t || new Date().toISOString()) + ' UTC. التيار النفاث طبقة عليا (250 هكتوباسكال) وقراءتها وحدها ما كافياش للحكم على الطقس فالسطح.</div>';
}

// debug hooks: force a full repaint and report what the style actually holds
window.CZ_FORCE = () => {
  S.lastPaint = 0; S.pendingImg = false; S.imgId = null; window.__paintErr = null;
  paint();
  return JSON.stringify({ field: !!map.getSource('field'), layer: !!map.getLayer('field-layer'),
    srcs: Object.keys(map.getStyle().sources || {}), px: S.pxCount, err: window.__paintErr });
};
window.CZ_MASKPT = (lat, lon) => {
  const f = field();
  if (!f) return 'no field';
  const g = f.grid;
  const west = g.lon[0], east = g.lon[g.lon.length - 1];
  const south = g.lat[0], north = g.lat[g.lat.length - 1];
  const extX = Math.max(0.4, (east - west) * 0.16), extY = Math.max(0.4, (north - south) * 0.16);
  const x0 = west - extX, x1 = east + extX, y0 = Math.min(85, north + extY), y1 = Math.max(-85, south - extY);
  const iw = 640, ih = 900;
  const cv = landMask(iw, ih, x0, x1, merc(y0), merc(y1));
  const c2 = cv.getContext('2d');
  const X = Math.round((lon - x0) / (x1 - x0) * iw), Y = Math.round((merc(lat) - merc(y0)) / (merc(y1) - merc(y0)) * ih);
  if (X < 0 || Y < 0 || X >= iw || Y >= ih) return 'outside';
  return c2.getImageData(X, Y, 1, 1).data[3];
};
window.CZ_GOTO = (lat, lon, z) => { map.jumpTo({ center: [lon, lat], zoom: z || map.getZoom() }); return JSON.stringify({ c: map.getCenter(), z: map.getZoom() }); };
window.CZ_STATE = () => JSON.stringify({ imgId: S.imgId, ready: S.ready, pending: S.pendingImg, moving: map.isMoving(), local: localBasemap });

// ---------- wiring ----------
document.querySelectorAll('#rail button').forEach(b => { b.onclick = () => { setLayer(b.dataset.layer); if (b.dataset.layer === 'mslp') pickHL(); else clearHL(); startParticles(); wakeParticles(); }; });
document.querySelectorAll('#chips button').forEach(b => { b.onclick = () => setModel(b.dataset.model); });
q('#slider').addEventListener('input', (e) => { setTime(Number(e.target.value)); wakeParticles(); });
q('#play').addEventListener('click', () => {
  if (S.playing) { clearInterval(S.playing); S.playing = null; q('#playIcon').setAttribute('d', 'm6 3 14 9-14 9V3z'); return; }
  q('#playIcon').setAttribute('d', 'M6 4h4v16H6zM14 4h4v16h-4z');
  S.playing = setInterval(() => {
    const f = field();
    if (!f) return;
    setTime((S.idx + 1) % f.times.length);
    if (S.layer === 'mslp') pickHL();
  }, 800);
});
q('#searchBtn').onclick = () => openSearch();
q('#guideBtn').onclick = () => openGuide();
// «العواصف»: NOAA NHC has no CORS, so a scheduled job writes data/storms.json into the app's
// own origin. The snapshot time is always printed, and an old snapshot says it is old.
(function () {
  const tb = document.querySelector('.tools');
  if (!tb || document.querySelector('#stormBtn')) return;
  const b = document.createElement('button');
  b.id = 'stormBtn'; b.textContent = 'العواصف';
  tb.appendChild(b);
  let on = false, marks = [];
  const sheet = () => {
    let d = document.querySelector('#storm');
    if (!d) { d = document.createElement('div'); d.id = 'storm'; d.className = 'point'; d.setAttribute('aria-hidden', 'true'); document.body.appendChild(d); }
    return d;
  };
  const clear = () => { marks.forEach(m => { try { m.remove(); } catch (e) {} }); marks = []; };
  b.onclick = async () => {
    const sh = sheet();
    if (on) { on = false; clear(); sh.classList.remove('on'); return; }
    on = true;
    sh.classList.add('on'); sh.setAttribute('aria-hidden', 'false');
    sh.innerHTML = '<div class="pt-h"><b>العواصف النشطة</b><span class="pt-c">NOAA NHC</span><button class="pt-x">×</button></div>'
      + '<div class="pt-load">كنقراو اللقطة…</div>';
    sh.querySelector('.pt-x').onclick = () => { on = false; clear(); sh.classList.remove('on'); };
    let d = null;
    try {
      const r = await fetchT('data/storms.json', { cache: 'no-store' }, 12000);
      if (!r.ok) throw new Error('ملف اللقطة ' + r.status);
      d = await r.json();
    } catch (e) {
      sh.innerHTML = '<div class="pt-h"><b>العواصف النشطة</b><span class="pt-c">NOAA NHC</span><button class="pt-x">×</button></div>'
        + '<div class="pt-load">تعذر قراءة اللقطة: ' + e.message + '</div>';
      sh.querySelector('.pt-x').onclick = () => { on = false; sh.classList.remove('on'); };
      return;
    }
    const when = d && d.fetched_at ? new Date(d.fetched_at) : null;
    const ageH = when ? (Date.now() - when.getTime()) / 3600000 : null;
    const list = (d && d.storms) || [];
    let html = '<div class="pt-h"><b>العواصف النشطة</b><span class="pt-c">NOAA NHC</span><button class="pt-x">×</button></div>';
    html += '<div class="pt-when">لقطة من NHC: ' + (when ? dmy(when.toISOString().slice(0, 10)) + ' ' + hm(when.toISOString()) + ' UTC' : 'بلا تاريخ')
      + (ageH == null ? '' : ' · منذ ' + (ageH < 1 ? Math.round(ageH * 60) + ' دقيقة' : n0(ageH) + ' ساعة')) + '</div>';
    if (ageH != null && ageH > 3) html += '<div class="storm-warn">هاد اللقطة عمرها أكثر من 3 سوايع. المواقع والقياسات اللي تحت هي ديال وقت اللقطة، ماشي دابا.</div>';
    if (!list.length) {
      html += '<div class="pt-load">ما كاينش عاصفة مسمّاة نشطة فهاد اللقطة. اللقطة كتبقى كتتجدد وحدها، وملي تكون عاصفة غادي تبان هنا وفوق الخريطة فموقعها.</div>';
    } else {
      html += '<table class="ua-t"><thead><tr><th>العاصفة</th><th>النوع</th><th>الريح</th><th>الموقع</th></tr></thead><tbody>';
      for (const st of list) {
        html += '<tr><td>' + (st.name || '—') + '</td><td dir="ltr">' + (st.class || '—') + '</td>'
          + '<td dir="ltr">' + (st.intensity == null ? '—' : st.intensity + ' kt') + '</td>'
          + '<td dir="ltr">' + (st.lat == null ? '—' : Math.abs(st.lat).toFixed(1) + '°' + (st.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(st.lon).toFixed(1) + '°' + (st.lon >= 0 ? 'E' : 'W')) + '</td></tr>';
      }
      html += '</tbody></table>';
      html += '<div class="pt-when">المصدر: NOAA NHC CurrentStorms.json · اللقطة كتتجدد بمهمة مجدولة، والتاريخ فوق هو اللي كيحكم.</div>';
    }
    sh.innerHTML = html;
    sh.querySelector('.pt-x').onclick = () => { on = false; clear(); sh.classList.remove('on'); };
    // the marker itself: the name at the storm's real position
    if (window.maplibregl && list.length) {
      for (const st of list) {
        if (st.lat == null || st.lon == null) continue;
        const el = document.createElement('div');
        el.className = 'storm';
        el.innerHTML = '<b>' + (st.name || '') + '</b><i>' + (st.class || '') + (st.intensity == null ? '' : ' · ' + st.intensity + ' kt') + '</i>';
        try { marks.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([st.lon, st.lat]).addTo(map)); } catch (e) {}
      }
    }
  };
})();
// «دراسة الأفق»: the medium-range reading, built from the same point the map is centred on
(function () {
  const tb = document.querySelector('.tools');
  if (!tb || document.querySelector('#anaBtn')) return;
  const b = document.createElement('button');
  b.id = 'anaBtn'; b.textContent = 'دراسة الأفق';
  tb.appendChild(b);
  b.onclick = () => {
    const c = map.getCenter();
    const label = (S.place && Math.abs(S.place.lat - c.lat) < 0.5 && Math.abs(S.place.lon - c.lng) < 0.5)
      ? S.place.name + (S.place.country ? ' · ' + S.place.country : '') : null;
    if (window.openAna) window.openAna(c.lat, c.lng, label, S.model);
  };
})();
q('#wingBtn').onclick = () => {
  const c = map.getCenter();
  const label = (S.place && Math.abs(S.place.lat - c.lat) < 0.5 && Math.abs(S.place.lon - c.lng) < 0.5)
    ? S.place.name + (S.place.country ? ' · ' + S.place.country : '') : null;
  window.openWing(c.lat, c.lng, label, S.model);
};
map.on('click', (e) => { wakeParticles(); openPoint({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });
map.on('moveend', () => { if (pcv) { seedParticles(); } wakeParticles(); });
window.addEventListener('resize', () => { resizeParticles(); seedParticles(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopParticles(); else wakeParticles(); });
window.addEventListener('pointerdown', () => wakeParticles());
setInterval(() => { if (document.querySelector('.point.on, .wing.on')) stopParticles(); }, 1500);

// what the analysis sheet needs from the map module
window.CZ = { readPoint, openPoint, jetBlock, jetPoint, MODEL_AR, MODELS, n1, n0, hm, dmy, dirAr, TTL,
  dbg: () => { const f = field(); return { has: !!f, model: S.model, idx: S.idx, times: f ? f.times.length : 0,
    lat0: f ? f.grid.lat[0] : null, lat1: f ? f.grid.lat[f.grid.lat.length - 1] : null,
    lon0: f ? f.grid.lon[0] : null, lon1: f ? f.grid.lon[f.grid.lon.length - 1] : null,
    t0: f && f.temp ? (f.temp[S.idx] || []).slice(0, 3) : null, pending: S.pendingImg, want: S.wantPaint,
    img: !!S.imgId, lastPaint: S.lastPaint, px: S.pxCount, retry: !!S.retry }; }, get model() { return S.model; }, get layer() { return S.layer; } };

// ============================================================
// 1.9 — upper air: pressure levels per model, real 1991-2020 climatology
// ============================================================

// verified against the live API (each model, 15 levels requested, non-null kept)
const UA_LEVELS = {
  ecmwf: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 50],
  gfs: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30],
  icon: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30],
  gem: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 50, 30],
  meteofrance: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30],
  ukmo: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30],
  jma: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100],
  cma: [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30],
};
const UA = { level: 500, mode: 'abs', field: null, clim: null, loading: null, cmp: null, key: null };

function uaLevels(key) { return UA_LEVELS[key] || [500]; }
function uaHas(level, key) { return uaLevels(key).indexOf(level) >= 0; }

// ---- the climatology asset: NCEP/NCAR Reanalysis 1, 500 hPa, 1991-2020, monthly ----
async function loadClim() {
  if (UA.clim) return UA.clim;
  const r = await fetchT('data/hgt500-clim-1991-2020.json', {}, 15000);
  if (!r.ok) throw new Error('ملف المعدل ' + r.status);
  const j = await r.json();
  const n = j.nlat * j.nlon;
  j.grid = j.months.map(b64 => {
    const bin = atob(b64);
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const hi = bin.charCodeAt(2 * i), lo = bin.charCodeAt(2 * i + 1);
      let v = (hi << 8) | lo;   // the asset stores int16 big-endian
      if (v > 32767) v -= 65536;
      a[i] = v + j.base;
    }
    return a;
  });
  UA.clim = j;
  LAYERS.uaanom.ref = 'المرجع: ' + j.source + ' · معدل \u2066' + j.period + '\u2069 · مستوى ' + j.level + ' هكتوباسكال';
  return j;
}

function climAt(la, lo, month) {
  const c = UA.clim;
  if (!c) return null;
  const y = (c.lat0 - la) / Math.abs(c.dlat);
  let x = ((lo - c.lon0) % 360 + 360) % 360 / c.dlon;
  const y0 = Math.max(0, Math.min(c.nlat - 2, Math.floor(y)));
  const x0 = Math.floor(x) % c.nlon;
  const x1 = (x0 + 1) % c.nlon;
  const ty = Math.max(0, Math.min(1, y - y0)), tx = x - Math.floor(x);
  const g = c.grid[month - 1];
  const a = g[y0 * c.nlon + x0], b = g[y0 * c.nlon + x1];
  const d = g[(y0 + 1) * c.nlon + x0], e = g[(y0 + 1) * c.nlon + x1];
  if (a == null || b == null || d == null || e == null) return null;
  return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
}

// ---- fetch one level for one or more models in a single request ----
async function fetchUAMulti(level, keys, bb) {
  const { grid, pts } = gridFor(bb);
  const ups = keys.map(k => MODEL_UP[k]);
  const vname = 'geopotential_height_' + level + 'hPa';
  const recs = [];
  for (let k = 0; k < pts.length; k += BATCH) {
    const ch = pts.slice(k, k + BATCH);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + ch.map(p => p[0]).join(',')
      + '&longitude=' + ch.map(p => p[1]).join(',') + '&hourly=' + vname + '&models=' + ups.join(',')
      + '&forecast_days=16&timezone=UTC';
    let r = await fetchT(url, { cache: 'no-store' }, 16000);
    if (r.status === 429) {
      const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
      const wait = Math.min(20000, Math.max(3000, (reset || Date.now() + 8000) - Date.now() + 800));
      await new Promise(res => setTimeout(res, wait));
      r = await fetchT(url, { cache: 'no-store' }, 16000);
    }
    if (r.status === 429) {
      const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
      throw new Error('تجاوزنا سقف Open-Meteo المجاني' + (reset ? ' حتى ' + hm(new Date(reset).toISOString()) + ' UTC' : ''));
    }
    if (!r.ok) throw new Error('Open-Meteo ' + r.status);
    const j = await r.json();
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== ch.length) throw new Error('عدد النقاط ما تطابقش');
    for (const x of arr) { if (!x.hourly || !x.hourly.time) throw new Error('رد بلا معطيات'); recs.push(x); }
    if (k + BATCH < pts.length) await new Promise(res => setTimeout(res, 220));
  }
  const times = recs[0].hourly.time.slice();
  const out = {};
  for (let mi = 0; mi < keys.length; mi++) {
    const key = keys[mi], up = ups[mi];
    const col = vname + '_' + up;
    const ua = times.map((_, t) => recs.map(x => {
      const raw = x.hourly[col] !== undefined ? x.hourly[col] : x.hourly[vname];
      const v = raw ? raw[t] : null;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }));
    out[key] = { model: key, modelAr: MODEL_AR[key], upstream: up, source: 'Open-Meteo', level,
      updated: new Date().toISOString(), live: true, grid, times, ua, anom: null,
      resolution: +((grid.lat[1] - grid.lat[0]) || 0.5).toFixed(2) };
  }
  return out;
}
async function fetchUA(level, key, bb) {
  const m = await fetchUAMulti(level, [key], bb);
  return m[key];
}

// anomalies are computed lazily for the hour being shown, against the month of that hour
function uaAnomaly(f, idx) {
  const t = f.times[Math.min(idx, f.times.length - 1)];
  const month = Number(String(t).slice(5, 7)) || 1;
  const base = f.ua[Math.min(idx, f.ua.length - 1)];
  const g = f.grid;
  return base.map((v, p) => {
    if (v == null) return null;
    const j = Math.floor(p / g.nx), i = p % g.nx;
    const c = climAt(g.lat[j], g.lon[i], month);
    return c == null ? null : v - c;
  });
}

async function ensureUA(force) {
  const key = S.model, level = UA.level;
  const want = key + ':' + level + ':' + boxKey(viewBox());
  if (!force && UA.field && UA.key === want) return UA.field;
  if (UA.loading) return UA.loading;
  UA.loading = (async () => {
    try {
      q('#note').textContent = 'كنجيبو ' + level + ' هكتوباسكال · ' + MODEL_AR[key] + '…';
      await loadClim();
      const f = await fetchUA(level, key, viewBox());
      f.anom = f.times.map((_, i) => uaAnomaly(f, i));
      UA.field = f;
      UA.key = want;
      LAYERS.ua.ar = 'ارتفاع ' + level + ' هكتوباسكال';
      LAYERS.uaanom.ar = 'انحراف ' + level + ' هكتوباسكال عن معدل \u20661991-2020\u2069';
      S.idx = idxForNow(f.times);
      q('#slider').max = String(f.times.length - 1);
      q('#slider').value = String(S.idx);
      clearErr();
      paint(); readout(); placeLabels();
      return f;
    } catch (e) {
      showErr('تعذر تحميل الطبقات العلوية: ' + e.message, () => ensureUA(true));
      return null;
    } finally { UA.loading = null; }
  })();
  return UA.loading;
}

// ---- UI ----
function uaSheet() {
  const s = sheetOpen('#ua');
  const key = S.model;
  const levels = uaLevels(key);
  const chips = levels.map(l => '<button data-ua-level="' + l + '"' + (l === UA.level ? ' class="on"' : '') + '>' + l + '</button>').join('');
  s.innerHTML = head('الطبقات العلوية') +
    '<div class="ua-row"><b>المستوى (هكتوباسكال)</b><div class="ua-chips" id="ua-levels">' + chips + '</div>'
    + '<div class="ua-note">' + MODEL_AR[key] + ' كيرجع ' + levels.length + ' مستوى. المستويات اللي ما كيرجعهاش النموذج ما كتبانش.</div></div>'
    + '<div class="ua-row"><b>العرض</b><div class="ua-chips" id="ua-mode">'
    + '<button data-ua-mode="abs"' + (UA.mode === 'abs' ? ' class="on"' : '') + '>ارتفاع مطلق</button>'
    + '<button data-ua-mode="anom"' + (UA.mode === 'anom' ? ' class="on"' : '') + '>انحراف \u20661991-2020\u2069</button></div></div>'
    + '<div class="ua-row"><button class="ua-go" id="ua-compare">قارن النماذج فهاد المستوى</button></div>'
    + '<div id="ua-cmp" class="ua-cmp"></div>'
    + '<div class="pt-foot">الانحراف محسوب مقابل معدل \u20661991-2020\u2069 من NCEP/NCAR Reanalysis 1 (PSL/NOAA)، شبكة 2.5°، معدل شهري. الخطوط هي الارتفاع المطلق كل 60 م فالحالتين، واللون هو الانحراف فحالة الانحراف.</div>';
  bindClose(s);
  s.querySelectorAll('[data-ua-level]').forEach(b => b.onclick = async () => {
    UA.level = Number(b.dataset.uaLevel);
    s.querySelectorAll('[data-ua-level]').forEach(x => x.classList.toggle('on', x === b));
    const f = await ensureUA(true);
    if (f && (S.layer === 'ua' || S.layer === 'uaanom')) setLayer(UA.mode === 'anom' ? 'uaanom' : 'ua');
  });
  s.querySelectorAll('[data-ua-mode]').forEach(b => b.onclick = async () => {
    UA.mode = b.dataset.uaMode;
    s.querySelectorAll('[data-ua-mode]').forEach(x => x.classList.toggle('on', x === b));
    const f = await ensureUA();
    if (f) setLayer(UA.mode === 'anom' ? 'uaanom' : 'ua');
  });
  const cbtn = s.querySelector('#ua-compare');
  cbtn.onclick = async () => {
    cbtn.disabled = true; cbtn.textContent = 'كنقارن…';
    try { await uaCompare(UA.level); } catch (e) { s.querySelector('#ua-cmp').innerHTML = '<div class="ua-note">' + e.message + '</div>'; }
    cbtn.disabled = false; cbtn.textContent = 'عاود قارن النماذج';
  };
}

// ---- how much each model moved since its previous run, at the centre and valid time ----
async function uaStability(level, rows) {
  const c = map.getCenter();
  const out = {};
  for (const r of rows) {
    if (r.err || r.centre == null || !r.time) continue;
    const up = MODEL_UP[r.key];
    const url = 'https://previous-runs-api.open-meteo.com/v1/forecast?latitude=' + c.lat.toFixed(3)
      + '&longitude=' + c.lng.toFixed(3) + '&hourly=geopotential_height_' + level + 'hPa&models=' + up
      + '&past_days=2&forecast_days=1&timezone=UTC';
    try {
      const res = await fetchT(url, { cache: 'no-store' }, 12000);
      if (!res.ok) continue;
      const j = await res.json();
      const h = (Array.isArray(j) ? j[0] : j).hourly || {};
      const col = 'geopotential_height_' + level + 'hPa_' + up;
      const arr = h[col] || h['geopotential_height_' + level + 'hPa'] || [];
      const ts = h.time || [];
      const k = ts.indexOf(r.time);
      if (k >= 0 && typeof arr[k] === 'number') out[r.key] = r.centre - arr[k];
    } catch (e) { /* stability is optional: a missing run must not break the comparison */ }
  }
  return out;
}

// ---- ensemble members at the map centre: the only place a probability comes from ----
const ENS_MODELS = [['ecmwf_ifs025', 'ECMWF ENS']];
async function fetchEnsAt(level, la, lo, timeStr) {
  const vname = 'geopotential_height_' + level + 'hPa';
  const out = { members: [], groups: [], err: null };
  const jobs = ENS_MODELS.map(async (mm) => {
    const url = 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=' + la + '&longitude=' + lo
      + '&hourly=' + vname + '&models=' + mm[0] + '&forecast_days=16&timezone=UTC';
    const r = await fetchT(url, { cache: 'no-store' }, 18000);
    if (!r.ok) throw new Error(mm[1] + ' ' + r.status);
    const j = await r.json();
    const h = j.hourly || {};
    const ti = h.time ? h.time.indexOf(timeStr) : -1;
    if (ti < 0) throw new Error(mm[1] + ': الوقت ما لقيناش');
    const keys = Object.keys(h).filter(k => k === vname || k.indexOf(vname + '_member') === 0);
    const vals = keys.map(k => h[k] && h[k][ti]).filter(v => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length) throw new Error(mm[1] + ': بلا قيم');
    return { ar: mm[1], n: vals.length, vals };
  });
  const res = await Promise.allSettled(jobs);
  const errs = [];
  for (const r of res) {
    if (r.status === 'fulfilled') { out.groups.push(r.value.ar + ' ' + r.value.n); out.members.push.apply(out.members, r.value.vals); }
    else errs.push(String((r.reason && r.reason.message) || r.reason));
  }
  if (!out.members.length) out.err = errs.join(' · ') || 'ما رجعش حتى عضو';
  return out;
}
function pctl(a, p) {
  const b = a.slice().sort((x, y) => x - y);
  const k = (b.length - 1) * p, f = Math.floor(k), c = Math.min(b.length - 1, f + 1);
  return b[f] + (b[c] - b[f]) * (k - f);
}

// ---- model to model at the same valid time (one request, every model) ----
async function uaCompare(level) {
  const bb = viewBox();
  const { grid } = gridFor(bb);
  const c = map.getCenter();
  await loadClim();
  const usable = MODELS.map(m => m[0]).filter(k => uaHas(level, k));
  let set;
  try { set = await fetchUAMulti(level, usable, bb); }
  catch (e) {
    set = {};
    for (const k of usable) set[k] = { err: e.message };
  }
  const rows = [];
  for (const m of MODELS) {
    const key = m[0];
    const f = set[key];
    if (!f || f.err) { rows.push({ key, err: (f && f.err) || 'ما رجعش' }); continue; }
    if (!uaHas(level, key)) { rows.push({ key, err: 'النموذج ما كيرجعش هاد المستوى' }); continue; }
    const i = Math.min(S.idx, f.times.length - 1);
    const g = f.grid, vals = f.ua[i];
    const samp = (la, lo) => {
      const fy = (la - g.lat[0]) / (g.lat[1] - g.lat[0]), fx = (lo - g.lon[0]) / (g.lon[1] - g.lon[0]);
      if (!(fx >= 0 && fy >= 0 && fx <= g.nx - 1 && fy <= g.ny - 1)) return null;
      const x0 = Math.min(g.nx - 2, Math.floor(fx)), y0 = Math.min(g.ny - 2, Math.floor(fy));
      const tx = fx - x0, ty = fy - y0;
      const a = vals[y0 * g.nx + x0], b = vals[y0 * g.nx + x0 + 1], d = vals[(y0 + 1) * g.nx + x0], e = vals[(y0 + 1) * g.nx + x0 + 1];
      if (a == null || b == null || d == null || e == null) return null;
      return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
    };
    const centre = samp(c.lat, c.lng);
    const climv = climAt(c.lat, c.lng, Number(String(f.times[i]).slice(5, 7)) || 1);
    rows.push({ key, level, centre, clim: climv, time: f.times[i] });
  }
  const stab = await uaStability(level, rows);
  const tsel = (rows.find(r => r.time) || {}).time;
  const climC = tsel ? climAt(c.lat, c.lng, Number(String(tsel).slice(5, 7)) || 1) : null;
  let ensStat = null;
  if (tsel) {
    try {
      const ens = await fetchEnsAt(level, +c.lat.toFixed(3), +c.lng.toFixed(3), tsel);
      if (ens.members.length) {
        const mm = ens.members;
        ensStat = { n: mm.length, mean: mm.reduce((a, b) => a + b, 0) / mm.length,
          p10: pctl(mm, 0.1), p90: pctl(mm, 0.9),
          above: climC == null ? null : mm.filter(v => v > climC).length,
          clim: climC, groups: ens.groups };
      } else ensStat = { err: ens.err || 'بلا أعضاء' };
    } catch (e) { ensStat = { err: e.message }; }
  }
  UA.cmp = { level, rows, stab, ens: ensStat, at: new Date().toISOString(),
    pt: { lat: +c.lat.toFixed(2), lng: +c.lng.toFixed(2) } };
  renderCompare();
}

function renderCompare() {
  const el = q('#ua-cmp');
  if (!el || !UA.cmp) return;
  const ok = UA.cmp.rows.filter(r => r.centre != null);
  if (!ok.length) { el.innerHTML = '<div class="ua-note">ما كاينش معطيات للمقارنة.</div>'; return; }
  const vals = ok.map(r => r.centre);
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const spread = mx - mn;
  const near = ok.filter(r => Math.abs(r.centre - mean) <= 60).length;
  const above = ok.filter(r => r.clim != null && r.centre > r.clim).length;
  const t = UA.cmp.rows[0].time || '';
  let html = '<div class="ua-h">المقارنة فنفس الوقت: ' + UA.cmp.level + ' هكتوباسكال · ' + dmy(t) + ' ' + hm(t) + ' UTC</div>'
    + '<table class="ua-t"><thead><tr><th>النموذج</th><th>الارتفاع (م)</th><th>الانحراف</th><th>تغيّر عن التشغيل السابق</th></tr></thead><tbody>';
  for (const r of UA.cmp.rows) {
    if (r.err) { html += '<tr><td>' + MODEL_AR[r.key] + '</td><td colspan="2" class="ua-err">' + r.err + '</td></tr>'; continue; }
    const d = r.clim == null || r.centre == null ? null : r.centre - r.clim;
    const st = (UA.cmp.stab && UA.cmp.stab[r.key] != null) ? UA.cmp.stab[r.key] : null;
    html += '<tr><td>' + MODEL_AR[r.key] + (r.level !== UA.cmp.level ? ' (' + r.level + ')' : '') + '</td>'
      + '<td dir="ltr">' + (r.centre == null ? '—' : n0(r.centre)) + '</td>'
      + '<td dir="ltr" class="' + (d == null ? '' : d > 0 ? 'pos' : 'neg') + '">' + (d == null ? '—' : (d > 0 ? '+' : '') + n0(d)) + '</td>'
      + '<td dir="ltr">' + (st == null ? '—' : (st > 0 ? '+' : '') + n0(st)) + '</td></tr>';
  }
  html += '</tbody></table>';
  html += '<div class="ua-agree"><b>الاتفاق:</b> ' + near + ' من ' + ok.length + ' نماذج فمجال ±60 م من المتوسط ('
    + n0(mean) + ' م). التشتت بين النماذج ' + n0(spread) + ' م'
    + (spread > 120 ? ' — تشتت كبير، الثقة ضعيفة.' : spread > 60 ? ' — تشتت متوسط.' : ' — تشتت صغير، الثقة عالية.') + '</div>';
  html += '<div class="ua-agree"><b>الانحراف:</b> ' + above + ' من ' + ok.length + ' نماذج فوق معدل \u20661991-2020\u2069، '
    + (ok.length - above) + ' تحته. هادي حصّة النماذج، ماشي احتمال.</div>';
  const e = UA.cmp.ens;
  if (e && e.n) {
    const pt = UA.cmp.pt || {};
    html += '<div class="ua-agree"><b>أعضاء المجموعة:</b> ' + e.groups.join(' + ') + ' = ' + e.n + ' عضو فنفس الوقت، فالنقطة '
      + '\u2066' + Math.abs(pt.lat) + '°' + (pt.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(pt.lng) + '°' + (pt.lng >= 0 ? 'E' : 'W') + '\u2069' + '. '
      + 'المتوسط ' + n0(e.mean) + ' م، ومجال \u206610–90%\u2069 من الأعضاء ' + '\u2066' + n0(e.p10) + '–' + n0(e.p90) + '\u2069' + ' م'
      + (e.above == null ? '.' : '، و' + e.above + ' عضو فوق معدل \u20661991-2020\u2069.')
      + ' <i>المصدر: Open-Meteo ensemble API (ECMWF ENS، 51 عضو، كل ساعة). الرقم هنا محسوب فالنقطة بالضبط، والجدول فوق مقروء من شبكة العرض، '
      + 'هاد الفرق كيرجع لدقة الشبكة، ماشي لخطأ فالمعطيات.</i></div>';
  } else if (e && e.err) {
    html += '<div class="ua-agree"><b>أعضاء المجموعة:</b> ما قدرناش نجيبوهم (' + e.err + ')، فما كنعطيوش نسبة. '
      + 'اللي عندنا هو اتفاق النماذج اللي فوق.</div>';
  }
  // who disagrees, and how much: the analysis line names the outlier instead of hinting
  let out1 = null, outD = 0;
  for (const r of ok) { const d = Math.abs(r.centre - mean); if (d > outD) { outD = d; out1 = r; } }
  const stabVals = Object.values(UA.cmp.stab || {});
  const stabMax = stabVals.length ? Math.max.apply(null, stabVals.map(Math.abs)) : null;
  html += '<div class="ua-agree"><b>التحليل:</b> '
    + (out1 ? 'أبعد نموذج عن المتوسط هو ' + MODEL_AR[out1.key] + ' بفرق ' + n0(outD) + ' م. ' : '')
    + (spread > 120 ? 'هاد التشتت كبير وكيبين أن موضع الأخدود/الحيد مازال ما تقررش، فالقراءة خاصها تكون حذرة. '
       : spread > 60 ? 'تشتت متوسط: الشكل العام واضح ولكن التفاصيل (موضع المحور بالضبط) فيها خلاف. '
       : 'النماذج شبه متفقين، يعني الشكل العلوي مستقر والقراءة قوية. ')
    + (stabMax == null ? 'ما قدرناش نحسبو تغيّر التشغيل السابق لهاد الوقت.'
       : 'أكبر تغيّر من التشغيل السابق ' + n0(stabMax) + ' م، ' + (stabMax > 60 ? 'يعني التوقعات مازال كتتحرك.' : 'يعني التوقعات مستقرة بين التشغيلات.'))
    + '</div>';
  const trend = above > ok.length / 2 ? 'ضغط علوي أقوى من المعتاد عند هاد المستوى.'
    : above === ok.length / 2 ? 'النماذج منقسمة على المعدل، يعني الوضع غير مستقر.'
    : 'أخدود علوي أعمق من المعتاد.';
  if (e && e.n && e.above != null) {
    const n = e.n, a = e.above, b = n - a;
    const share = (k) => Math.round((k / n) * 100) + '%';
    const side = a >= b ? 'فوق' : 'تحت';
    const win = a >= b ? a : b;
    html += '<div class="ua-res"><b>النتيجة:</b> '
      + (win === n ? 'المجموعة كلها (' + n + ' من ' + n + ' عضو) ' + side + ' معدل \u20661991-2020\u2069'
                   : win + ' من ' + n + ' عضو (' + share(win) + ') ' + side + ' معدل \u20661991-2020\u2069')
      + '، والمجال الأرجح ' + '\u2066' + n0(e.p10) + '–' + n0(e.p90) + '\u2069' + ' م (\u206610–90%\u2069 من الأعضاء) حول متوسط ' + n0(e.mean) + ' م. '
      + 'البديل: ' + (b === 0 ? 'ما كاينش عضو واحد ' + (side === 'فوق' ? 'تحت' : 'فوق') + ' المعدل.'
         : a === 0 ? 'ما كاينش عضو واحد فوق المعدل.'
         : (a >= b ? b : a) + ' من ' + n + ' عضو (' + share(Math.min(a, b)) + ') ' + (side === 'فوق' ? 'تحت' : 'فوق') + ' المعدل.')
      + ' ' + trend + '</div>';
  } else {
    html += '<div class="ua-res"><b>النتيجة:</b> المجال بين النماذج ' + n0(mn) + '–' + n0(mx) + ' م حول متوسط ' + n0(mean)
      + ' م، و' + near + ' من ' + ok.length + ' نماذج داخل ±60 م من المتوسط. بلا نسبة: النسبة كتطلب أعضاء مجموعة، وما توفراتش دابا. '
      + trend + '</div>';
  }
  el.innerHTML = html;
}

// wire the rail button and keep the layer honest when the model changes
document.querySelectorAll('#rail button').forEach(b => {
  if (b.dataset.layer !== 'ua') return;
  b.onclick = async () => {
    UA.mode = UA.mode || 'abs';
    uaSheet();
    const f = await ensureUA();
    if (f) setLayer(UA.mode === 'anom' ? 'uaanom' : 'ua');
  };
});
window.CZ_UA = () => JSON.stringify({ level: UA.level, mode: UA.mode, has: !!UA.field,
  times: UA.field ? UA.field.times.length : 0, cmp: UA.cmp ? UA.cmp.rows.length : 0 });

// ============================================================
// «دراسة الأفق» — the medium-range reading and the three-month tendency.
// Every sentence is built from a number that was fetched in this session.
// ============================================================
(function () {
  const AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'];
  const n0 = v => (v == null || !isFinite(v)) ? '—' : Math.round(v).toString();
  const n1 = v => (v == null || !isFinite(v)) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
  const sg = (v, d) => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toFixed(d == null ? 1 : d);
  function med(a) { const b = a.filter(v => v != null && isFinite(v)).slice().sort((x, y) => x - y); if (!b.length) return null; const k = (b.length - 1) / 2; return (b[Math.floor(k)] + b[Math.ceil(k)]) / 2; }
  function pctl(a, p) { const b = a.filter(v => v != null && isFinite(v)).slice().sort((x, y) => x - y); if (!b.length) return null; const k = (b.length - 1) * p, f = Math.floor(k), c = Math.min(b.length - 1, f + 1); return b[f] + (b[c] - b[f]) * (k - f); }
  async function getJSON(u) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 18000);
    try { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }
  const CZ = () => window.CZ || {};

  function sheetEl() {
    let s = document.querySelector('#ana');
    if (!s) {
      s = document.createElement('div');
      s.id = 'ana'; s.className = 'point'; s.setAttribute('aria-hidden', 'true');
      document.body.appendChild(s);
    }
    return s;
  }
  function head(where) {
    return '<div class="pt-h"><b>دراسة الأفق</b><span class="pt-c">' + where + '</span><button class="pt-x">×</button></div>';
  }
  function wire(s) { const x = s.querySelector('.pt-x'); if (x) x.onclick = () => { s.classList.remove('on'); s.setAttribute('aria-hidden', 'true'); }; }

  async function run(lat, lon, label, modelKey) {
    const s = sheetEl();
    s.classList.add('on'); s.setAttribute('aria-hidden', 'false');
    const where = label || ('نقطة ' + lat.toFixed(2) + ', ' + lon.toFixed(2));
    s.innerHTML = head(where) + '<div class="pt-load">كنجيبو 8 نماذج، 51 عضو من ECMWF ENS، و51 عضو من SEAS5…</div>';
    wire(s);

    const C = CZ(), MODELS = C.MODELS || [], UP = MODELS.map(m => m[2]).filter(Boolean);
    const modelAr = C.MODEL_AR || {};
    const la = +lat.toFixed(3), lo = +lon.toFixed(3);

    // the four requests run together: one after another left the sheet on «كنجيبو…»
    const url = {
      det: 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo
        + '&hourly=temperature_2m,pressure_msl&models=' + UP.join(',') + '&forecast_days=15&timezone=UTC',
      ens: 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=' + la + '&longitude=' + lo
        + '&hourly=temperature_2m&models=ecmwf_ifs025&forecast_days=15&timezone=UTC',
      seas: 'https://seasonal-api.open-meteo.com/v1/seasonal?latitude=' + la + '&longitude=' + lo
        + '&daily=temperature_2m_mean,precipitation_sum&models=ecmwf_seas5&forecast_days=100&timezone=UTC',
      norm: 'https://archive-api.open-meteo.com/v1/archive?latitude=' + la + '&longitude=' + lo
        + '&start_date=1991-01-01&end_date=2020-12-31&daily=temperature_2m_mean,precipitation_sum&models=era5&timezone=UTC',
    };
    const got = await Promise.allSettled([getJSON(url.det), getJSON(url.ens), getJSON(url.seas), getJSON(url.norm)]);
    const val = i => got[i].status === 'fulfilled' ? got[i].value : null;
    const err = i => got[i].status === 'rejected' ? ((got[i].reason && got[i].reason.message) ? got[i].reason.message : String(got[i].reason)) : null;
    const det = val(0), detErr = err(0);
    const ens = val(1), ensErr = err(1);
    const seas = val(2), seasErr = err(2);
    const norm = val(3), normErr = err(3);

    const out = [];
    const when = (C.dmy ? C.dmy(new Date().toISOString().slice(0, 10)) : '') + ' · ' + (C.hm ? C.hm(new Date().toISOString()) : '') + ' UTC';

    // ---------- the 15-day reading ----------
    let spreadLine = '', agreeLine = '', confLine = '', scenLine = '';
    if (det && det.hourly && det.hourly.time) {
      const t = det.hourly.time, pick = d => Math.min(t.length - 1, d * 24);
      // only the models that actually carry the far end of the horizon: a spread computed
      // from two models is not a spread
      const all = UP.map(up => det.hourly['temperature_2m_' + up] || null).filter(Boolean);
      const far = Math.min(t.length - 1, 15 * 24);
      const cols = all.filter(c => c[far] != null && isFinite(c[far]));
      const dropped = all.length - cols.length;
      const dayT = d => cols.map(c => c[pick(d)]).filter(v => v != null && isFinite(v));
      const rows = [1, 3, 5, 8, 10, 12, 15].map(d => { const a = dayT(d); return { d, med: med(a), lo: a.length ? Math.min.apply(null, a) : null, hi: a.length ? Math.max.apply(null, a) : null, n: a.length }; }).filter(r => r.med != null);
      if (rows.length) {
        const first = rows[0], last = rows[rows.length - 1];
        const sp = r => (r.hi != null && r.lo != null) ? r.hi - r.lo : null;
        const grow = sp(last) != null && sp(first) != null ? sp(last) - sp(first) : null;
        spreadLine = (dropped > 0 ? 'النماذج اللي كتوصل لليوم 15: ' + cols.length + ' من ' + all.length + ' (الباقي كيسالي قبل). ' : '')
          + 'المتوسط بين النماذج عند هاد النقطة كيوصل ' + n1(last.med) + '°م فاليوم ' + last.d
          + '، والتشتت بينهم ' + n1(sp(last)) + '°م (' + n0(last.lo) + ' حتى ' + n0(last.hi) + '°م)'
          + (grow == null ? '.' : grow > 1 ? '، وهو أكبر بـ' + n1(grow) + '°م من اليوم ' + first.d + ' — يعني الثقة كتنقص مع الأفق.'
            : grow < -1 ? '، وهو أصغر بـ' + n1(-grow) + '°م من اليوم ' + first.d + ' — النماذج كتقارب.'
            : '، وهو بحال اليوم ' + first.d + ' — التشتت ثابت.')
          + ' النماذج اللي جاوبو: ' + last.n + '.';
        const near = rows.map(r => { const a = dayT(r.d); return { d: r.d, k: a.filter(v => Math.abs(v - r.med) <= 2).length, n: a.length }; });
        const n3 = near.find(x => x.d === 3) || near[0], n15 = near[near.length - 1];
        agreeLine = 'داخل ±2°م من الوسيط: ' + n3.k + ' من ' + n3.n + ' نماذج فاليوم ' + n3.d + '، و' + n15.k + ' من ' + n15.n + ' فاليوم ' + n15.d + '.';
        const warm = dayT(15).filter(v => v > med(dayT(15)) + 1).length, cool = dayT(15).filter(v => v < med(dayT(15)) - 1).length;
        scenLine = 'فاليوم ' + last.d + ': ' + warm + ' نماذج أدفأ بـ+1°م من الوسيط، ' + cool + ' أبرد بـ−1°م، و'
          + (last.n - warm - cool) + ' حول الوسيط. السيناريو الأرجح هو اللي فيه أكبر عدد، ماشي اللي كنختارو.';
      }
    }
    if (ens && ens.hourly && ens.hourly.time) {
      const t = ens.hourly.time, pick = d => Math.min(t.length - 1, d * 24);
      const mem = Object.keys(ens.hourly).filter(k => k.indexOf('temperature_2m') === 0).map(k => ens.hourly[k]).filter(Boolean);
      const at = d => mem.map(c => c[pick(d)]).filter(v => v != null && isFinite(v));
      const conf = d => { const a = at(d); const m = med(a); if (m == null || !a.length) return null; return { k: a.filter(v => Math.abs(v - m) <= 2).length, n: a.length, med: m }; };
      const c1 = conf(1), c8 = conf(8), c15 = conf(15);
      if (c1 && c15) {
        confLine = 'نسبة الاتفاق بين أعضاء المجموعة (ECMWF ENS، ' + c1.n + ' عضو) على درجة داخل ±2°م من وسيطهم: '
          + Math.round(c1.k / c1.n * 100) + '% فاليوم 1'
          + (c8 ? '، ' + Math.round(c8.k / c8.n * 100) + '% فاليوم 8' : '')
          + '، ' + Math.round(c15.k / c15.n * 100) + '% فاليوم 15. النسبة كتقيس اتفاق الأعضاء على درجة اليوم، ماشي دقة مضمونة.';
      }
    }

    out.push(head(where));
    out.push('<div class="pt-when">' + when + ' · النقطة ' + Math.abs(la) + '°' + (la >= 0 ? 'N' : 'S') + ' ' + Math.abs(lo) + '°' + (lo >= 0 ? 'E' : 'W') + '</div>');
    out.push('<div class="pt-big"><b>الأفق المتوسط: 15 يوم</b><span>درجة الحرارة عند هاد النقطة</span></div>');
    if (detErr) out.push('<div class="ua-note">ما قدرناش نجيبو النماذج (' + detErr + ')، فما كنكتبوش قراءة.</div>');
    else {
      if (spreadLine) out.push('<p class="an-p">' + spreadLine + '</p>');
      if (agreeLine) out.push('<p class="an-p">' + agreeLine + '</p>');
      if (confLine) out.push('<p class="an-p">' + confLine + '</p>');
      else if (ensErr) out.push('<p class="an-p">ما توفراتش أعضاء المجموعة (' + ensErr + ')، فما كنعطيوش نسبة ثقة.</p>');
      if (scenLine) out.push('<p class="an-p">' + scenLine + '</p>');
    }

    // ---------- the three months ----------
    out.push('<div class="pt-big"><b>التلاتة شهور</b><span>اتجاه شهري مقابل معدل 1991-2020</span></div>');
    if (seasErr || !seas || !seas.daily) out.push('<div class="ua-note">ما قدرناش نجيبو SEAS5 (' + (seasErr || 'بلا معطيات') + ').</div>');
    else {
      const dt = seas.daily.time;
      const memT = Object.keys(seas.daily).filter(k => k.indexOf('temperature_2m_mean_member') === 0).map(k => seas.daily[k]);
      const memP = Object.keys(seas.daily).filter(k => k.indexOf('precipitation_sum_member') === 0).map(k => seas.daily[k]);
      const ctlT = seas.daily.temperature_2m_mean, ctlP = seas.daily.precipitation_sum;
      // monthly normals from ERA5 1991-2020
      const normals = {};
      if (norm && norm.daily && norm.daily.time) {
        const nt = norm.daily.time, nT = norm.daily.temperature_2m_mean, nP = norm.daily.precipitation_sum;
        for (let i = 0; i < nt.length; i++) {
          const m = nt[i].slice(5, 7);
          if (!normals[m]) normals[m] = { t: [], p: 0, days: 0 };
          if (nT[i] != null) { normals[m].t.push(nT[i]); }
          if (nP[i] != null) normals[m].p += nP[i];
          normals[m].days++;
        }
      }
      const months = {};
      for (let i = 0; i < dt.length; i++) {
        const m = dt[i].slice(0, 7);
        if (!months[m]) months[m] = { t: [], p: 0, i: [] };
        months[m].i.push(i);
      }
      const list = Object.keys(months).sort().slice(0, 3);
      if (!list.length) out.push('<div class="ua-note">SEAS5 رجع بلا أيام.</div>');
      else {
        out.push('<table class="ua-t"><thead><tr><th>الشهر</th><th>درجة</th><th>المعدل</th><th>الفرق</th><th>فوق المعدل</th><th>مطر (مم)</th></tr></thead><tbody>');
        for (const m of list) {
          const idx = months[m].i;
          const tmean = med(idx.map(i => ctlT[i]));
          const psum = idx.reduce((a, i) => a + (ctlP[i] || 0), 0);
          const nm = normals[m.slice(5, 7)];
          const nT = nm && nm.t.length ? nm.t.reduce((a, b) => a + b, 0) / nm.t.length : null;
          const nP = nm ? nm.p / (nm.days / 30.4) : null;
          // share of members above the normal: the honest confidence for this month
          let share = null, nMem = 0;
          if (nT != null && memT.length) {
            const per = memT.map(c => med(idx.map(i => c[i]))).filter(v => v != null);
            nMem = per.length;
            if (nMem) share = Math.round(per.filter(v => v > nT).length / nMem * 100);
          }
          out.push('<tr><td>' + AR[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4) + '</td>'
            + '<td dir="ltr">' + n1(tmean) + '°</td>'
            + '<td dir="ltr">' + n1(nT) + '°</td>'
            + '<td dir="ltr" class="' + (tmean != null && nT != null ? (tmean > nT ? 'pos' : 'neg') : '') + '">' + (tmean != null && nT != null ? sg(tmean - nT) : '—') + '</td>'
            + '<td dir="ltr">' + (share == null ? '—' : share + '% (' + nMem + ')') + '</td>'
            + '<td dir="ltr">' + n0(psum) + (nP ? ' / ' + n0(nP) : '') + '</td></tr>');
        }
        out.push('</tbody></table>');
        out.push('<p class="an-p">الدرجة والمطر من SEAS5 (51 عضو). «فوق المعدل» = حصة الأعضاء اللي شهريتهم أعلى من معدل 1991-2020 من ERA5 فهاد النقطة، والعدد بين قوسين هو عدد الأعضاء اللي حسبناهم. المطر: مجموع SEAS5 / معدل الشهر.</p>');
        if (normErr) out.push('<p class="an-p">ما توفرش معدل 1991-2020 (' + normErr + ')، فالفرق والعمود «فوق المعدل» بلا قيمة.</p>');
      }
    }
    out.push('<p class="an-p" style="opacity:.75">المصادر: Open-Meteo forecast (8 نماذج) · ECMWF ENS (51 عضو) · ECMWF SEAS5 (51 عضو) · ERA5 معدل 1991-2020. كل رقم فهاد الصفحة محسوب من هاد الطلبات، وما كاين حتى رقم مقدّر.</p>');

    s.innerHTML = out.join('');
    wire(s);
    s.scrollTop = 0;
  }

  window.openAna = (lat, lon, label, modelKey) => { run(lat, lon, label, modelKey).catch(e => {
    const s = sheetEl(); s.classList.add('on');
    s.innerHTML = head('خطأ') + '<div class="pt-load">تعذر: ' + (e && e.message ? e.message : e) + '</div>'; wire(s);
  }); };
})();

})();

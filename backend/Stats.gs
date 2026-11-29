/* =====================================================================
   B0DY · Coach app v2 — Stats.gs
   Thêm file này vào project Apps Script "B0DY Discord KPI" (cạnh Code.gs, Logbook.gs).
   Cung cấp:
     1. statsApi_(body)   — action "stats": buổi dạy theo ngày trong tháng, số buổi/khách, hoa hồng (tab COMMISSION),
                            v2.7: hoa hồng TỪNG BUỔI 2 tháng (sess · comMon · comFrom), w8/n28/lastAll + plan cho Khách tập chậm,
                            lịch sử set theo bài (sheet "Khách của <coach>") cho trang chủ + Hiệu suất tập.
     2. installLibrary()  — ghi thư viện bài tập mới (64 bài · Tên · Nhóm · Vùng · id) vào tab "Bài tập". Chạy tay MỘT lần.
   Nối vào api_() trong Code.gs:   case 'stats': return statsApi_(body);
   Sau khi dán: Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy (bắt buộc, nếu không /exec vẫn chạy code cũ).
   ===================================================================== */
var STATS_BA_ID  = '1QCsIqBHYqqyVYohs9syWt3jT8_wb1JQRbWZp6YF1V14';   // [B0DY Studio] BA
var STATS_CDB_ID = '19iWnTT5eWFKCJ9Mnzuv_pcF1MMH4XGnx60Uc0OXMmeM';   // [B0DY Studio] Customer database
var STATS_TZ     = 'Asia/Ho_Chi_Minh';

/* ---- coach theo PIN (COACH_PINS = JSON {"Tên coach":"PIN"} trong Script Properties) ---- */
function statsCoach_(pin){
  try{
    var map = JSON.parse(PropertiesService.getScriptProperties().getProperty('COACH_PINS') || '{}');
    for (var name in map) if (String(map[name]) === String(pin || '')) return name;
  }catch(e){}
  return null;
}
/* Tên coach trong SESSION LOG có thể mang hậu tố "(giai đoạn 1)" → so theo phần trước dấu ngoặc, không phân biệt hoa thường. */
function statsCoachKey_(s){ return String(s || '').split('(')[0].trim().toLowerCase(); }

/* ---- v2.9 (08/10/2026) — file BA thêm cột lề A trống ở mọi sheet ⇒ không đọc theo số cột cố định nữa,
        dò vị trí bảng theo TIÊU ĐỀ. Chạy được cả bố cục cũ (SESSION LOG: Ngày ở B) lẫn mới (Ngày ở C).
        Không thấy tiêu đề → giữ đúng số cũ (Ngày B · Coach E · Học viên G · Mã HV H · Trạng thái K · Ký điện tử N · dữ liệu từ dòng 5). ---- */
function statsLogCols_(log){
  var o = { r1: 5, d: 1, co: 4, n: 6, id: 7, st: 10, sig: 13, q: -1, mr: -1 };
  try {
    var nr = Math.min(10, Math.max(1, log.getLastRow())), nc = Math.min(30, Math.max(1, log.getLastColumn()));
    var v = log.getRange(1, 1, nr, nc).getValues();
    for (var r = 0; r < nr; r++) {
      var h = v[r].map(function (x) { return lbNorm_(x); }), d = h.indexOf('ngay'), n = h.indexOf('hoc vien');
      if (d < 0 || n < 0) continue;
      o = { r1: r + 2, d: d, co: h.indexOf('coach'), n: n, id: h.indexOf('ma hv'), st: h.indexOf('trang thai'), sig: h.indexOf('ky dien tu'),
            q: h.indexOf('_makh') >= 0 ? h.indexOf('_makh') : h.indexOf('ma kh'), mr: h.indexOf('_mrow') };
      /* v2.12: "_mrow" (dòng MEMBERS sheet đã tra) · cột NHẬP mã khách lúc check-in. v2.13 (30/10): cột nhập là "_makh" (ẩn);
         "Mã KH" nay là CÔNG THỨC hiển thị như Coach / Mã HV / Loại — không ghi vào. Chưa có "_makh" → "Mã KH" như v2.12. */
      if (o.co < 0) o.co = d + 3; if (o.id < 0) o.id = n + 1; if (o.st < 0) o.st = d + 9; if (o.sig < 0) o.sig = d + 12;
      break;
    }
  } catch (e) {}
  o.w = Math.max(o.d, o.co, o.n, o.id, o.st, o.sig, o.q, o.mr) + 1;     /* đọc từ cột 1 tới cột xa nhất cần dùng */
  return o;
}
/* số cột đọc an toàn: không vượt lưới của sheet (Apps Script ném lỗi nếu range ra ngoài lưới) */
function statsW_(sh, want){ var m = (typeof sh.getMaxColumns === 'function') ? sh.getMaxColumns() : sh.getLastColumn(); return Math.max(1, Math.min(want, m || want)); }
/* bảng có tiêu đề `want` (bỏ dấu, chữ thường) ở hàng nào, cột nào — tìm trong 4 cột đầu. Không thấy → { r: -1, c: 0 } (bố cục cũ). */
function statsHdrAt_(vals, want){
  for (var r = 0; r < vals.length; r++) for (var c = 0; c < Math.min(4, vals[r].length); c++) if (lbNorm_(vals[r][c]) === want) return { r: r, c: c };
  return { r: -1, c: 0 };
}

/* ---- ngày → 'yyyy-MM-dd' (nhận Date, 'M/d/yyyy', 'dd/MM/yy', 'yyyy-MM-dd') ---- */
function statsIso_(v, tz){
  if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, tz || STATS_TZ, 'yyyy-MM-dd');
  var s = String(v || '').trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) {
    var a = +m[1], b = +m[2], y = m[3].length === 2 ? 2000 + (+m[3]) : +m[3];
    // SESSION LOG cột B ghi 'M/d/yyyy' (US); ô hiển thị 'dd/MM/yy' (VN). Phân biệt: 4 số năm = US, 2 số năm = VN.
    var mo = m[3].length === 4 ? a : b, d = m[3].length === 4 ? b : a;
    if (mo > 12) { var t = mo; mo = d; d = t; }
    return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
  }
  return '';
}
function statsMonthLabel_(v){   // "September, 2026" | Date | "2026-09" → "2026-09"
  if (v instanceof Date) return Utilities.formatDate(v, STATS_TZ, 'yyyy-MM');
  var s = String(v || ''), m;
  if ((m = s.match(/(\d{4})-(\d{2})/))) return m[1] + '-' + m[2];
  var months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  var mm = s.toLowerCase().match(/([a-z]+)\D+(\d{4})/);
  if (mm && months.indexOf(mm[1]) >= 0) return mm[2] + '-' + ('0' + (months.indexOf(mm[1]) + 1)).slice(-2);
  return '';
}
function statsNum_(v){ if (typeof v === 'number') return v; var n = parseFloat(String(v || '').replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : n; }

/* =====================================================================
   v2.7 (06/10/2026) — trang Hoa hồng + trang Khách tập chậm
   ===================================================================== */
function statsDayN_(iso){ var p = String(iso).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5; }
function statsNIso_(n){ var d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
/* cửa sổ 8 tuần (thứ Hai → Chủ nhật), tuần cuối = tuần chứa hôm nay. s0 = thứ Hai của tuần đầu. */
function statsCtx_(today){ var tN = statsDayN_(today), dow = (new Date(tN * 864e5).getUTCDay() + 6) % 7, s0 = tN - dow - 49; return { today: today, tN: tN, s0: s0, w0: statsNIso_(s0) }; }
function statsPrevMonth_(month){ var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1; if (m < 1) { m = 12; y--; } return y + '-' + ('0' + m).slice(-2); }
/* v2.27: ngày cuối của tháng 'yyyy-MM' · khoảng tính tempo KPI: tháng này → [ngày 1, hôm nay], tháng đã qua → cả tháng */
function statsMonthEnd_(month){ var y = +month.slice(0, 4), m = +month.slice(5, 7); return statsNIso_(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) / 864e5 - 1); }
function statsTkTo_(month, today){ return month === today.slice(0, 7) ? today : (month < today.slice(0, 7) ? statsMonthEnd_(month) : ''); }
/* một buổi ngày d của khách → w8 (số buổi mỗi tuần, 8 tuần) · n28 (28 ngày tính cả hôm nay) · lastAll (buổi gần nhất, tính cả hôm nay)
   v2.26 (19/11/2026): tham số vg = dòng "Vắng". Hai bộ đếm:
     w8 · n28 · lastAll  = NHỊP TẬP, chỉ buổi tập thật (hiển thị "Tempo hiện tại" + biểu đồ 8 tuần — giữ nguyên luật v2.14)
     w8c · n28c          = NHỊP TIÊU GÓI, gồm cả Vắng (dùng cho dự báo dư/mất buổi, vì MEMBERS "Còn lại" = Số buổi − (Đã tập + Vắng)) */
function statsPcAdd_(pc, d, ctx, vg){
  var n = statsDayN_(d); if (!(n <= ctx.tN)) return;
  if (!pc.w8) pc.w8 = [0, 0, 0, 0, 0, 0, 0, 0];
  if (!pc.w8c) pc.w8c = [0, 0, 0, 0, 0, 0, 0, 0];
  var k = n >= ctx.s0 ? Math.floor((n - ctx.s0) / 7) : -1, in28 = n > ctx.tN - 28;
  if (k >= 0) pc.w8c[k]++;
  if (in28) pc.n28c = (pc.n28c || 0) + 1;
  if (vg) return;
  if (k >= 0) pc.w8[k]++;
  if (in28) pc.n28 = (pc.n28 || 0) + 1;
  if (!pc.lastAll || d > pc.lastAll) pc.lastAll = d;
}
/* v2.7.1: giờ KÝ THẬT trên app — cột "Ký điện tử" "app 08:12 · ký: Quyết" → "08:12" (dòng nhập tay, không có vết app → '')
   01/11/2026: check-in ở kiosk ghi "kiosk 08:12 · ký: Quyết" → cũng là giờ ký thật */
function statsSigned_(v){
  var m = String(v || '').match(/(?:app|kiosk)\s+(\d{1,2}):(\d{2})/i); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
/* MEMBERS — mã HV · tên · đơn giá buổi · coach · buổi/tuần · người bán gói · ngày bán hộ · còn lại. Tìm cột theo tên (bỏ dấu). */
function statsMem_(ba){
  var sh = ba.getSheetByName('MEMBERS'); if (!sh) return null;
  var hr = (typeof memHdrRow_ === 'function') ? memHdrRow_(sh) : 5, lastC = sh.getLastColumn();
  var hdr = sh.getRange(hr, 1, 1, lastC).getValues()[0].map(function (h) { return lbNorm_(h); });
  function col(){ for (var a = 0; a < arguments.length; a++) { var i = hdr.indexOf(arguments[a]); if (i >= 0) return i; } return -1; }
  var iId = col('#', 'ma', 'ma hv'), iName = col('ten'), iPrice = col('don gia buoi', 'don gia'), iCoach = col('coach'), iPlan = col('buoi/tuan'),
      iSeller = col('nguoi ban goi'), iSold = col('ngay ban ho', 'ngay ky'), iLeft = col('con lai'), iDur = col('buoi du'),   /* 07/10: cột "Ngày bán hộ" đổi tên "Ngày ký" · v2.26: "Buổi dư" = buổi mất khi hết hạn */
      iStart = col('ngay bat dau'), iEnd = col('ngay ket thuc'), iExp = col('ngay het han');                                  /* v2.27: tempo KPI (khách-tuần) */
  if (iName < 0) return null;
  var out = { byId: {}, byName: {}, rows: [] };
  var last = (typeof admLastRow_ === 'function') ? admLastRow_(sh, iName + 1, hr + 1) : sh.getLastRow();
  if (last <= hr) return out;
  var v = sh.getRange(hr + 1, 1, last - hr, lastC).getValues(), tz = ba.getSpreadsheetTimeZone();
  for (var r = 0; r < v.length; r++) {
    var x = v[r], name = String(x[iName] || '').trim(); if (!name) continue;
    var m = { r: r + 1, id: iId >= 0 ? String(x[iId]).trim() : '', name: name, price: iPrice >= 0 ? statsNum_(x[iPrice]) : 0, coach: iCoach >= 0 ? String(x[iCoach] || '').trim() : '',
      plan: iPlan >= 0 ? statsNum_(x[iPlan]) : 0, seller: iSeller >= 0 ? String(x[iSeller] || '').trim() : '', sold: iSold >= 0 ? statsIso_(x[iSold], tz) : '', left: iLeft >= 0 ? statsNum_(x[iLeft]) : 0,
      dur: iDur >= 0 ? statsNum_(x[iDur]) : 0,
      start: iStart >= 0 ? statsIso_(x[iStart], tz) : '', end: iEnd >= 0 ? statsIso_(x[iEnd], tz) : '', exp: iExp >= 0 ? statsIso_(x[iExp], tz) : '' };
    if (m.id) out.byId[m.id] = m;
    (out.byName[name] = out.byName[name] || []).push(m);
    out.rows.push(m);
  }
  return out;
}
/* buổi không có mã HV → dòng MEMBERS cùng tên, ưu tiên cùng coach + còn buổi */
function statsMemByName_(mem, name, key){
  var l = mem.byName[name] || []; if (!l.length) return null;
  var best = null; l.forEach(function (m) { var s = (statsCoachKey_(m.coach) === key ? 2 : 0) + (m.left > 0 ? 1 : 0); if (!best || s >= best.s) best = { s: s, m: m }; });
  return best.m;
}
/* v2.27 (29/11/2026) — TEMPO KPI, chủ studio chốt: tempo = buổi "Đã tập" ÷ khách-tuần, chỉ "Đã tập" (không Vắng, không buổi dư).
   Khách-tuần = Σ mỗi NGƯỜI số ngày có gói còn hiệu lực trong [from, to] ÷ 7 (người có hai gói chồng ngày chỉ tính một lần).
   Gói hiệu lực từ "Ngày bắt đầu" tới "Ngày hết hạn"; gói đã tập HẾT buổi (còn lại 0, buổi dư 0) dừng ở "Ngày kết thúc" (buổi cuối).
   Gói hết hạn còn buổi dư tính ĐỦ tới ngày hết hạn — khách bỏ tập phải kéo tempo xuống, không được rơi khỏi mẫu số.
   keep(m) lọc dòng MEMBERS (coach: dòng của coach đó · Admin: mọi dòng). Trả { from, to, d: tổng ngày-khách, k: số người }; n do nơi gọi đếm. */
function statsTempoKpi_(mem, I, from, to, keep){
  var out = { from: from, to: to, d: 0, k: 0 };
  if (!mem || !from || !to || to < from) return out;
  var f = statsDayN_(from), t = statsDayN_(to), per = {};
  mem.rows.forEach(function (m) {
    if (keep && !keep(m)) return;
    if (!m.start) return;
    var e = m.exp || '';
    if (!(m.left > 0) && !(m.dur > 0) && m.end) e = e && e < m.end ? e : m.end;   /* tập hết gói → dừng ở buổi cuối */
    if (!e) e = m.left > 0 ? to : '';
    if (!e) return;
    var a = Math.max(statsDayN_(m.start), f), b = Math.min(statsDayN_(e), t);
    if (isNaN(a) || isNaN(b) || b < a) return;
    var x = I && I.byMrow ? I.byMrow[m.r] : null, k = x ? 'p:' + x.P.pid : 'n:' + lbNorm_(m.name), s = per[k] || (per[k] = {});
    for (var n = a; n <= b; n++) s[n] = 1;
  });
  for (var k in per) { out.k++; out.d += Object.keys(per[k]).length; }
  return out;
}
/* % hoa hồng theo coach — tab " ⚙️ 2" (Coach · Giai đoạn · % Com) */
function statsPct_(ba){
  var sh = null, out = {};
  ba.getSheets().forEach(function (s) { var n = s.getName().replace(/\s+/g, ''); if (!sh && n.indexOf('⚙') >= 0 && /2$/.test(n)) sh = s; });
  if (!sh) return out;
  var v = sh.getRange(1, 1, Math.min(Math.max(sh.getLastRow(), 1), 40), statsW_(sh, 6)).getValues();
  var at = statsHdrAt_(v, 'coach'), c = at.c, cp = at.r >= 0 ? v[at.r].map(function (x) { return lbNorm_(x); }).indexOf('% com') : -1;
  if (cp < 0) cp = c + 2;                                              /* v2.9: Coach · Giai đoạn · % Com — dò theo tiêu đề (cột lề A) */
  v.forEach(function (r) {
    var k = String(r[c] || '').trim(), p = r[cp]; if (k && typeof p === 'number' && p > 0 && p < 1) out[k] = p;
  });
  return out;
}
function statsPctOf_(pct, name, fallback){
  name = String(name || '').trim(); if (name in pct) return pct[name];
  var k = statsCoachKey_(name); for (var n in pct) if (n.indexOf('(') < 0 && statsCoachKey_(n) === k) return pct[n];
  return fallback || 0;
}

function statsApi_(body){
  var coach = statsCoach_(body.pin);
  if (!coach) return { ok: false, error: 'sai_pin' };
  var month = /^\d{4}-\d{2}$/.test(String(body.month || '')) ? body.month : Utilities.formatDate(new Date(), STATS_TZ, 'yyyy-MM');
  var today = Utilities.formatDate(new Date(), STATS_TZ, 'yyyy-MM-dd');
  var out = { ok: true, coach: coach, month: month, days: {}, monthTotal: 0, perClient: {}, com: null, hist: {}, today: today };
  var ba = SpreadsheetApp.openById(STATS_BA_ID), tz = ba.getSpreadsheetTimeZone();

  /* 1. SESSION LOG: buổi "Đã tập" của coach — theo ngày trong tháng + theo khách (số buổi tháng, buổi gần nhất)
        v2.7: + w8/n28/lastAll mỗi khách (trang Khách tập chậm) + danh sách buổi 2 tháng (trang Hoa hồng).
        Chỉ đọc tới dòng có ngày cuối cùng (cột B) — công thức kéo sẵn tới dòng 5.000 (bài học Admin.gs v2.4.1). */
  var log = ba.getSheetByName('SESSION LOG'), ctx = statsCtx_(today), cFrom = statsPrevMonth_(month) + '-01', raw = [], key = statsCoachKey_(coach);
  var tkFrom = month + '-01', tkTo = statsTkTo_(month, today), tkN = 0;   /* v2.27: tempo KPI */
  out.w0 = ctx.w0; out.comFrom = cFrom;
  /* v2.12: khách = NGƯỜI (cột P / Q / tên duy nhất); khoá perClient · plan · hist = key của app (cùng luật lệnh 'coach') */
  var I = idRead_(ba), cn = lbNorm_(coach), keyOf = idScopeKeys_(I, function (x) { return lbNorm_(x.coach) === cn; });
  if (log) {
    var L = statsLogCols_(log);                                       /* v2.9: cột theo tiêu đề (cột lề A) */
    var nLog = (typeof admLastRow_ === 'function') ? admLastRow_(log, L.d + 1, 1) : log.getLastRow();
    var vals = nLog > 0 ? log.getRange(1, 1, nLog, L.w).getValues() : [];
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i], d = statsIso_(r[L.d], tz), name = String(r[L.n] || '').trim(), st = String(r[L.st] || '');
      if (!d || !name || statsCoachKey_(r[L.co]) !== key) continue;
      /* v2.14 (11/11/2026): "Vắng" (khách đặt lịch mà không đến) = buổi tính tiền như "Đã tập" — cùng luật file BA:
         vào số buổi đã dạy (days · monthTotal) và hoa hồng (sess có v:1 · comMon). KHÔNG vào nhịp tập của khách
         (perClient m · last · w8 · n28 — trang Tempo, "buổi tập gần nhất": chỉ buổi tập thật). absent = khách vắng HÔM NAY. */
      var vg = lbIsAbsent_(st);
      if (st.indexOf('ã tập') < 0 && !vg) continue;                // chỉ buổi đã tập / vắng (cột Trạng thái)
      var who = idKeyOf_(keyOf, idOfLog_(I, L.mr >= 0 ? r[L.mr] : '', L.q >= 0 ? r[L.q] : '', name), name);
      var pc = out.perClient[who] || (out.perClient[who] = { m: 0, last: '' });
      if (d.slice(0, 7) === month) { out.days[d] = (out.days[d] || 0) + 1; out.monthTotal++; if (!vg) pc.m++; }
      if (vg) { if (d === today) (out.absent || (out.absent = [])).push(who); }
      else { if (d < today && d > pc.last) pc.last = d; }
      statsPcAdd_(pc, d, ctx, vg);                                     /* v2.26: Vắng vào w8c/n28c (nhịp tiêu gói), không vào w8/n28 */
      if (!vg && d >= tkFrom && d <= tkTo) tkN++;                      /* v2.27: tempo KPI — chỉ "Đã tập" */
      if (d >= cFrom && d <= today) raw.push({ d: d, t: statsSigned_(r[L.sig]), n: name, id: String(r[L.id] || '').trim(), co: String(r[L.co] || '').trim(), r: i, v: vg ? 1 : 0 });
    }
  }

  /* 1b. v2.7 — hoa hồng từng buổi (tháng trước + tháng này) = đơn giá buổi (MEMBERS theo mã HV) × % coach (tab ⚙️ 2),
         bán hộ = đơn giá buổi gói bán × % coach, tính vào ngày bán — cùng công thức tab COM. Buổi tập/tuần cho trang Khách tập chậm. */
  try {
    var mem = statsMem_(ba), pct = statsPct_(ba), myPct = statsPctOf_(pct, coach, 0), sess = [], mon = {};
    mon[statsPrevMonth_(month)] = 0; mon[month] = 0;
    raw.forEach(function (x) {
      var m = mem ? (mem.byId[x.id] || statsMemByName_(mem, x.n, key)) : null;
      var c = (m ? m.price : 0) * statsPctOf_(pct, x.co || coach, myPct);
      var e1 = { d: x.d, t: x.t, n: x.n, c: Math.round(c), r: x.r }; if (x.v) e1.v = 1;
      sess.push(e1);
      mon[x.d.slice(0, 7)] = (mon[x.d.slice(0, 7)] || 0) + c;
    });
    if (mem) mem.rows.forEach(function (m) {
      if (!m.sold || m.sold < cFrom || m.sold > today) return;
      if (statsCoachKey_(m.seller) !== key || statsCoachKey_(m.coach) === key) return;
      var c = m.price * myPct;
      sess.push({ d: m.sold, t: '', n: m.name, c: Math.round(c), b: 1, r: 1e9 });
      mon[m.sold.slice(0, 7)] = (mon[m.sold.slice(0, 7)] || 0) + c;
    });
    /* v2.7.1: trong ngày giữ ĐÚNG thứ tự dòng SESSION LOG; bán hộ cuối ngày */
    sess.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : ((a.b || 0) - (b.b || 0)) || (a.r - b.r) || a.n.localeCompare(b.n, 'vi'); });
    sess.forEach(function (x) { delete x.r; });
    for (var mk in mon) mon[mk] = Math.round(mon[mk]);
    out.sess = sess; out.comMon = mon;
    if (mem) { out.plan = {}; out.dur = {}; mem.rows.forEach(function (m) { if (statsCoachKey_(m.coach) !== key) return; var x = I.byMrow[m.r], k = idKeyOf_(keyOf, x ? x.P : null, m.name);
      if (!(k in out.plan) || m.left > 0) out.plan[k] = m.plan;
      if (!(m.left > 0) && m.dur > 0) out.dur[k] = Math.max(out.dur[k] || 0, m.dur);   /* v2.26: buổi mất của gói đã kết thúc (nhóm "Đã mất buổi") */ }); }
  } catch (err0) { out.comError = String(err0).slice(0, 200); }
  /* 1c. v2.27 — tempo KPI của coach: buổi "Đã tập" tháng này ÷ khách-tuần (dòng MEMBERS của coach) */
  try { var tk = statsTempoKpi_(mem || statsMem_(ba), I, tkFrom, tkTo, function (m) { return statsCoachKey_(m.coach) === key; }); tk.n = tkN; out.tk = tk; }
  catch (errK) { out.tkError = String(errK).slice(0, 200); }

  /* 2. COMMISSION: dòng của coach trong "TỔNG HỢP THEO COACH", cột Σ Hoa hồng (H). Tháng = ô "THÁNG:". */
  var com = ba.getSheetByName('COMMISSION') || ba.getSheetByName('COM');
  if (com) {
    var cv = com.getRange(1, 1, Math.max(1, Math.min(com.getLastRow(), 60)), statsW_(com, 11)).getValues(), comMonth = '', total = null, key2 = statsCoachKey_(coach);
    var c0 = statsHdrAt_(cv, 'coach').c;                              /* v2.9: cột "Coach" (A cũ · B khi có cột lề) */
    for (var j = 0; j < cv.length; j++) {
      var row = cv[j];
      if (!comMonth && /THÁNG/i.test(String(row[c0]))) comMonth = statsMonthLabel_(row[c0 + 1]);
      if (statsCoachKey_(row[c0]) === key2 && row[c0 + 1] !== '' && total === null) total = statsNum_(row[c0 + 7]);
    }
    if (total !== null) out.com = { month: comMonth || month, total: total };
  }

  /* 3. Lịch sử set theo bài — sheet "Khách của <coach>" (id · Ghi lúc · Ngày · Khách · Buổi # · Loại · Buổi tập · Bài tập · Set # · KG · REP · Đạt)
        v2.8: MỘT set cao nhất mỗi ngày, 24 ngày gần nhất mỗi khách × bài (trước: 24 SET → chỉ ~5–8 ngày);
        + tab "Tổng hợp bài" (ngày đã chuyển sang file lưu trữ — Archive.gs), chỉ dòng của coach này. */
  try {
    var cdb = SpreadsheetApp.openById(STATS_CDB_ID), ctz = cdb.getSpreadsheetTimeZone(), acc = {}, sh = cdb.getSheetByName('Khách của ' + coach);
    var whoOf = function (code, nm) { return idKeyOf_(keyOf, idOfLog_(I, 0, code, nm), nm); };
    if (sh && sh.getLastRow() > 1) statsHistRows_(acc, sh.getRange(2, 1, sh.getLastRow() - 1, statsW_(sh, 19)).getValues(), ctz, whoOf);
    statsHistSum_(acc, cdb.getSheetByName(STATS_SUM), ctz, function (c) { return statsCoachKey_(c) === key; }, whoOf);
    out.hist = statsHistOut_(acc);
  } catch (err) { out.histError = String(err); }
  return out;
}

/* ---- v2.8 — Hiệu suất tập: set cao nhất mỗi ngày (cùng luật perfDays của app: Đạt trước, nặng hơn, nhiều rep hơn) ---- */
var STATS_SUM = 'Tổng hợp bài', STATS_HIST_DAYS = 24;
function statsOk_(v) { return (v === 1 || v === true || /^(1|true|x|✓)$/i.test(String(v))) ? 1 : 0; }
function statsHistAdd_(acc, who, ex, d, kg, rep, ok) {
  var byEx = acc[who] || (acc[who] = {}), byD = byEx[ex] || (byEx[ex] = {}), c = { d: d, kg: kg, rep: rep, ok: ok }, cur = byD[d];
  if (!cur || ((c.ok - cur.ok) || (c.kg - cur.kg) || (c.rep - cur.rep)) > 0) byD[d] = c;
}
/* dòng tab coach (A..S) — v2.12: whoOf(Mã KH cột S, tên) → khoá app của người (không có thì theo tên như cũ) */
function statsHistRows_(acc, hv, tz, whoOf) {
  for (var k = 0; k < hv.length; k++) {
    var h = hv[k]; if (String(h[5]) !== 'SET') continue;
    var nm = String(h[3] || '').trim(), who = whoOf ? whoOf(h[18], nm) : nm, ex = String(h[7] || '').trim(), dd = statsIso_(h[2], tz);
    if (!who || !ex || !dd) continue;
    statsHistAdd_(acc, who, ex, dd, statsNum_(h[9]), statsNum_(h[10]), statsOk_(h[11]));
  }
}
/* tab "Tổng hợp bài": Ngày · Khách · Bài tập · KG · REP · Đạt · Số set · Số set đạt · Khối lượng · Coach */
function statsHistSum_(acc, sh, tz, keep, whoOf) {
  if (!sh || sh.getLastRow() < 2) return;
  sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues().forEach(function (r) {
    var nm = String(r[1] || '').trim(), who = whoOf ? whoOf('', nm) : nm, ex = String(r[2] || '').trim(), d = statsIso_(r[0], tz);
    if (!who || !ex || !d || (keep && !keep(r[9]))) return;
    statsHistAdd_(acc, who, ex, d, statsNum_(r[3]), statsNum_(r[4]), statsOk_(r[5]));
  });
}
function statsHistOut_(acc) {
  var out = {};
  for (var w in acc) { out[w] = {}; for (var e in acc[w]) {
    var a = []; for (var d in acc[w][e]) a.push(acc[w][e][d]);
    a.sort(function (p, q) { return p.d < q.d ? 1 : p.d > q.d ? -1 : 0; });
    out[w][e] = a.slice(0, STATS_HIST_DAYS);
  } }
  return out;
}

/* =====================================================================
   THƯ VIỆN BÀI TẬP — b0dy-exercise-library v1 (Tên · Nhóm · Vùng · id)
   Chạy installLibrary() MỘT lần: ghi đè tab "Bài tập" trong Customer database.
   Cột A/B giữ đúng nghĩa cũ (Tên/Nhóm) nên action "coach" hiện có đọc được ngay.
   ===================================================================== */
var STATS_LIBRARY = [
  ['Lat Pulldown (Wide Pronated Grip)','Lat Pulldown','Back','lat-pulldown-wide-pronated-grip'],
  ['Lat Pulldown (Medium Supinated Grip)','Lat Pulldown','Back','lat-pulldown-medium-supinated-grip'],
  ['Lat Pulldown (Neutral Grip)','Lat Pulldown','Back','lat-pulldown-neutral-grip'],
  ['Seated Cable Row (Close Neutral Grip)','Row','Back','seated-cable-row-close-neutral-grip'],
  ['Seated Cable Row (Wide/Medium Pronated Grip)','Row','Back','seated-cable-row-wide-medium-pronated-grip'],
  ['DB Bent-Over Row','Row','Back','db-bent-over-row'],
  ['T-Bar Row','Row','Back','t-bar-row'],
  ['Incline DB Press (15°)','Incline Press','Chest','incline-db-press-15deg'],
  ['Incline DB Press (35°)','Incline Press','Chest','incline-db-press-35deg'],
  ['Incline BB Press (35°)','Incline Press','Chest','incline-bb-press-35deg'],
  ['Push-Up','Push-Up','Chest','push-up'],
  ['Incline Push-Up','Push-Up','Chest','incline-push-up'],
  ['Weighted Push-Up','Push-Up','Chest','weighted-push-up'],
  ['Ring Push-Up','Push-Up','Chest','ring-push-up'],
  ['Standing BB Overhead Press','Overhead Press','Shoulders','standing-bb-overhead-press'],
  ['Seated DB Shoulder Press (65°)','Overhead Press','Shoulders','seated-db-shoulder-press-65deg'],
  ['Arnold Press','Overhead Press','Shoulders','arnold-press'],
  ['Scott Press','Overhead Press','Shoulders','scott-press'],
  ['DB Lateral Raise','Lateral Raise','Shoulders','db-lateral-raise'],
  ['Single-Arm Cable Lateral Raise','Lateral Raise','Shoulders','single-arm-cable-lateral-raise'],
  ['Chest-Supported DB Rear Delt Raise (35°)','Rear Delt','Shoulders','chest-supported-db-rear-delt-raise-35deg'],
  ['Dual Cable Rear Delt Fly','Rear Delt','Shoulders','dual-cable-rear-delt-fly'],
  ['Incline DB Curl (65°)','Biceps','Arms','incline-db-curl-65deg'],
  ['BB Curl','Biceps','Arms','bb-curl'],
  ['Reverse BB Curl','Biceps','Arms','reverse-bb-curl'],
  ['Alternating DB Curl (Offset Grip)','Biceps','Arms','alternating-db-curl-offset-grip'],
  ['Single-Arm Preacher Curl','Biceps','Arms','single-arm-preacher-curl'],
  ['DB Preacher Curl (Neutral Grip)','Biceps','Arms','db-preacher-curl-neutral-grip'],
  ['Cable Overhead Triceps Extension (Rope, Mid Pulley)','Triceps','Arms','cable-overhead-triceps-extension-rope-mid-pulley'],
  ['Lying BB Triceps Extension','Triceps','Arms','lying-bb-triceps-extension'],
  ['Lying DB Triceps Extension','Triceps','Arms','lying-db-triceps-extension'],
  ['Ring Triceps Extension','Triceps','Arms','ring-triceps-extension'],
  ['Cable Triceps Pushdown (Rope)','Triceps','Arms','cable-triceps-pushdown-rope'],
  ['Decline Knee Raise','Abs','Core','decline-knee-raise'],
  ['Hanging Leg Raise','Abs','Core','hanging-leg-raise'],
  ['Cable Crunch','Abs','Core','cable-crunch'],
  ['Ring Bent-Arm Pullover','Abs','Core','ring-bent-arm-pullover'],
  ['BB Back Squat','Squat','Legs','bb-back-squat'],
  ['BB Front Squat','Squat','Legs','bb-front-squat'],
  ['Zercher Squat','Squat','Legs','zercher-squat'],
  ['BB Hack Squat','Squat','Legs','bb-hack-squat'],
  ['DB Hack Squat','Squat','Legs','db-hack-squat'],
  ['Cyclist Squat','Squat','Legs','cyclist-squat'],
  ['Goblet Squat','Squat','Legs','goblet-squat'],
  ['DB Split Squat','Split Squat','Legs','db-split-squat'],
  ['BB Split Squat','Split Squat','Legs','bb-split-squat'],
  ['DB Bulgarian Split Squat','Split Squat','Legs','db-bulgarian-split-squat'],
  ['BB Bulgarian Split Squat','Split Squat','Legs','bb-bulgarian-split-squat'],
  ['Leg Extension','Leg Extension','Legs','leg-extension'],
  ['BB Romanian Deadlift','Hip Hinge','Legs','bb-romanian-deadlift'],
  ['DB Romanian Deadlift','Hip Hinge','Legs','db-romanian-deadlift'],
  ['Deficit Romanian Deadlift','Hip Hinge','Legs','deficit-romanian-deadlift'],
  ['Wide-Stance Good Morning','Hip Hinge','Legs','wide-stance-good-morning'],
  ['Good Morning','Hip Hinge','Legs','good-morning'],
  ['Lying Leg Curl','Leg Curl','Legs','lying-leg-curl'],
  ['Nordic Hamstring Curl','Leg Curl','Legs','nordic-hamstring-curl'],
  ['Glute-Ham Raise','Leg Curl','Legs','glute-ham-raise'],
  ['Hip Adduction Machine','Hip Adduction','Legs','hip-adduction-machine'],
  ['Hip Abduction Machine','Hip Abduction','Legs','hip-abduction-machine'],
  ['Glute Kickback','Glute Kickback','Legs','glute-kickback'],
  ['Standing Smith Calf Raise','Calf Raise','Legs','standing-smith-calf-raise'],
  ['Seated Smith Calf Raise','Calf Raise','Legs','seated-smith-calf-raise'],
  ['Soleus Push-Up','Calf Raise','Legs','soleus-push-up'],
  ['Johnson Calf Raise','Calf Raise','Legs','johnson-calf-raise']
];
function installLibrary(){
  var ss = SpreadsheetApp.openById(STATS_CDB_ID), sh = ss.getSheetByName('Bài tập') || ss.insertSheet('Bài tập');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    sh.clearContents();
    var rows = [['Tên', 'Nhóm', 'Vùng', 'id']].concat(STATS_LIBRARY);
    sh.getRange(1, 1, rows.length, 4).setValues(rows);
    sh.getRange(1, 1, 1, 4).setFontWeight('bold');
    sh.setFrozenRows(1);
  } finally { lock.releaseLock(); }
  Logger.log('Đã ghi ' + STATS_LIBRARY.length + ' bài vào tab "Bài tập"');
  return STATS_LIBRARY.length;
}
/* Kiểm nhanh trong editor: chọn testStats ▸ Run, đọc Logger (thay PIN bằng PIN coach thật, KHÔNG commit giá trị). */
function testStats(){ Logger.log(JSON.stringify(statsApi_({ pin: PropertiesService.getScriptProperties().getProperty('TEST_PIN') || '' })).slice(0, 2000)); }

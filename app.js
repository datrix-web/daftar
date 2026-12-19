(function () {
  'use strict';
  var LS = 'daftar.db.v3';
  var DB = null;
  var state = {
    view: 'home', sessionTab: 'att', groupFilter: 'all', search: '',
    attGroup: null, attDate: null, examId: null, payFilter: 'all', reportMonth: null, printGroup: null
  };

  /* ---------- utilities ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return isoOf(new Date()); }
  function parseISO(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function monthOf(s) { return s.slice(0, 7); }
  function monthLabel(ym) {
    var p = ym.split('-').map(Number);
    return new Date(p[0], p[1] - 1, 1).toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
  }
  function arDate(s) {
    return parseISO(s).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
  }
  function arDateShort(s) {
    return parseISO(s).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
  }
  function arFull(s) {
    return parseISO(s).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  function addMonths(isoStr, n) {
    var p = isoStr.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1 + n, p[2]);
    return isoOf(d);
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US') + ' ج.م'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(name) { return name.trim().split(' ').slice(0, 2).map(function (w) { return w[0]; }).join(''); }
  function groupOf(id) { return DB.groups.filter(function (g) { return g.id === id; })[0]; }
  function studentOf(id) { return DB.students.filter(function (s) { return s.id === id; })[0]; }
  function groupLabel(g) { return g.name + ' — ' + g.dayName + ' ' + g.time; }
  function groupShort(g) { return g.name + ' — ' + g.dayName; }
  function save() { try { localStorage.setItem(LS, JSON.stringify(DB)); } catch (e) { } }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ---------- data logic ---------- */
  function sessionsOf(groupId) {
    return DB.attendance.filter(function (a) { return a.groupId === groupId; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  }
  function sessionRecord(groupId, date) {
    return DB.attendance.filter(function (a) { return a.groupId === groupId && a.date === date; })[0] || null;
  }
  function statusOf(studentId, date, groupId) {
    var rec = sessionRecord(groupId, date);
    return rec ? rec.entries[studentId] : null;
  }
  function sessionsInMonth(groupId, ym) {
    return sessionsOf(groupId).filter(function (a) { return monthOf(a.date) === ym; });
  }
  function absencesInMonth(studentId, ym) {
    var st = studentOf(studentId); if (!st) return 0;
    return sessionsInMonth(st.groupId, ym).filter(function (s) { return s.entries[studentId] === 'absent'; }).length;
  }
  function absencesTotal(studentId) {
    var st = studentOf(studentId); if (!st) return 0;
    return sessionsOf(st.groupId).filter(function (s) { return s.entries[studentId] === 'absent'; }).length;
  }
  function examsOf(groupId) {
    return DB.exams.filter(function (e) { return e.groupId === groupId; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }
  function studentExams(studentId) {
    var st = studentOf(studentId); if (!st) return [];
    return examsOf(st.groupId).map(function (e) {
      var g = DB.grades[e.id] || {};
      return { exam: e, score: (studentId in g) ? g[studentId] : null };
    });
  }
  function avgPct(studentId) {
    var rows = studentExams(studentId).filter(function (r) { return r.score !== null; });
    if (!rows.length) return null;
    var sum = rows.reduce(function (a, r) { return a + r.score / r.exam.max; }, 0);
    return Math.round((sum / rows.length) * 100);
  }
  function levelOf(pct) {
    if (pct === null) return { label: 'لا يوجد', cls: 'mute' };
    if (pct >= 90) return { label: 'ممتاز', cls: 'ok' };
    if (pct >= 80) return { label: 'جيد جداً', cls: 'ok' };
    if (pct >= 65) return { label: 'جيد', cls: 'info' };
    if (pct >= 50) return { label: 'مقبول', cls: 'warn' };
    return { label: 'ضعيف', cls: 'late' };
  }
  function subStatus(st) {
    var late = daysBetween(st.paidUntil, todayISO());
    if (late > 0) return { key: 'late', label: 'متأخر ' + late + ' يوم', cls: 'late', late: late, due: st.fee };
    if (late > -7) return { key: 'due', label: 'يستحق بعد ' + (-late) + ' يوم', cls: 'due', late: 0, due: st.fee };
    return { key: 'ok', label: 'منتظم', cls: 'ok', late: 0, due: 0 };
  }
  function paymentsInMonth(ym) {
    return DB.payments.filter(function (p) { return monthOf(p.date) === ym; });
  }
  function incomeInMonth(ym) {
    return paymentsInMonth(ym).reduce(function (a, p) { return a + Number(p.amount || 0); }, 0);
  }
  function outstanding() {
    return DB.students.map(function (s) { var st = subStatus(s); return { student: s, status: st }; })
      .filter(function (r) { return r.status.key !== 'ok'; });
  }
  function weakStudents(ym) {
    return DB.students.map(function (s) {
      var avg = avgPct(s.id), abs = absencesInMonth(s.id, ym), reasons = [];
      if (avg !== null && avg < 60) reasons.push('متوسط ' + avg + '%');
      if (abs >= 2) reasons.push('غياب ' + abs + ' حصص');
      return { student: s, avg: avg, abs: abs, reasons: reasons };
    }).filter(function (r) { return r.reasons.length; })
      .sort(function (a, b) { return (a.avg === null ? 100 : a.avg) - (b.avg === null ? 100 : b.avg); });
  }
  function classAvg(groupId) {
    var ids = DB.students.filter(function (s) { return s.groupId === groupId; }).map(function (s) { return s.id; });
    var vals = ids.map(avgPct).filter(function (v) { return v !== null; });
    if (!vals.length) return null;
    return Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
  }
  function attendancePct(groupId, ym) {
    var list = sessionsInMonth(groupId, ym);
    if (!list.length) return null;
    var total = 0, present = 0;
    list.forEach(function (s) {
      Object.keys(s.entries).forEach(function (k) {
        total++; if (s.entries[k] === 'present' || s.entries[k] === 'late') present++;
      });
    });
    return total ? Math.round((present / total) * 100) : null;
  }
  function groupStudents(groupId) {
    return DB.students.filter(function (s) { return s.groupId === groupId; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  }
  function nextSessionOf(g) {
    var today = new Date(); var diff = (g.dayNum - today.getDay() + 7) % 7;
    var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff);
    return isoOf(d);
  }

  /* ---------- views ---------- */
  function viewHome() {
    var ym = monthOf(todayISO());
    var today = todayISO();
    var todayGroups = DB.groups.filter(function (g) { return g.dayNum === new Date().getDay(); });
    var late = outstanding();
    var weak = weakStudents(ym).slice(0, 3);
    var allAvg = DB.students.map(function (s) { return avgPct(s.id); }).filter(function (v) { return v !== null; });
    var avgAll = allAvg.length ? Math.round(allAvg.reduce(function (a, b) { return a + b; }, 0) / allAvg.length) : null;

    var h = '';
    h += '<div class="demo-note">ⓘ دي نسخة تجريبية ببيانات طلاب وهمية للعرض — متسجلش فيها بيانات طلاب حقيقيين.</div>';
    if (window.__installPrompt) {
      h += '<div class="install-card"><div class="ic">⬇️</div>';
      h += '  <div style="flex:1"><b>ثبّت دفتر على الجهاز</b><span>أيقونة على الديسكتوب، يفتح لوحده من غير إنترنت</span></div>';
      h += '  <button class="btn primary sm" data-action="do-install">تثبيت</button>';
      h += '</div>';
    }
    h += '<section class="hero">';
    h += '  <div class="row"><div><h1>' + esc(DB.settings.teacherName) + '</h1><p>' + esc(DB.settings.subject) + ' · ' + esc(DB.settings.center) + '</p></div>';
    h += '    <span class="pill">' + arFull(today) + '</span></div>';
    h += '  <div class="hero-grid">';
    h += '    <div><b>' + DB.students.length + '</b><span>طالب مسجل</span></div>';
    h += '    <div><b>' + DB.groups.length + '</b><span>مجموعات</span></div>';
    h += '  </div>';
    h += '</section>';

    h += '<div class="stat-row">';
    h += '  <div class="card stat"><div class="k">💵 محصّل ' + monthLabel(ym).split(' ')[0] + '</div><div class="v">' + money(incomeInMonth(ym)) + '</div><div class="s">' + paymentsInMonth(ym).length + ' دفعة</div></div>';
    h += '  <div class="card stat"><div class="k">⏰ متأخرات</div><div class="v">' + money(late.reduce(function (a, r) { return a + r.status.due; }, 0)) + '</div><div class="s">' + late.length + ' طالب</div></div>';
    h += '</div>';
    h += '<div class="stat-row" style="margin-top:10px">';
    h += '  <div class="card stat"><div class="k">📉 غياب الشهر</div><div class="v">' + DB.students.reduce(function (a, s) { return a + absencesInMonth(s.id, ym); }, 0) + '</div><div class="s">حصة غياب مسجلة</div></div>';
    h += '  <div class="card stat"><div class="k">📈 متوسط الدرجات</div><div class="v">' + (avgAll === null ? '—' : avgAll + '%') + '</div><div class="s">كل الطلاب</div></div>';
    h += '</div>';

    h += '<div class="section-title"><h2>حصص النهاردة</h2></div>';
    if (!todayGroups.length) {
      h += '<div class="card pad mini">مفيش حصة النهاردة (' + arFull(today).split(' ')[0] + '). أقرب حصة: ';
      var nx = DB.groups.slice().sort(function (a, b) { return ((a.dayNum - new Date().getDay() + 7) % 7) - ((b.dayNum - new Date().getDay() + 7) % 7); })[0];
      h += esc(groupShort(nx)) + ' — ' + arDateShort(nextSessionOf(nx)) + '</div>';
    } else {
      todayGroups.forEach(function (g) {
        var list = groupStudents(g.id);
        var rec = sessionRecord(g.id, today);
        var marked = rec ? Object.keys(rec.entries).length : 0;
        h += '<div class="card pad">';
        h += '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">';
        h += '    <div><b>' + esc(groupLabel(g)) + '</b><div class="mini">' + list.length + ' طالب · ' + esc(g.place) + '</div></div>';
        h += '    <button class="btn primary sm" data-action="open-attendance" data-group="' + g.id + '">' + (marked ? 'تعديل الحضور' : 'تسجيل الحضور') + '</button>';
        h += '  </div>';
        if (marked) {
          var p = 0, a = 0, l = 0;
          Object.keys(rec.entries).forEach(function (k) { var v = rec.entries[k]; if (v === 'present') p++; else if (v === 'absent') a++; else l++; });
          h += '  <div class="mini" style="margin-top:8px">✅ ' + p + ' حاضر · ❌ ' + a + ' غايب · ⏱ ' + l + ' متأخر</div>';
        }
        h += '</div>';
      });
    }

    h += '<div class="quick">';
    h += '  <button data-action="nav" data-view="students"><span class="qi">👥</span>الطلاب</button>';
    h += '  <button data-action="add-student"><span class="qi">➕</span>طالب جديد</button>';
    h += '  <button data-action="nav" data-view="sessions"><span class="qi">✅</span>الحضور والدرجات</button>';
    h += '  <button data-action="nav" data-view="payments"><span class="qi">💳</span>تحصيل الاشتراكات</button>';
    h += '</div>';

    h += '<div class="section-title"><h2>متأخرون في الدفع</h2><button data-action="nav" data-view="payments">الكل</button></div>';
    h += '<div class="card list">';
    if (!late.length) h += '<div class="empty">كل الاشتراكات منتظمة ✅</div>';
    late.slice(0, 4).forEach(function (r) {
      h += '<div class="item" data-action="open-student" data-id="' + r.student.id + '">';
      h += '  <div class="avatar">' + esc(initials(r.student.name)) + '</div>';
      h += '  <div class="grow"><div class="name">' + esc(r.student.name) + '</div><div class="sub">مدفوع حتى ' + arDate(r.student.paidUntil) + '</div></div>';
      h += '  <span class="chip ' + r.status.cls + '">' + esc(r.status.label) + '</span>';
      h += '</div>';
    });
    h += '</div>';

    h += '<div class="section-title"><h2>محتاجين متابعة</h2><button data-action="nav" data-view="reports">التقرير</button></div>';
    h += '<div class="card list">';
    if (!weak.length) h += '<div class="empty">مفيش طالب محتاج متابعة الشهر ده</div>';
    weak.forEach(function (r) {
      h += '<div class="item" data-action="open-student" data-id="' + r.student.id + '">';
      h += '  <div class="avatar">' + esc(initials(r.student.name)) + '</div>';
      h += '  <div class="grow"><div class="name">' + esc(r.student.name) + '</div><div class="sub">' + esc(r.reasons.join(' · ')) + '</div></div>';
      h += '  <span class="chip ' + levelOf(r.avg).cls + '">' + levelOf(r.avg).label + '</span>';
      h += '</div>';
    });
    h += '</div>';
    h += '<p class="mini" style="text-align:center;margin:16px 0 6px">دفتر · Datrix</p>';
    return h;
  }

  function viewStudents() {
    var h = '';
    h += '<div class="search"><span>🔍</span><input id="q" placeholder="ابحث بالاسم أو الكود" value="' + esc(state.search) + '"></div>';
    h += '<div class="filters">';
    h += '<button data-action="filter-group" data-group="all" class="' + (state.groupFilter === 'all' ? 'on' : '') + '">الكل (' + DB.students.length + ')</button>';
    DB.groups.forEach(function (g) {
      h += '<button data-action="filter-group" data-group="' + g.id + '" class="' + (state.groupFilter === g.id ? 'on' : '') + '">' + esc(groupShort(g)) + ' (' + groupStudents(g.id).length + ')</button>';
    });
    h += '</div>';
    h += '<button class="btn primary block" data-action="add-student" style="margin-bottom:10px">➕ إضافة طالب</button>';

    var q = state.search.trim();
    var list = DB.students.filter(function (s) {
      var okG = state.groupFilter === 'all' || s.groupId === state.groupFilter;
      var okQ = !q || s.name.indexOf(q) > -1 || s.code.toLowerCase().indexOf(q.toLowerCase()) > -1;
      return okG && okQ;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });

    h += '<div class="card list">';
    if (!list.length) h += '<div class="empty">مفيش نتائج</div>';
    list.forEach(function (s) {
      var st = subStatus(s), avg = avgPct(s.id);
      h += '<div class="item" data-action="open-student" data-id="' + s.id + '">';
      h += '  <div class="avatar">' + esc(initials(s.name)) + '</div>';
      h += '  <div class="grow"><div class="name">' + esc(s.name) + '</div>';
      h += '    <div class="sub">' + esc(s.code) + ' · ' + esc(groupShort(groupOf(s.groupId))) + ' · ' + (avg === null ? 'لا درجات' : avg + '%') + '</div></div>';
      h += '  <span class="chip ' + st.cls + '">' + esc(st.label) + '</span>';
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  function viewSessions() {
    var h = '';
    h += '<div class="seg">';
    h += '  <button data-action="session-tab" data-tab="att" class="' + (state.sessionTab === 'att' ? 'on' : '') + '">الحضور</button>';
    h += '  <button data-action="session-tab" data-tab="grades" class="' + (state.sessionTab === 'grades' ? 'on' : '') + '">الدرجات</button>';
    h += '</div>';
    if (!state.attGroup) state.attGroup = DB.groups[0].id;

    h += '<div class="filters">';
    DB.groups.forEach(function (g) {
      h += '<button data-action="pick-group" data-group="' + g.id + '" class="' + (state.attGroup === g.id ? 'on' : '') + '">' + esc(groupShort(g)) + '</button>';
    });
    h += '</div>';

    var g = groupOf(state.attGroup);
    if (state.sessionTab === 'att') h += viewAttendance(g); else h += viewGrades(g);
    return h;
  }

  function viewAttendance(g) {
    var date = state.attDate || todayISO();
    var rec = sessionRecord(g.id, date);
    var list = groupStudents(g.id);
    var p = 0, a = 0, l = 0;
    if (rec) Object.keys(rec.entries).forEach(function (k) { var v = rec.entries[k]; if (v === 'present') p++; else if (v === 'absent') a++; else l++; });
    var done = p + a + l;

    var h = '';
    h += '<div class="card pad">';
    h += '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">';
    h += '    <div><b>' + esc(groupLabel(g)) + '</b><div class="mini">' + esc(g.place) + ' · ' + list.length + ' طالب</div></div>';
    h += '    <input type="date" id="attDate" value="' + date + '" style="border:1px solid var(--line);border-radius:10px;padding:8px;font-family:inherit;font-size:12.5px">';
    h += '  </div>';
    h += '  <div style="display:flex;justify-content:space-between;margin-top:12px;font-size:12.5px">';
    h += '    <span>✅ ' + p + ' حاضر</span><span>❌ ' + a + ' غايب</span><span>⏱ ' + l + ' متأخر</span>';
    h += '  </div>';
    h += '  <div class="bar" style="margin-top:6px"><i style="width:' + (list.length ? Math.round(done / list.length * 100) : 0) + '%"></i></div>';
    h += '  <div style="display:flex;gap:7px;margin-top:10px">';
    h += '    <button class="btn primary sm" data-action="open-scanner" style="flex:1">📷 مسح QR</button>';
    h += '    <button class="btn ghost sm" data-action="all-present" style="flex:1">تسجيل الكل حاضر</button>';
    h += '  </div>';
    h += '  <button class="btn ghost sm block" data-action="open-print" style="margin-top:7px">🖨 طباعة كروت QR</button>';
    h += '</div>';

    h += '<div class="section-title"><h2>' + (done ? 'سجل الحضور' : 'لم يُسجل الحضور بعد') + '</h2><span class="mini">' + arDate(date) + '</span></div>';
    h += '<div class="card list">';
    list.forEach(function (s) {
      var v = rec ? rec.entries[s.id] : null;
      var abs = absencesInMonth(s.id, monthOf(date));
      h += '<div class="att-row">';
      h += '  <div class="avatar" style="width:34px;height:34px;font-size:12.5px">' + esc(initials(s.name)) + '</div>';
      h += '  <div class="grow" style="flex:1;min-width:0"><div class="name" style="font-weight:600;font-size:13.5px">' + esc(s.name) + '</div>';
      h += '    <div class="mini">' + esc(s.code) + (abs ? ' · غياب ' + abs + (abs === 1 ? ' حصة' : ' حصص') + ' الشهر ده' : ' · بدون غياب') + '</div></div>';
      h += '  <div class="att-btns">';
      h += '    <button data-action="att" data-id="' + s.id + '" data-status="present" data-date="' + date + '" class="' + (v === 'present' ? 'on p' : '') + '" title="حاضر">✓</button>';
      h += '    <button data-action="att" data-id="' + s.id + '" data-status="absent" data-date="' + date + '" class="' + (v === 'absent' ? 'on a' : '') + '" title="غايب">✕</button>';
      h += '    <button data-action="att" data-id="' + s.id + '" data-status="late" data-date="' + date + '" class="' + (v === 'late' ? 'on l' : '') + '" title="متأخر">⏱</button>';
      h += '  </div>';
      h += '</div>';
    });
    h += '</div>';
    h += '<div class="legend"><span><i class="dot" style="background:var(--green)"></i>حاضر</span><span><i class="dot" style="background:var(--red)"></i>غايب</span><span><i class="dot" style="background:var(--amber)"></i>متأخر</span></div>';
    return h;
  }

  function viewGrades(g) {
    var exams = examsOf(g.id);
    if (!state.examId || !exams.some(function (e) { return e.id === state.examId; })) {
      state.examId = exams.length ? exams[exams.length - 1].id : null;
    }
    var h = '';
    h += '<div class="filters">';
    exams.forEach(function (e) {
      h += '<button data-action="pick-exam" data-exam="' + e.id + '" class="' + (state.examId === e.id ? 'on' : '') + '">' + esc(e.title) + '</button>';
    });
    h += '<button data-action="new-exam">＋ امتحان جديد</button>';
    h += '</div>';

    if (!state.examId) {
      h += '<div class="card empty">مفيش امتحانات للمجموعة دي. أضف امتحان جديد.</div>';
      return h;
    }
    var ex = DB.exams.filter(function (e) { return e.id === state.examId; })[0];
    var list = groupStudents(g.id);
    var vals = list.map(function (s) { var g2 = DB.grades[ex.id] || {}; return g2[s.id]; }).filter(function (v) { return typeof v === 'number'; });
    var avg = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
    var pct = Math.round(avg / ex.max * 100);

    h += '<div class="card pad">';
    h += '  <div style="display:flex;justify-content:space-between;align-items:center">';
    h += '    <div><b>' + esc(ex.title) + '</b><div class="mini">' + arDate(ex.date) + ' · من ' + ex.max + ' درجة</div></div>';
    h += '    <div style="text-align:left"><b id="examAvg" style="font-size:18px">' + avg + '/' + ex.max + '</b><div class="mini" id="examPct">متوسط المجموعة ' + pct + '%</div></div>';
    h += '  </div>';
    h += '  <div class="bar" style="margin-top:8px"><i id="examBar" style="width:' + pct + '%"></i></div>';
    h += '</div>';

    h += '<div class="card list" style="margin-top:10px">';
    list.forEach(function (s) {
      var gg = DB.grades[ex.id] || {};
      var v = (s.id in gg) ? gg[s.id] : '';
      var pp = v === '' ? null : Math.round(v / ex.max * 100);
      var lv = levelOf(pp);
      h += '<div class="grade-row">';
      h += '  <div class="avatar" style="width:32px;height:32px;font-size:12px">' + esc(initials(s.name)) + '</div>';
      h += '  <div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s.name) + '</div>';
      h += '    <div class="mini">' + esc(s.code) + '</div></div>';
      h += '  <span class="chip ' + lv.cls + '" id="lvl-' + s.id + '">' + (pp === null ? '—' : lv.label) + '</span>';
      h += '  <input type="number" inputmode="numeric" min="0" max="' + ex.max + '" value="' + v + '" data-grade="' + s.id + '" data-exam="' + ex.id + '" placeholder="0">';
      h += '</div>';
    });
    h += '</div>';
    h += '<p class="mini" style="text-align:center;margin-top:10px">الدرجة بتتحفظ لوحدها أول ما تكتبها</p>';
    return h;
  }

  function viewPayments() {
    var ym = monthOf(todayISO());
    var rows = DB.students.map(function (s) { return { student: s, status: subStatus(s) }; });
    var lateRows = rows.filter(function (r) { return r.status.key === 'late'; });
    var dueRows = rows.filter(function (r) { return r.status.key === 'due'; });
    var okRows = rows.filter(function (r) { return r.status.key === 'ok'; });
    var list = state.payFilter === 'late' ? lateRows : state.payFilter === 'due' ? dueRows : state.payFilter === 'ok' ? okRows : rows;
    list = list.slice().sort(function (a, b) { return (b.status.late || 0) - (a.status.late || 0); });

    var h = '';
    h += '<div class="stat-row">';
    h += '  <div class="card stat"><div class="k">💵 محصّل ' + monthLabel(ym).split(' ')[0] + '</div><div class="v">' + money(incomeInMonth(ym)) + '</div><div class="s">' + paymentsInMonth(ym).length + ' دفعة</div></div>';
    h += '  <div class="card stat"><div class="k">⏰ متأخرات</div><div class="v">' + money(lateRows.reduce(function (a, r) { return a + r.status.due; }, 0)) + '</div><div class="s">' + lateRows.length + ' طالب متأخر</div></div>';
    h += '</div>';

    h += '<div class="filters" style="margin-top:12px">';
    h += '<button data-action="pay-filter" data-f="all" class="' + (state.payFilter === 'all' ? 'on' : '') + '">الكل (' + rows.length + ')</button>';
    h += '<button data-action="pay-filter" data-f="late" class="' + (state.payFilter === 'late' ? 'on' : '') + '">متأخر (' + lateRows.length + ')</button>';
    h += '<button data-action="pay-filter" data-f="due" class="' + (state.payFilter === 'due' ? 'on' : '') + '">مستحق قريب (' + dueRows.length + ')</button>';
    h += '<button data-action="pay-filter" data-f="ok" class="' + (state.payFilter === 'ok' ? 'on' : '') + '">منتظم (' + okRows.length + ')</button>';
    h += '</div>';

    h += '<div class="card list">';
    if (!list.length) h += '<div class="empty">مفيش طلاب في القائمة دي</div>';
    list.forEach(function (r) {
      var s = r.student;
      h += '<div class="item" style="cursor:default">';
      h += '  <div class="avatar" data-action="open-student" data-id="' + s.id + '">' + esc(initials(s.name)) + '</div>';
      h += '  <div class="grow" data-action="open-student" data-id="' + s.id + '"><div class="name">' + esc(s.name) + '</div>';
      h += '    <div class="sub">مدفوع حتى ' + arDate(s.paidUntil) + ' · ' + money(s.fee) + '/شهر</div></div>';
      h += '  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px">';
      h += '    <span class="chip ' + r.status.cls + '">' + esc(r.status.label) + '</span>';
      h += '    <button class="btn primary sm" data-action="pay" data-id="' + s.id + '">تحصيل</button>';
      h += '  </div>';
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  function viewReports() {
    var ym = state.reportMonth || monthOf(todayISO());
    var students = DB.students;
    var income = incomeInMonth(ym);
    var payCount = paymentsInMonth(ym).length;
    var absTotal = students.reduce(function (a, s) { return a + absencesInMonth(s.id, ym); }, 0);
    var allAvg = students.map(function (s) { return avgPct(s.id); }).filter(function (v) { return v !== null; });
    var avgAll = allAvg.length ? Math.round(allAvg.reduce(function (a, b) { return a + b; }, 0) / allAvg.length) : null;
    var late = outstanding().filter(function (r) { return r.status.key === 'late'; });
    var weak = weakStudents(ym);

    var months = [];
    for (var i = 0; i < 4; i++) months.push(monthOf(addMonths(todayISO().slice(0, 8) + '01', -i)));

    var h = '';
    h += '<div class="card pad" style="margin-bottom:12px">';
    h += '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">';
    h += '    <div><b>تقرير شهر ' + monthLabel(ym) + '</b><div class="mini">جاهز للطباعة أو للمشاركة</div></div>';
    h += '    <select id="reportMonth" style="border:1px solid var(--line);border-radius:10px;padding:8px;font-family:inherit;font-size:12.5px">';
    months.forEach(function (m) { h += '<option value="' + m + '"' + (m === ym ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; });
    h += '    </select>';
    h += '  </div>';
    h += '</div>';

    h += '<div class="stat-row">';
    h += '  <div class="card stat"><div class="k">👥 عدد الطلاب</div><div class="v">' + students.length + '</div><div class="s">' + DB.groups.length + ' مجموعات</div></div>';
    h += '  <div class="card stat"><div class="k">💵 دخل الشهر</div><div class="v">' + money(income) + '</div><div class="s">' + payCount + ' دفعة</div></div>';
    h += '</div>';
    h += '<div class="stat-row" style="margin-top:10px">';
    h += '  <div class="card stat"><div class="k">📉 غياب الشهر</div><div class="v">' + absTotal + '</div><div class="s">حصة غياب</div></div>';
    h += '  <div class="card stat"><div class="k">📈 متوسط الدرجات</div><div class="v">' + (avgAll === null ? '—' : avgAll + '%') + '</div><div class="s">كل الطلاب</div></div>';
    h += '</div>';

    h += '<div class="section-title"><h2>حسب المجموعة</h2></div>';
    h += '<div class="card pad"><table class="report-table"><thead><tr><th>المجموعة</th><th>طلاب</th><th>حضور</th><th>دخل</th><th>متوسط</th></tr></thead><tbody>';
    DB.groups.forEach(function (g) {
      var gs = groupStudents(g.id);
      var gIncome = DB.payments.filter(function (p) {
        var s = studentOf(p.studentId);
        return s && s.groupId === g.id && monthOf(p.date) === ym;
      }).reduce(function (a, p) { return a + Number(p.amount || 0); }, 0);
      var ap = attendancePct(g.id, ym);
      var ca = classAvg(g.id);
      h += '<tr><td>' + esc(groupShort(g)) + '</td><td>' + gs.length + '</td><td>' + (ap === null ? '—' : ap + '%') + '</td><td>' + money(gIncome) + '</td><td>' + (ca === null ? '—' : ca + '%') + '</td></tr>';
    });
    h += '</tbody></table></div>';

    h += '<div class="section-title"><h2>طلاب محتاجين متابعة (' + weak.length + ')</h2></div>';
    h += '<div class="card list">';
    if (!weak.length) h += '<div class="empty">مفيش طالب ضعيف الشهر ده</div>';
    weak.forEach(function (r) {
      var lv = levelOf(r.avg);
      h += '<div class="item">';
      h += '  <div class="avatar" data-action="open-student" data-id="' + r.student.id + '">' + esc(initials(r.student.name)) + '</div>';
      h += '  <div class="grow" data-action="open-student" data-id="' + r.student.id + '"><div class="name">' + esc(r.student.name) + '</div>';
      h += '    <div class="sub">' + esc(r.reasons.join(' · ')) + '</div></div>';
      h += '  <span class="chip ' + lv.cls + '">' + lv.label + '</span>';
      h += '  <button class="btn ghost sm" data-action="copy-msg" data-id="' + r.student.id + '">رسالة</button>';
      h += '</div>';
    });
    h += '</div>';

    h += '<div class="section-title"><h2>متأخرات الشهر</h2></div>';
    h += '<div class="card pad">';
    if (!late.length) h += '<div class="mini">مفيش متأخرات 🎉</div>';
    else {
      h += '<div class="kv"><span>عدد المتأخرين</span><b>' + late.length + ' طالب</b></div>';
      h += '<div class="kv"><span>إجمالي المتأخرات</span><b>' + money(late.reduce(function (a, r) { return a + r.status.due; }, 0)) + '</b></div>';
    }
    h += '</div>';

    h += '<div class="no-print" style="display:flex;gap:8px;margin:16px 0">';
    h += '  <button class="btn primary block" data-action="print">🖨 طباعة التقرير</button>';
    h += '</div>';
    return h;
  }

  function parentMessage(s, target) {
    var forStudent = target === 'student';
    var ym = monthOf(todayISO());
    var abs = absencesInMonth(s.id, ym);
    var total = sessionsInMonth(s.groupId, ym).length;
    var ex = studentExams(s.id).filter(function (r) { return r.score !== null; });
    var last = ex.length ? ex[ex.length - 1] : null;
    var avg = avgPct(s.id);
    var st = subStatus(s);
    var first = s.name.split(' ')[0];
    var lines = [];
    if (forStudent) {
      lines.push('إزيك يا ' + first + '، معاك ' + DB.settings.teacherName + '، مدرس ' + DB.settings.subject + '.');
    } else {
      lines.push('حضرتك ' + s.parentName + '، تحية طيبة.');
      lines.push('معاك ' + DB.settings.teacherName + '، مدرس ' + DB.settings.subject + ' لـ ' + s.name + '.');
    }
    if (abs === 0) {
      lines.push(forStudent
        ? 'حضرت كل حصص الشهر (' + total + ' حصة) وده ممتاز، كمّل كده.'
        : 'أحب أطمنك إن ' + first + ' حضر كل حصص الشهر (' + total + ' حصة) والالتزام ممتاز.');
    } else {
      lines.push(forStudent
        ? 'غبت ' + abs + ' حصة من أصل ' + total + ' حصص الشهر ده، محتاج تتعوض قبل الامتحان.'
        : 'حبيت أبلغك إن ' + first + ' غاب ' + abs + ' حصة من أصل ' + total + ' حصص الشهر ده، وده بيأثر على مستواه.');
    }
    if (last) {
      lines.push(forStudent
        ? 'في ' + last.exam.title + ' جبت ' + last.score + ' من ' + last.exam.max + ' (' + Math.round(last.score / last.exam.max * 100) + '%)' + (avg !== null ? '، ومتوسطك ' + avg + '%' : '') + '.'
        : 'في ' + last.exam.title + ' جاب ' + last.score + ' من ' + last.exam.max + ' (' + Math.round(last.score / last.exam.max * 100) + '%)' + (avg !== null ? '، ومتوسطه العام ' + avg + '%' : '') + '.');
    }
    if (st.key === 'late') {
      lines.push(forStudent
        ? 'الاشتراك متأخر من ' + arDate(s.paidUntil) + '، فاضل ' + money(s.fee) + '. قول لأهلك يجددوه.'
        : 'بالنسبة للاشتراك، المدفوع لحد ' + arDate(s.paidUntil) + ' وفاضل ' + money(s.fee) + '. لو يناسب حضرتك تجدده في أقرب وقت.');
    } else if (st.key === 'due') {
      lines.push(forStudent
        ? 'فاكرك إن الاشتراك بيخلص ' + arDate(s.paidUntil) + ' (' + money(s.fee) + ').'
        : 'وتذكير بسيط إن الاشتراك بيخلص ' + arDate(s.paidUntil) + ' (' + money(s.fee) + ').');
    } else {
      lines.push(forStudent
        ? 'اشتراكك منتظم لحد ' + arDate(s.paidUntil) + '.'
        : 'والاشتراك منتظم لحد ' + arDate(s.paidUntil) + ' (' + money(s.fee) + ' شهرياً).');
    }
    var contactLine = isFakePhone(DB.settings.phone)
      ? (forStudent ? 'أي حاجة محتاجها أنا موجود.' : 'لو حابب نتكلم في أي حاجة أنا تحت أمرك.')
      : (forStudent ? 'أي حاجة محتاجها أنا موجود: ' + DB.settings.phone : 'لو حابب نتكلم في أي حاجة أنا تحت أمرك: ' + DB.settings.phone);
    lines.push(contactLine);
    lines.push(forStudent ? 'بالتوفيق.' : 'شكراً لتعاونك.');
    return lines.join('\n');
  }

  function waLink(phone, text) {
    var digits = String(phone).replace(/\D/g, '');
    if (digits.indexOf('0') === 0) digits = '20' + digits.slice(1);
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(text);
  }

  var msgTarget = 'parent';

  function isFakePhone(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (!d || d.length < 10) return true;
    return /^0?1(0{5}|1{5})/.test(d);
  }

  function contactRow(label, phone, target, s) {
    var digits = String(phone || '').replace(/\D/g, '');
    var isDemo = isFakePhone(phone);
    var h = '<div class="contact-row">';
    h += '  <div style="flex:1;min-width:0"><div class="mini">' + esc(label) + '</div>';
    if (!digits) {
      h += '<b class="mini" style="color:var(--muted)">مش مسجل — اضغط تعديل البيانات</b>';
    } else if (isDemo) {
      h += '<b dir="ltr" style="font-size:14px;color:var(--muted)">' + esc(phone) + '</b>';
    } else {
      h += '<b dir="ltr" style="font-size:14px">' + esc(phone) + '</b>';
    }
    h += '  </div>';
    if (isDemo) {
      h += '  <span class="chip mute">رقم تجريبي</span>';
    } else if (digits) {
      h += '  <a class="icbtn" href="tel:' + digits + '" title="اتصال">📞</a>';
      h += '  <a class="icbtn wa" href="' + waLink(phone, parentMessage(s, target)) + '" target="_blank" rel="noopener" title="واتساب">واتساب</a>';
    }
    h += '</div>';
    return h;
  }

  function sheetStudent(id) {
    var s = studentOf(id);
    if (!s) return;
    msgTarget = 'parent';
    var g = groupOf(s.groupId);
    var st = subStatus(s);
    var ym = monthOf(todayISO());
    var sess = sessionsOf(g.id).slice(0, 6);
    var ex = studentExams(s.id);
    var avg = avgPct(s.id);
    var lv = levelOf(avg);
    var paidTotal = DB.payments.filter(function (p) { return p.studentId === s.id; }).reduce(function (a, p) { return a + Number(p.amount || 0); }, 0);
    var msg = parentMessage(s, msgTarget);

    var h = '';
    h += '<div class="grab"></div>';
    h += '<div style="display:flex;align-items:center;gap:11px;margin-bottom:12px">';
    h += '  <div class="avatar" style="width:46px;height:46px;font-size:16px">' + esc(initials(s.name)) + '</div>';
    h += '  <div style="flex:1"><div style="font-weight:700;font-size:16px">' + esc(s.name) + '</div>';
    h += '    <div class="mini">' + esc(s.code) + ' · ' + esc(groupLabel(g)) + '</div></div>';
    h += '  <span class="chip ' + st.cls + '">' + esc(st.label) + '</span>';
    h += '</div>';

    h += '<div style="display:flex;gap:7px;margin-bottom:12px">';
    h += '  <button class="btn primary sm" data-action="pay" data-id="' + s.id + '" style="flex:1">💳 تسجيل دفعة</button>';
    h += '  <button class="btn ghost sm" data-action="edit-student" data-id="' + s.id + '" style="flex:1">✏️ تعديل البيانات</button>';
    h += '</div>';

    h += '<div class="card pad" style="margin-bottom:10px">';
    h += '  <div class="kv"><span>ولي الأمر</span><b>' + esc(s.parentName) + '</b></div>';
    h += contactRow('تليفون ولي الأمر', s.phone, 'parent', s);
    h += contactRow('واتساب الطالب', s.studentPhone, 'student', s);
    h += '  <div class="kv"><span>الاشتراك</span><b>' + money(s.fee) + ' / شهر</b></div>';
    h += '  <div class="kv"><span>مدفوع حتى</span><b>' + arDate(s.paidUntil) + '</b></div>';
    h += '  <div class="kv"><span>إجمالي المدفوع</span><b>' + money(paidTotal) + '</b></div>';
    h += '</div>';

    h += '<div class="section-title"><h2>الحضور</h2><span class="mini">غياب ' + absencesInMonth(s.id, ym) + ' الشهر ده · ' + absencesTotal(s.id) + ' إجمالي</span></div>';
    h += '<div class="card pad" style="display:flex;gap:6px;flex-wrap:wrap">';
    sess.forEach(function (rec) {
      var v = rec.entries[s.id];
      var cls = v === 'present' ? 'ok' : v === 'absent' ? 'late' : 'due';
      var txt = v === 'present' ? 'حاضر' : v === 'absent' ? 'غايب' : 'متأخر';
      h += '<span class="chip ' + cls + '">' + arDateShort(rec.date) + ' · ' + txt + '</span>';
    });
    if (!sess.length) h += '<span class="mini">لا يوجد سجل</span>';
    h += '</div>';

    h += '<div class="section-title"><h2>الدرجات</h2><span class="chip ' + lv.cls + '">' + (avg === null ? 'لا درجات' : lv.label + ' · ' + avg + '%') + '</span></div>';
    h += '<div class="card pad">';
    ex.forEach(function (r) {
      var pct = r.score === null ? null : Math.round(r.score / r.exam.max * 100);
      h += '<div class="kv"><span>' + esc(r.exam.title) + ' · ' + arDate(r.exam.date) + '</span><b>' + (r.score === null ? '—' : r.score + '/' + r.exam.max + ' (' + pct + '%)') + '</b></div>';
    });
    h += '</div>';

    h += '<div class="section-title"><h2>رسالة</h2><span class="mini">جاهزة من بيانات ' + esc(s.name.split(' ')[0]) + '</span></div>';
    h += '<div class="seg" style="margin-bottom:8px">';
    h += '  <button data-action="msg-target" data-id="' + s.id + '" data-target="parent" class="' + (msgTarget === 'parent' ? 'on' : '') + '">لولي الأمر</button>';
    h += '  <button data-action="msg-target" data-id="' + s.id + '" data-target="student" class="' + (msgTarget === 'student' ? 'on' : '') + '">للطالب</button>';
    h += '</div>';
    h += '<div class="msgbox" id="msgBox">' + esc(msg) + '</div>';
    h += '<div style="display:flex;gap:8px;margin-top:10px">';
    h += '  <button class="btn primary" id="copyMsg" data-action="copy-msg" data-id="' + s.id + '" data-target="' + msgTarget + '" style="flex:1">📋 نسخ الرسالة</button>';
    var demoRecord = isFakePhone(s.phone) && isFakePhone(s.studentPhone);
    if (demoRecord) {
      h += '  <button class="btn ghost" disabled style="flex:1;opacity:.6">واتساب ' + (msgTarget === 'student' ? 'الطالب' : 'ولي الأمر') + '</button>';
    } else {
      h += '  <a class="btn wa" id="waMsg" href="' + waLink(msgTarget === 'student' ? s.studentPhone : s.phone, msg) + '" target="_blank" rel="noopener" style="flex:1;text-decoration:none">واتساب ' + (msgTarget === 'student' ? 'الطالب' : 'ولي الأمر') + '</a>';
    }
    h += '</div>';
    if (demoRecord) {
      h += '<p class="mini" style="margin-top:8px">ده طالب ببيانات تجريبية: الرسالة جاهزة وتقدر تنسخها، لكن أزرار الاتصال والواتساب بتتفتح لما تحط رقم حقيقي من «تعديل البيانات».</p>';
    }
    h += '<button class="btn ghost block" data-action="close-sheet" style="margin-top:10px">إغلاق</button>';
    openSheet(h);
  }

  function updateMsgTarget(id, target) {
    msgTarget = target;
    var s = studentOf(id);
    var txt = parentMessage(s, target);
    var box = document.getElementById('msgBox');
    if (box) box.textContent = txt;
    var wa = document.getElementById('waMsg');
    if (wa) {
      wa.href = waLink(target === 'student' ? s.studentPhone : s.phone, txt);
      wa.textContent = 'واتساب ' + (target === 'student' ? 'الطالب' : 'ولي الأمر');
    }
    var cp = document.getElementById('copyMsg');
    if (cp) cp.setAttribute('data-target', target);
    Array.prototype.forEach.call(document.querySelectorAll('[data-action="msg-target"]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-target') === target);
    });
  }

  function sheetEditStudent(id) {
    var s = studentOf(id);
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>تعديل بيانات — ' + esc(s.name) + '</h3>';
    h += '<div class="field"><label>اسم الطالب</label><input type="text" id="edName" value="' + esc(s.name) + '"></div>';
    h += '<div class="field"><label>المجموعة</label><select id="edGroup">';
    DB.groups.forEach(function (g) { h += '<option value="' + g.id + '"' + (g.id === s.groupId ? ' selected' : '') + '>' + esc(groupLabel(g)) + '</option>'; });
    h += '</select></div>';
    h += '<div class="field"><label>ولي الأمر</label><input type="text" id="edParent" value="' + esc(s.parentName) + '"></div>';
    h += '<div class="field"><label>تليفون ولي الأمر</label><input type="tel" id="edPhone" value="' + esc(s.phone) + '" dir="ltr" placeholder="01xxxxxxxxx"></div>';
    h += '<div class="field"><label>واتساب الطالب</label><input type="tel" id="edStudentPhone" value="' + esc(s.studentPhone || '') + '" dir="ltr" placeholder="01xxxxxxxxx"></div>';
    h += '<div class="field"><label>الاشتراك الشهري (ج.م)</label><input type="number" id="edFee" value="' + s.fee + '"></div>';
    h += '<button class="btn primary block" data-action="save-student-edit" data-id="' + s.id + '">حفظ التعديلات</button>';
    h += '<button class="btn ghost block" data-action="open-student" data-id="' + s.id + '" style="margin-top:8px">إلغاء</button>';
    openSheet(h);
  }

  /* ---------- sheets (modals) ---------- */
  function openSheet(html) {
    document.getElementById('sheet').innerHTML = html;
    document.getElementById('sheetWrap').classList.add('on');
  }
  function closeSheet() {
    try { stopScanner(); } catch (e) { }
    document.getElementById('sheetWrap').classList.remove('on');
    document.getElementById('sheet').innerHTML = '';
  }

  function sheetPay(id) {
    var s = studentOf(id);
    var st = subStatus(s);
    var base = s.paidUntil > todayISO() ? s.paidUntil : todayISO();
    var newUntil = addMonths(base, 1);
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>تسجيل دفعة — ' + esc(s.name) + '</h3>';
    h += '<div class="card pad" style="margin-bottom:12px"><div class="kv"><span>الحالة</span><b>' + esc(st.label) + '</b></div>';
    h += '<div class="kv"><span>مدفوع حتى</span><b>' + arDate(s.paidUntil) + '</b></div>';
    h += '<div class="kv"><span>هيتحسب لحد</span><b>' + arDate(newUntil) + '</b></div></div>';
    h += '<div class="field"><label>المبلغ (ج.م)</label><input type="number" inputmode="numeric" id="payAmount" value="' + s.fee + '"></div>';
    h += '<div class="field"><label>تاريخ الدفع</label><input type="date" id="payDate" value="' + todayISO() + '"></div>';
    h += '<div class="field"><label>طريقة الدفع</label><select id="payMethod"><option>كاش</option><option>فودافون كاش</option><option>انستاباي</option><option>تحويل بنكي</option></select></div>';
    h += '<div class="field"><label>ملاحظة (اختياري)</label><input type="text" id="payNote" placeholder="مثال: اشتراك شهر يناير"></div>';
    h += '<button class="btn primary block" data-action="save-payment" data-id="' + s.id + '">تأكيد الدفعة</button>';
    h += '<button class="btn ghost block" data-action="close-sheet" style="margin-top:8px">إلغاء</button>';
    openSheet(h);
  }

  function sheetAddStudent() {
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>إضافة طالب جديد</h3>';
    h += '<div class="field"><label>اسم الطالب</label><input type="text" id="stName" placeholder="الاسم بالكامل"></div>';
    h += '<div class="field"><label>المجموعة</label><select id="stGroup">';
    DB.groups.forEach(function (g) { h += '<option value="' + g.id + '">' + esc(groupLabel(g)) + '</option>'; });
    h += '</select></div>';
    h += '<div class="field"><label>ولي الأمر</label><input type="text" id="stParent" placeholder="اسم ولي الأمر"></div>';
    h += '<div class="field"><label>تليفون ولي الأمر</label><input type="tel" id="stPhone" placeholder="01xxxxxxxxx" dir="ltr"></div>';
    h += '<div class="field"><label>واتساب الطالب</label><input type="tel" id="stStudentPhone" placeholder="01xxxxxxxxx" dir="ltr"></div>';
    h += '<div class="field"><label>الاشتراك الشهري (ج.م)</label><input type="number" id="stFee" value="' + DB.groups[0].fee + '"></div>';
    h += '<button class="btn primary block" data-action="save-student">حفظ الطالب</button>';
    h += '<button class="btn ghost block" data-action="close-sheet" style="margin-top:8px">إلغاء</button>';
    openSheet(h);
  }

  function sheetNewExam() {
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>امتحان جديد</h3>';
    h += '<div class="field"><label>عنوان الامتحان</label><input type="text" id="exTitle" placeholder="مثال: امتحان شهر ديسمبر"></div>';
    h += '<div class="field"><label>المجموعة</label><select id="exGroup">';
    DB.groups.forEach(function (g) { h += '<option value="' + g.id + '"' + (g.id === state.attGroup ? ' selected' : '') + '>' + esc(groupLabel(g)) + '</option>'; });
    h += '</select></div>';
    h += '<div class="field"><label>الدرجة النهائية</label><input type="number" id="exMax" value="30"></div>';
    h += '<div class="field"><label>التاريخ</label><input type="date" id="exDate" value="' + todayISO() + '"></div>';
    h += '<button class="btn primary block" data-action="save-exam">إضافة الامتحان</button>';
    h += '<button class="btn ghost block" data-action="close-sheet" style="margin-top:8px">إلغاء</button>';
    openSheet(h);
  }

  function sheetSettings() {
    var st = DB.settings;
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>الإعدادات</h3>';
    h += '<div class="field"><label>اسم المدرس</label><input type="text" id="setName" value="' + esc(st.teacherName) + '"></div>';
    h += '<div class="field"><label>المادة</label><input type="text" id="setSubject" value="' + esc(st.subject) + '"></div>';
    h += '<div class="field"><label>تليفون المدرس</label><input type="tel" id="setPhone" value="' + esc(st.phone) + '" dir="ltr"></div>';
    h += '<div class="field"><label>السنتر / المكان</label><input type="text" id="setCenter" value="' + esc(st.center) + '"></div>';
    h += '<button class="btn primary block" data-action="save-settings">حفظ الإعدادات</button>';
    h += '<div class="section-title"><h2>النسخ الاحتياطي</h2><span class="mini" id="lastBackup">' + lastBackupLabel() + '</span></div>';
    h += '<div style="display:flex;gap:8px">';
    h += '  <button class="btn ghost" data-action="download-backup" style="flex:1">⬇️ تنزيل نسخة</button>';
    h += '  <button class="btn ghost" data-action="restore-backup" style="flex:1">⬆️ استعادة نسخة</button>';
    h += '</div>';
    h += '<input type="file" id="restoreFile" accept="application/json,.json" style="display:none">';
    h += '<p class="mini" style="margin-top:8px">النسخة بتنزل على الكمبيوتر كملف واحد، والاستعادة بترجع كل البيانات زي ما كانت.</p>';
    h += '<button class="btn ghost block" data-action="reset-data" style="margin-top:10px;color:var(--red)">إعادة تعيين البيانات التجريبية</button>';
    h += '<div class="section-title"><h2>عن النسخة</h2></div>';
    h += '<p class="mini">دي نسخة تجريبية ببيانات وهمية عشان تشوف البرنامج شغال. متسجلش فيها بيانات طلاب حقيقيين — النسخة اللي بتتركب عندك بتاخد أرقامك وأرقام الطلاب وتشتغل أزرار الاتصال والواتساب عادي.</p>';
    h += '<div class="section-title"><h2>تثبيت البرنامج على الكمبيوتر</h2></div>';
    h += '<p class="mini">افتح الرابط من Edge أو Chrome، واضغط أيقونة التثبيت في شريط العنوان (أو من القائمة: تطبيقات ← تثبيت هذا الموقع). هتلاقي أيقونة «دفتر» على الديسكتوب، والبرنامج بيفتح في نافذة لوحده ويشتغل من غير إنترنت، والبيانات محفوظة على الجهاز.</p>';
    h += '<p class="mini" style="text-align:center;margin-top:14px">دفتر · نظام متابعة الطلاب من Datrix</p>';
    openSheet(h);
  }

  function backupKey() { return 'daftar.lastBackup'; }
  function lastBackupLabel() {
    try {
      var v = localStorage.getItem(backupKey());
      if (!v) return 'لسه مفيش نسخة';
      return 'آخر نسخة ' + arDate(v);
    } catch (e) { return ''; }
  }
  function downloadBackup() {
    var data = JSON.stringify(DB, null, 1);
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'daftar-backup-' + todayISO() + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    try { localStorage.setItem(backupKey(), todayISO()); } catch (e) { }
    var lb = document.getElementById('lastBackup');
    if (lb) lb.textContent = lastBackupLabel();
    toast('تم تنزيل النسخة الاحتياطية ✅');
  }
  function restoreFrom(text) {
    var d = JSON.parse(text);
    if (!d || !d.students || !d.students.length || !d.groups) throw new Error('bad file');
    DB = d; save(); closeSheet(); render();
    toast('تم استعادة البيانات (' + d.students.length + ' طالب)');
  }

  /* ---------- render ---------- */
  function render() {
    var html;
    if (state.view === 'students') html = viewStudents();
    else if (state.view === 'sessions') html = viewSessions();
    else if (state.view === 'payments') html = viewPayments();
    else if (state.view === 'reports') html = viewReports();
    else html = viewHome();
    document.getElementById('view').innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll('#tabbar button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-view') === state.view);
    });
  }

  function renderKeepScroll() {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('تم نسخ الرسالة ✅'); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('تم نسخ الرسالة ✅'); } catch (e) { toast('مش قادر أنسخ، حدد النص يدوياً'); }
    document.body.removeChild(ta);
  }

  /* ---------- QR attendance ---------- */
  var scanStream = null, scanTimer = null, scanLast = { code: '', at: 0 }, scanDetector = null;

  function qrSvg(text) {
    try {
      var qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
    } catch (e) {
      return '<div class="mini">تعذر توليد الكود</div>';
    }
  }

  function beep(ok) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = ok ? 880 : 320;
      g.gain.value = 0.06;
      o.connect(g); g.connect(ctx.destination);
      o.start();
      setTimeout(function () { o.stop(); ctx.close(); }, ok ? 140 : 220);
    } catch (e) { }
  }

  function scanSetStatus(msg, cls) {
    var el = document.getElementById('scanStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'scan-status ' + (cls || '');
  }
  function scanUpdateCount() {
    var el = document.getElementById('scanCount');
    if (!el) return;
    var date = state.attDate || todayISO();
    var rec = sessionRecord(state.attGroup, date);
    var list = groupStudents(state.attGroup);
    var p = rec ? list.filter(function (s) { return rec.entries[s.id] === 'present'; }).length : 0;
    el.textContent = 'حاضر ' + p + ' من ' + list.length;
  }

  function handleScanCode(raw) {
    var code = String(raw || '').trim().toUpperCase();
    if (!code) return { ok: false, reason: 'empty' };
    var date = state.attDate || todayISO();
    var gid = state.attGroup;
    var s = DB.students.filter(function (x) { return String(x.code).toUpperCase() === code; })[0];
    if (!s) {
      scanSetStatus('كود غير معروف: ' + code, 'err'); beep(false);
      return { ok: false, reason: 'unknown' };
    }
    if (s.groupId !== gid) {
      scanSetStatus(s.name + ' في ' + groupShort(groupOf(s.groupId)) + '، مش المجموعة دي', 'err'); beep(false);
      return { ok: false, reason: 'wrong-group', student: s.name };
    }
    var rec = sessionRecord(gid, date);
    if (!rec) { rec = { id: 'a-' + gid + '-' + date, groupId: gid, date: date, entries: {} }; DB.attendance.push(rec); }
    if (rec.entries[s.id] === 'present') {
      scanSetStatus('⚠️ ' + s.name + ' مسجل حاضر بالفعل', 'dup'); beep(false);
      return { ok: false, reason: 'duplicate', student: s.name };
    }
    rec.entries[s.id] = 'present';
    save();
    scanSetStatus('✅ ' + s.name + ' — تم التسجيل', 'ok'); beep(true);
    scanUpdateCount();
    renderKeepScroll();
    return { ok: true, student: s.name, code: code };
  }
  window.addEventListener('daftar-scan', function (e) { handleScanCode(e.detail && e.detail.code); });
  document.addEventListener('daftar-installable', function () { if (state.view === 'home') render(); });

  function stopScanner() {
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    if (scanStream) { scanStream.getTracks().forEach(function (t) { t.stop(); }); scanStream = null; }
    var v = document.getElementById('scanVideo');
    if (v) { try { v.pause(); } catch (e) { } }
  }

  function scanLoop() {
    var v = document.getElementById('scanVideo');
    if (!v || !scanStream) return;
    if (v.readyState >= 2 && v.videoWidth) {
      var canvas = document.getElementById('scanCanvas');
      if (!canvas) { canvas = document.createElement('canvas'); canvas.id = 'scanCanvas'; canvas.style.display = 'none'; document.body.appendChild(canvas); }
      var w = 640, h = Math.round(v.videoHeight * 640 / v.videoWidth) || 480;
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, w, h);
      try {
        if (scanDetector && scanDetector.detect) {
          scanDetector.detect(v).then(function (codes) {
            if (codes && codes.length) onDetected(codes[0].rawValue);
          }).catch(function () { });
        } else if (window.jsQR) {
          var img = ctx.getImageData(0, 0, w, h);
          var res = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
          if (res && res.data) onDetected(res.data);
        }
      } catch (e) { }
    }
    scanTimer = setTimeout(scanLoop, 220);
  }

  function onDetected(code) {
    var now = Date.now();
    if (code === scanLast.code && now - scanLast.at < 2500) return;
    scanLast = { code: code, at: now };
    handleScanCode(code);
  }

  function startScanner() {
    var v = document.getElementById('scanVideo');
    if (!v) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      scanSetStatus('المتصفح مش بيدعم الكاميرا — استخدم الأزرار أو اكتب الكود', 'err'); return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(function (stream) {
        scanStream = stream;
        v.srcObject = stream;
        v.setAttribute('playsinline', '');
        var p = v.play(); if (p && p.catch) p.catch(function () { });
        if ('BarcodeDetector' in window) {
          try { scanDetector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { scanDetector = null; }
        }
        scanSetStatus('وجّه الكاميرا ناحية كارت الطالب', '');
        scanUpdateCount();
        scanLoop();
      })
      .catch(function (err) {
        var msg = 'الكاميرا مش متاحة';
        if (String(err && err.name) === 'NotAllowedError') msg = 'لازم تسمح للبرنامج باستخدام الكاميرا';
        scanSetStatus(msg + ' — استخدم الأزرار أو اكتب الكود تحت', 'err');
      });
  }

  function sheetScanner() {
    var g = groupOf(state.attGroup);
    var date = state.attDate || todayISO();
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>مسح QR — ' + esc(groupShort(g)) + ' · ' + arDate(date) + '</h3>';
    h += '<div class="scan-wrap"><video id="scanVideo" playsinline muted autoplay></video><div class="scan-frame"></div></div>';
    h += '<div id="scanStatus" class="scan-status">بنجهّز الكاميرا…</div>';
    h += '<div id="scanCount" class="mini" style="text-align:center;margin-bottom:8px">حاضر 0</div>';
    h += '<div class="field"><label>أو اكتب كود الطالب</label><input id="manualCode" placeholder="DF-1001" dir="ltr" autocomplete="off"></div>';
    h += '<button class="btn primary block" data-action="manual-scan">تسجيل بالكود</button>';
    h += '<button class="btn ghost block" data-action="close-scanner" style="margin-top:8px">إغلاق الكاميرا</button>';
    openSheet(h);
    startScanner();
  }

  function cardsHead(groupId) {
    var g = groupOf(groupId);
    return '<div class="print-head">كروت حضور — ' + esc(groupLabel(g)) + ' · ' + esc(DB.settings.teacherName) + ' · ' + esc(DB.settings.subject) + '</div>';
  }

  function cardsGrid(groupId) {
    var list = groupStudents(groupId);
    var h = '';
    list.forEach(function (s) {
      h += '<div class="qr-card">';
      h += '  <div class="qr-box">' + qrSvg(s.code) + '</div>';
      h += '  <div class="qr-name">' + esc(s.name) + '</div>';
      h += '  <div class="qr-code">' + esc(s.code) + '</div>';
      h += '  <div class="qr-foot">دفتر · Datrix</div>';
      h += '</div>';
    });
    return h;
  }

  function cardsPage(groupId) {
    return '<div class="print-page">' + cardsHead(groupId) + '<div class="cards-grid">' + cardsGrid(groupId) + '</div></div>';
  }

  function sheetPrintCards() {
    var h = '';
    h += '<div class="grab"></div>';
    h += '<h3>طباعة كروت QR</h3>';
    h += '<div class="filters">';
    DB.groups.forEach(function (g) {
      h += '<button data-action="print-pick" data-group="' + g.id + '" class="' + (state.printGroup === g.id ? 'on' : '') + '">' + esc(groupShort(g)) + '</button>';
    });
    h += '<button data-action="print-pick" data-group="all" class="' + (state.printGroup === 'all' ? 'on' : '') + '">كل المجموعات</button>';
    h += '</div>';
    h += '<div class="mini" style="margin-bottom:8px">' + (state.printGroup === 'all' ? 'كل مجموعة هتطلع في صفحة لوحدها' : 'المجموعة في صفحة واحدة') + '</div>';
    var pvGroup = state.printGroup === 'all' ? DB.groups[0].id : state.printGroup;
    h += '<div class="mini" style="font-weight:700;color:var(--ink);margin-bottom:6px">' + esc(groupLabel(groupOf(pvGroup))) + (state.printGroup === 'all' ? ' (معاينة أول مجموعة)' : '') + '</div>';
    h += '<div class="cards-preview">' + cardsGrid(pvGroup) + '</div>';
    h += '<button class="btn primary block" data-action="do-print">🖨 طباعة الآن</button>';
    h += '<p class="mini" style="margin-top:8px">اطبع الكروت، قصّها، وادّي كل طالب كارته. الكارت اللي بيتلغي بيتطبع تاني من هنا.</p>';
    openSheet(h);
  }

  function doPrint() {
    var area = document.getElementById('printArea');
    if (!area) return;
    var gs = state.printGroup === 'all' ? DB.groups.map(function (g) { return g.id; }) : [state.printGroup];
    area.innerHTML = gs.map(cardsPage).join('');
    window.print();
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) {
      if (e.target.id === 'sheetWrap') closeSheet();
      return;
    }
    var a = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');

    if (a === 'nav') {
      state.view = el.getAttribute('data-view');
      closeSheet(); render(); window.scrollTo(0, 0); return;
    }
    if (a === 'session-tab') { state.sessionTab = el.getAttribute('data-tab'); render(); return; }
    if (a === 'pick-group') { state.attGroup = el.getAttribute('data-group'); state.examId = null; render(); return; }
    if (a === 'pick-exam') { state.examId = el.getAttribute('data-exam'); render(); return; }
    if (a === 'filter-group') { state.groupFilter = el.getAttribute('data-group'); render(); return; }
    if (a === 'pay-filter') { state.payFilter = el.getAttribute('data-f'); render(); return; }
    if (a === 'open-student') { sheetStudent(id); return; }
    if (a === 'open-attendance') {
      state.view = 'sessions'; state.sessionTab = 'att';
      state.attGroup = el.getAttribute('data-group'); state.attDate = todayISO();
      render(); window.scrollTo(0, 0); return;
    }
    if (a === 'att') {
      var date = el.getAttribute('data-date');
      var status = el.getAttribute('data-status');
      var g = studentOf(id).groupId;
      var rec = sessionRecord(g, date);
      if (!rec) { rec = { id: 'a-' + g + '-' + date, groupId: g, date: date, entries: {} }; DB.attendance.push(rec); }
      if (rec.entries[id] === status) delete rec.entries[id]; else rec.entries[id] = status;
      save(); renderKeepScroll(); return;
    }
    if (a === 'all-present') {
      var date2 = state.attDate || todayISO();
      var g2 = state.attGroup;
      var rec2 = sessionRecord(g2, date2);
      if (!rec2) { rec2 = { id: 'a-' + g2 + '-' + date2, groupId: g2, date: date2, entries: {} }; DB.attendance.push(rec2); }
      groupStudents(g2).forEach(function (s) { rec2.entries[s.id] = 'present'; });
      save(); renderKeepScroll(); toast('تم تسجيل الكل حاضر'); return;
    }
    if (a === 'pay') { sheetPay(id); return; }
    if (a === 'save-payment') {
      var s = studentOf(id);
      var amount = Number(document.getElementById('payAmount').value || 0);
      var pdate = document.getElementById('payDate').value || todayISO();
      var method = document.getElementById('payMethod').value;
      var note = document.getElementById('payNote').value.trim();
      var base = s.paidUntil > pdate ? s.paidUntil : pdate;
      s.paidUntil = addMonths(base, 1);
      DB.payments.push({ id: uid('p'), studentId: s.id, amount: amount, date: pdate, method: method, note: note || 'اشتراك شهر ' + monthLabel(monthOf(s.paidUntil)) });
      save(); closeSheet(); render();
      toast('تم تسجيل ' + money(amount) + ' — مدفوع حتى ' + arDate(s.paidUntil));
      return;
    }
    if (a === 'add-student') { sheetAddStudent(); return; }
    if (a === 'save-student') {
      var name = document.getElementById('stName').value.trim();
      if (!name) { toast('اكتب اسم الطالب'); return; }
      var gid = document.getElementById('stGroup').value;
      var g3 = groupOf(gid);
      var fee = Number(document.getElementById('stFee').value || g3.fee);
      var num = 1001 + DB.students.length * 3;
      var code = 'DF-' + num;
      while (DB.students.some(function (x) { return x.code === code; })) { num++; code = 'DF-' + num; }
      DB.students.push({
        id: uid('s'), name: name, code: code, groupId: gid, grade: g3.name,
        parentName: document.getElementById('stParent').value.trim() || 'ولي أمر ' + name.split(' ')[0],
        phone: document.getElementById('stPhone').value.trim() || '01000000000',
        studentPhone: (document.getElementById('stStudentPhone') || {}).value ? document.getElementById('stStudentPhone').value.trim() : '',
        demo: false,
        joined: todayISO(), fee: fee, paidUntil: addMonths(todayISO(), 1), ability: 0.7, note: ''
      });
      save(); closeSheet(); render(); toast('تم إضافة ' + name); return;
    }
    if (a === 'new-exam') { sheetNewExam(); return; }
    if (a === 'save-exam') {
      var title = document.getElementById('exTitle').value.trim();
      if (!title) { toast('اكتب عنوان الامتحان'); return; }
      var eg = document.getElementById('exGroup').value;
      var max = Number(document.getElementById('exMax').value || 30);
      var exDate = document.getElementById('exDate').value || todayISO();
      var nid = uid('e');
      DB.exams.push({ id: nid, groupId: eg, title: title, date: exDate, max: max });
      DB.grades[nid] = {};
      state.attGroup = eg; state.examId = nid; state.sessionTab = 'grades';
      save(); closeSheet(); render(); toast('تم إضافة الامتحان'); return;
    }
    if (a === 'copy-msg') { copyText(parentMessage(studentOf(id), el.getAttribute('data-target') || 'parent')); return; }
    if (a === 'msg-target') { updateMsgTarget(id, el.getAttribute('data-target')); return; }
    if (a === 'edit-student') { sheetEditStudent(id); return; }
    if (a === 'save-student-edit') {
      var es = studentOf(id);
      es.name = document.getElementById('edName').value.trim() || es.name;
      es.groupId = document.getElementById('edGroup').value;
      es.grade = groupOf(es.groupId).name;
      es.parentName = document.getElementById('edParent').value.trim() || es.parentName;
      es.phone = document.getElementById('edPhone').value.trim();
      es.studentPhone = document.getElementById('edStudentPhone').value.trim();
      es.fee = Number(document.getElementById('edFee').value || es.fee);
      save(); closeSheet(); render(); toast('تم حفظ بيانات ' + es.name);
      return;
    }
    if (a === 'close-sheet') { closeSheet(); return; }
    if (a === 'open-settings') { sheetSettings(); return; }
    if (a === 'save-settings') {
      DB.settings.teacherName = document.getElementById('setName').value.trim() || DB.settings.teacherName;
      DB.settings.subject = document.getElementById('setSubject').value.trim();
      DB.settings.phone = document.getElementById('setPhone').value.trim();
      DB.settings.center = document.getElementById('setCenter').value.trim();
      save(); closeSheet(); render(); toast('تم حفظ الإعدادات'); return;
    }
    if (a === 'reset-data') {
      DB = window.SEED.build(); save(); closeSheet();
      state = { view: 'home', sessionTab: 'att', groupFilter: 'all', search: '', attGroup: null, attDate: null, examId: null, payFilter: 'all', reportMonth: null };
      initDefaults(); render(); toast('تم استرجاع البيانات التجريبية'); return;
    }
    if (a === 'do-install') { document.dispatchEvent(new CustomEvent('daftar-install')); return; }
    if (a === 'open-scanner') { sheetScanner(); return; }
    if (a === 'close-scanner') { stopScanner(); closeSheet(); return; }
    if (a === 'manual-scan') {
      var mc = document.getElementById('manualCode');
      if (mc) { handleScanCode(mc.value); mc.value = ''; }
      return;
    }
    if (a === 'open-print') { state.printGroup = state.printGroup || state.attGroup; sheetPrintCards(); return; }
    if (a === 'print-pick') { state.printGroup = el.getAttribute('data-group'); sheetPrintCards(); return; }
    if (a === 'do-print') { doPrint(); return; }
    if (a === 'download-backup') { downloadBackup(); return; }
    if (a === 'restore-backup') {
      var rf = document.getElementById('restoreFile');
      if (rf) rf.click();
      return;
    }
    if (a === 'print') { window.print(); return; }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'q') {
      state.search = t.value;
      var pos = t.value.length;
      render();
      var n = document.getElementById('q');
      if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (err) { } }
      return;
    }
    if (t.id === 'reportMonth') { state.reportMonth = t.value; render(); return; }
    if (t.hasAttribute('data-grade')) {
      var sid = t.getAttribute('data-grade'), exid = t.getAttribute('data-exam');
      var ex = DB.exams.filter(function (x) { return x.id === exid; })[0];
      var raw = t.value.trim();
      var v = raw === '' ? null : Math.max(0, Math.min(ex.max, Number(raw)));
      DB.grades[exid] = DB.grades[exid] || {};
      if (v === null) delete DB.grades[exid][sid]; else DB.grades[exid][sid] = v;
      save();
      var lv = levelOf(v === null ? null : Math.round(v / ex.max * 100));
      var chip = document.getElementById('lvl-' + sid);
      if (chip) { chip.className = 'chip ' + lv.cls; chip.textContent = v === null ? '—' : lv.label; }
      var gs = groupStudents(ex.groupId);
      var vals = gs.map(function (s) { var gg = DB.grades[exid] || {}; return gg[s.id]; }).filter(function (x) { return typeof x === 'number'; });
      var avg = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
      var pct = Math.round(avg / ex.max * 100);
      var av = document.getElementById('examAvg'); if (av) av.textContent = avg + '/' + ex.max;
      var pc = document.getElementById('examPct'); if (pc) pc.textContent = 'متوسط المجموعة ' + pct + '%';
      var bar = document.getElementById('examBar'); if (bar) bar.style.width = pct + '%';
      return;
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target.id === 'attDate') { state.attDate = e.target.value; render(); return; }
    if (e.target.id === 'restoreFile') {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try { restoreFrom(String(reader.result)); }
        catch (err) { toast('الملف مش نسخة احتياطية صحيحة'); }
      };
      reader.readAsText(f);
      return;
    }
    if (e.target.id === 'stGroup') {
      var g = groupOf(e.target.value);
      var feeInput = document.getElementById('stFee');
      if (feeInput) feeInput.value = g.fee;
      return;
    }
  });

  /* ---------- init ---------- */
  function initDefaults() {
    var today = new Date().getDay();
    var g = DB.groups.filter(function (x) { return x.dayNum === today; })[0] || DB.groups[0];
    state.attGroup = state.attGroup || g.id;
    state.attDate = todayISO();
    state.reportMonth = monthOf(todayISO());
  }

  function loadDB() {
    try {
      var raw = localStorage.getItem(LS);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.students && d.students.length) {
          d.students.forEach(function (st) { if (typeof st.studentPhone !== 'string') st.studentPhone = ''; });
          return d;
        }
      }
    } catch (e) { }
    var seed = window.SEED.build();
    try { localStorage.setItem(LS, JSON.stringify(seed)); } catch (e) { }
    return seed;
  }

  DB = loadDB();
  initDefaults();
  try {
    var go = new URLSearchParams(location.search).get('go');
    if (go && ['home', 'students', 'sessions', 'payments', 'reports'].indexOf(go) > -1) state.view = go;
  } catch (e) { }
  render();
})();

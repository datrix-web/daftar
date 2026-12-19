/* بيانات تجريبية واقعية — نظام «دفتر» لمتابعة الطلاب */
window.SEED = (function () {
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rnd = mulberry32(20261219);
  function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
  function iso(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function addDays(isoStr, n) {
    var p = isoStr.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2] + n);
    return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  var groups = [
    { id: 'g1', name: 'ثالثة ثانوي', dayName: 'السبت', dayNum: 6, time: '٤:٠٠ عصراً', fee: 400, place: 'قاعة ١' },
    { id: 'g2', name: 'ثالثة ثانوي', dayName: 'الأحد', dayNum: 0, time: '٦:٠٠ مساءً', fee: 400, place: 'قاعة ١' },
    { id: 'g3', name: 'ثانية ثانوي', dayName: 'الثلاثاء', dayNum: 2, time: '٥:٠٠ عصراً', fee: 300, place: 'قاعة ٢' }
  ];

  var raw = [
    ['أحمد سيد عبد الحميد', 'g1', 0.90, 0],
    ['مريم مصطفى كامل', 'g1', 0.82, 1],
    ['يوسف إبراهيم شعبان', 'g1', 0.44, 3],
    ['سلمى محمود عطية', 'g1', 0.73, 0],
    ['كريم عبد الله فتحي', 'g1', 0.37, 4],
    ['نورهان رمضان السيد', 'g1', 0.88, 0],
    ['عمر هشام عبد العزيز', 'g1', 0.61, 1],
    ['حبيبة أشرف زكي', 'g1', 0.77, 1],
    ['مصطفى عادل النجار', 'g1', 0.53, 2],
    ['جنة طارق سليم', 'g1', 0.93, 0],
    ['محمد أنور الشامي', 'g2', 0.85, 0],
    ['أسماء جمال الدين', 'g2', 0.70, 1],
    ['زياد وليد مسعود', 'g2', 0.41, 3],
    ['رحمة سامي غانم', 'g2', 0.79, 0],
    ['علي حسن الشاذلي', 'g2', 0.64, 2],
    ['فاطمة ياسر منصور', 'g2', 0.90, 0],
    ['عبد الرحمن فؤاد حجازي', 'g2', 0.56, 1],
    ['ملك عمرو الشرقاوي', 'g2', 0.74, 1],
    ['طه سيد بدر', 'g3', 0.81, 0],
    ['هنا إيهاب الديب', 'g3', 0.68, 1],
    ['ياسين محمد الشافعي', 'g3', 0.47, 3],
    ['دينا صلاح عوض', 'g3', 0.86, 0],
    ['حمزة أيمن رشاد', 'g3', 0.59, 2],
    ['لينا خالد فرج', 'g3', 0.75, 0]
  ];

  var paidPattern = [
    '2026-12', '2026-12', '2026-11', '2026-12', '2026-10',
    '2027-01', '2026-12', '2026-11', '2026-12', '2026-12',
    '2026-12', '2026-12', '2026-11', '2027-01', '2026-12',
    '2026-12', '2026-10', '2026-12', '2026-12', '2026-11',
    '2026-12', '2026-12', '2026-12', '2026-11'
  ];

  function lastDayOfMonth(ym) {
    var p = ym.split('-').map(Number);
    var d = new Date(p[0], p[1], 0);
    return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  var students = [];
  var payments = [];
  raw.forEach(function (r, i) {
    var g = groups.filter(function (x) { return x.id === r[1]; })[0];
    var parts = r[0].split(' ');
    var code = 'DF-' + (1001 + i * 3);
    var ym = paidPattern[i];
    var monthsPaid = [];
    if (ym === '2026-10') monthsPaid = ['2026-09', '2026-10'];
    else if (ym === '2026-11') monthsPaid = ['2026-10', '2026-11'];
    else if (ym === '2026-12') monthsPaid = ['2026-11', '2026-12'];
    else monthsPaid = ['2026-11', '2026-12', '2027-01'];

    var st = {
      id: 's' + (i + 1),
      name: r[0],
      code: code,
      groupId: r[1],
      grade: g.name,
      parentName: 'أ. ' + parts.slice(1).join(' '),
      phone: '010' + ri(1, 9) + String(ri(1000000, 9999999)),
      studentPhone: '01' + ri(0, 2) + String(ri(10000000, 99999999)),
      joined: monthsPaid[0] + '-01',
      fee: g.fee,
      paidUntil: addDays(lastDayOfMonth(ym), 5),
      ability: r[2],
      note: ''
    };
    students.push(st);

    monthsPaid.forEach(function (m, k) {
      var d = iso(Number(m.split('-')[0]), Number(m.split('-')[1]), ri(1, 12));
      payments.push({
        id: 'p' + (payments.length + 1),
        studentId: st.id,
        amount: st.fee,
        date: d,
        method: k === 0 ? 'كاش' : (rnd() > 0.75 ? 'فودافون كاش' : 'كاش'),
        note: 'اشتراك شهر ' + m
      });
    });
  });

  // الحصص: ٤ حصص لكل مجموعة (بدون حصة اليوم)
  var sessionDates = {
    g1: ['2026-11-21', '2026-11-28', '2026-12-05', '2026-12-12'],
    g2: ['2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'],
    g3: ['2026-11-24', '2026-12-01', '2026-12-08', '2026-12-15']
  };

  var attendance = [];
  Object.keys(sessionDates).forEach(function (gid) {
    sessionDates[gid].forEach(function (date) {
      var entries = {};
      students.filter(function (s) { return s.groupId === gid; }).forEach(function (s) {
        var base = 0.05 + (1 - s.ability) * 0.35;
        var r = rnd();
        if (r < base) entries[s.id] = 'absent';
        else if (r < base + 0.09) entries[s.id] = 'late';
        else entries[s.id] = 'present';
      });
      attendance.push({ id: 'a-' + gid + '-' + date, groupId: gid, date: date, entries: entries });
    });
  });

  var examDefs = [
    { id: 'e1', groupId: 'g1', title: 'امتحان التفاضل', date: '2026-11-21', max: 30 },
    { id: 'e2', groupId: 'g1', title: 'امتحان التكامل', date: '2026-12-12', max: 40 },
    { id: 'e3', groupId: 'g2', title: 'امتحان التفاضل', date: '2026-11-22', max: 30 },
    { id: 'e4', groupId: 'g2', title: 'امتحان التكامل', date: '2026-12-13', max: 40 },
    { id: 'e5', groupId: 'g3', title: 'امتحان الجبر', date: '2026-12-01', max: 25 },
    { id: 'e6', groupId: 'g3', title: 'امتحان الهندسة التحليلية', date: '2026-12-15', max: 30 }
  ];

  var grades = {};
  examDefs.forEach(function (e) {
    grades[e.id] = {};
    students.filter(function (s) { return s.groupId === e.groupId; }).forEach(function (s) {
      var noise = (rnd() - 0.5) * 0.18;
      var pct = Math.max(0.12, Math.min(1, s.ability + noise));
      grades[e.id][s.id] = Math.round(e.max * pct);
    });
  });

  return {
    build: function () {
      return {
        version: 1,
        settings: {
          teacherName: 'أ. أحمد سالم',
          subject: 'الرياضيات',
          phone: '0100 123 4567',
          center: 'سنتر النخبة — كفر الدوار'
        },
        groups: groups,
        students: students,
        attendance: attendance,
        exams: examDefs,
        grades: grades,
        payments: payments
      };
    }
  };
})();

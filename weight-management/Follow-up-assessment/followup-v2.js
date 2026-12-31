/* =============================================================================
   体重管理 · 减重疗程随访评估（weight-management/Follow-up-assessment）
   -----------------------------------------------------------------------------
   v3：UI / 交互与首诊评估问卷（Medication-eligibility-assessment）完全一致，
   仅题目与选项内容不同。流程：一屏一题 + 进度条 + 姓名栏 → 提交前汇总（逐题可改）
   → 提交中转页 → 续药随访报告页。
   追问设计：勾「其他 / 新增用药 / 新就诊」不再弹横线，而是各出一道条件追问题
   （type 'o' 文本域 UI，同最后一题），条件消失时答案自动清空。
   数据交接：提交时写 localStorage['zzFollowupPayload']，报告页读取生成内容。
   ============================================================================= */
(function () {
  'use strict';

  /* ===================== 1. 入口 ===================== */
  /* 续药评估报告页（分流：面诊 / 维持当前剂量 / 建议增加剂量）；
     显式 index.html：file:// 直开时目录地址不会自动加载默认页 */
  var REPORT_MODE = new URLSearchParams(location.search).get('report') === 'daily' ? 'daily' : 'renewal';
  var REPORT_URL = '../Followup-report/index.html?report=' + REPORT_MODE;
  var HOME_URL = '../../online-service.html';
  var PAYLOAD_KEY = REPORT_MODE === 'daily' ? 'zzDailyFollowupPayload' : 'zzFollowupPayload';

  var TITLE_QUIZ = '体重管理随访评估';
  var TITLE_REVIEW = '确认提交内容';
  var TITLE_SUBMIT = '正在生成评估报告';

  /* ===================== 2. 题目 =====================
     · excl：互斥项（勾它清空其他，勾其他去掉它）
     · cond：条件题（返回假时整题跳过、答案清空，进度 / 汇总不计入）        */
  var USER_FEMALE = true;

  var HEALTH_O = ['开始服用新药或调整了原有药物', '刚就医、住院或查出了新的疾病'];
  if (USER_FEMALE) HEALTH_O.push('备孕、怀孕或处于哺乳期');
  HEALTH_O.push('以上都没有');

  var Q = [
    { t: '你现在的体重与腰围', k: 'body', type: 'n' },
    { t: '用药后食欲下降维持多长时间？', k: 'appetite', type: 's',
      o: ['维持一整周', '维持3-5天', '维持1到2天', '食欲下降不明显'] },
    { t: '你最近用药后有没有出现以下身体不适', k: 'dis', type: 'm', excl: '没有不适',
      o: ['没有不适', '反胃/恶心', '呕吐', '腹胀、反酸、爱打嗝', '腹泻', '便秘', '乏力、头晕', '心慌、感觉心跳变快', '皮肤过敏/起疹', '其他'],
      fill: { '其他': { key: 'disOther', ph: '请补充说明' } } },
    { t: '最难受的那几天，以下哪句话最能描述你的感受', k: 'disLevel', type: 's',
      cond: function () { return hasDiscomfort(); },
      o: ['轻微不适', '明显不适，但可以忍受', '严重不适，已经影响进食或日常生活'] },
    { t: '最难受的那几天，以下哪句话最能描述你的感受', k: 'disDuration', type: 's',
      cond: function () { return hasDiscomfort(); },
      o: ['开始几天出现过，现已缓解', '断断续续，时好时坏', '一直持续到现在'] },
    { t: '近期有没有以下这些情况出现', k: 'health', type: 'm', excl: '以上都没有',
      o: HEALTH_O },
    { t: '开始服用了哪些新药，或调整了哪些原有药物', k: 'medOpen', type: 'o',
      cond: function () { return many('health').indexOf('开始服用新药或调整了原有药物') > -1; } },
    { t: '具体因为什么就医、住院，或查出了什么疾病', k: 'dxOpen', type: 'o',
      cond: function () { return many('health').indexOf('刚就医、住院或查出了新的疾病') > -1; } },
    { t: '以下哪些饮食习惯符合你的情况', k: 'dietHabits', type: 'm',
      o: ['三餐规律，按时吃饭', '喜欢吃蔬菜、水果', '喜欢吃肉蛋奶或豆制品', '经常吃蛋糕、甜点或油炸食品', '经常吃宵夜', '经常吃外卖或在外就餐', '经常喝含糖饮料', '会适当补充营养补剂', '其他'],
      fill: { '其他': { key: 'dietOther', ph: '请补充说明' } } },
    { t: '以下哪些生活习惯符合你的情况', k: 'lifeHabits', type: 'm',
      o: ['每天久坐超过 6 小时', '每周规律运动 3 次以上', '平时喝水少，经常忘', '经常熬夜或睡不到6小时', '入睡困难，容易醒或多梦', '有吸烟习惯', '经常饮酒或应酬多', '其他'],
      fill: { '其他': { key: 'lifeOther', ph: '请补充说明' } } },
    { t: '你对目前的减重速度满意吗？', k: 'effect', type: 's',
      o: ['满意', '觉得有点慢', '觉得太快', '不确定'] },
    { t: '你还有什么想补充的？', k: 'open', type: 'o' }
  ];

  /* ===================== 3. 状态 ===================== */
  var ans = [];          /* 每题答案：单选存字符串，多选存数组 */
  var fills = {};        /* 「其他」行内补充：key → 文本（disOther / healthOther） */
  var cur = 0;
  var bw = 0, bc = 0;    /* 本次体重 kg / 腰围 cm */
  var mode = 'quiz';     /* quiz | review | submitting */
  var subStep = 0;
  var subTimer = null;
  var reviewFix = false;

  var ICON_BOX = '<svg class="opt__chk" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_RECORD_EDIT = '<svg aria-hidden="true" viewBox="0 0 14 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9.7 2.3l2 2L4.9 11.1l-2.7.7.7-2.7z"/><path d="M1.5 14.7h11"/></svg>';

  var view = null;
  var bar = null;
  var prog = null;

  /* ===================== 4. 工具 ===================== */
  var esc = ZZ.esc;
  var toast = ZZ.toast;
  var setTitle = ZZ.setTitle;

  function idx(k) { return Quiz.idx(Q, k); }
  function one(k) { return ans[idx(k)] || ''; }
  function many(k) { return ans[idx(k)] || []; }

  /* 不适程度题出现条件：不适题勾了「没有不适」以外的项 */
  function hasDiscomfort() {
    var d = many('dis');
    return d.length > 0 && !(d.length === 1 && d[0] === '没有不适');
  }

  function qVisible(n) {
    var c = Q[n].cond;
    return !c || c();
  }

  /* 条件消失时清空对应答案（防脏数据流入汇总 / 报告） */
  function normalizeHidden() {
    for (var i = 0; i < Q.length; i++) {
      if (Q[i].cond && !qVisible(i)) ans[i] = '';
    }
  }

  function visList() {
    var l = [];
    for (var i = 0; i < Q.length; i++) { if (qVisible(i)) l.push(i); }
    return l;
  }

  /* ===================== 5. 老客档案（Demo 数据模拟健康档案接口，仅用于姓名栏与报告交接） ===================== */
  var USER = {
    name: '李蔓',
    city: '上海',
    age: 32,
    sex: '女'
  };

  /* ===================== 5.2 提交前汇总 ===================== */
  function isAnswered(i) {
    var q = Q[i], a = ans[i];
    if (q.type === 'm') return !!(a && a.length);
    if (q.type === 'n') return !!bw;
    if (q.type === 'd') return !!(typeof a === 'string' && a);
    if (q.type === 'o') return true;      /* 追问 / 开放题选填，不设强制 */
    return !!(typeof a === 'string' && a);
  }

  function reviewVal(i) {
    var q = Q[i];
    var a = ans[i];
    if (q.type === 'm') {
      if (a && a.length) {
        return a.map(function (x) {
          return (q.fill && q.fill[x] && fills[q.fill[x].key]) ? x + '（' + fills[q.fill[x].key] + '）' : x;
        }).join('、');
      }
    }
    else if (q.type === 'n') { if (bw) return bw + ' kg' + (bc ? ' / ' + bc + ' cm' : ''); }
    else if (typeof a === 'string' && a) return a;
    return '';
  }

  function reviewHtml() {
    var rows = '';
    var number = 0;
    for (var i = 0; i < Q.length; i++) {
      if (!qVisible(i)) continue;
      number++;
      var q = Q[i];
      var v = reviewVal(i);
      rows += '<div class="rv__r">' +
        '<span class="rv__b"><i class="rv__q">' + number + '.' + esc(q.t) + '</i>' +
        '<b class="rv__v' + (v ? '' : ' is-empty') + '">' + esc(v || '未填写') + '</b></span>' +
        '<button class="rv__ed" type="button" data-rv="' + i + '" aria-label="修改第 ' + number + ' 题">' + ICON_RECORD_EDIT + '</button>' +
        '</div>';
    }

    return '' +
      '<section class="qb card">' +
      '<h1 class="qb__t">确认你提交的内容</h1>' +
      '<p class="sync-tip">提交后你的问卷信息会同步给医生和护士进行用药的评估</p>' +
      '<div class="rv">' + rows + '</div>' +
      '</section>';
  }

  function showReview() {
    normalizeHidden();
    mode = 'review';
    reviewFix = false;
    setTitle(TITLE_REVIEW);
    if (prog) { prog.hidden = true; prog.innerHTML = ''; }
    view.innerHTML = reviewHtml();
    renderBar();
    view.scrollTop = 0;
  }

  /* ===================== 5.2b 提交中转页 ===================== */
  var SUB_STEPS = [
    '已收到你的问卷',
    '正在核对用药记录',
    '正在生成你的评估报告'
  ];
  var SUB_GAP = 800;
  var SUB_TAIL = 600;

  function submittingHtml(done) {
    var rows = '';
    for (var i = 0; i < SUB_STEPS.length; i++) {
      var cls = i < done ? ' is-done' : (i === done ? ' is-on' : '');
      rows += '<div class="sub__r' + cls + '">' +
        '<span class="sub__d" aria-hidden="true"></span>' +
        '<span class="sub__t">' + esc(SUB_STEPS[i]) + '</span>' +
        '</div>';
    }
    var allDone = done >= SUB_STEPS.length;
    return '' +
      '<section class="qb card qb--submitting">' +
      '<div class="subintro">' +
      '<div class="subload' + (allDone ? ' is-done' : '') + '" aria-hidden="true"></div>' +
      '<h1 class="qb__t">正在生成你的评估报告</h1>' +
      '<p class="qb__s">我们正在整理你填写的情况，大约需要几秒。</p>' +
      '</div>' +
      '<div class="sub" aria-live="polite">' + rows + '</div>' +
      '</section>' +
      '<p class="foot">本页面会自动跳转。' + ZZ.CFG.DISC_FORM + '</p>';
  }

  /* 问卷结果交给报告页：localStorage['zzFollowupPayload']（追问答案归入 ex） */
  function saveResult() {
    try {
      localStorage.setItem(PAYLOAD_KEY, JSON.stringify({
        t: Date.now(),
        w: bw || '', c: bc || '',
        appetite: one('appetite'),
        dis: many('dis'),
        disLevel: one('disLevel'),
        disDuration: one('disDuration'),
        reportMode: REPORT_MODE,
        dietHabits: many('dietHabits'),
        lifeHabits: many('lifeHabits'),
        effect: one('effect'),
        health: many('health'),
        open: one('open') || '',
        ex: {
          disOther: fills.disOther || '',
          dietOther: fills.dietOther || '',
          lifeOther: fills.lifeOther || '',
          medOther: one('medOpen') || '',
          dxOther: one('dxOpen') || '',
          healthOther: fills.healthOther || ''
        },
        user: { name: USER.name, age: USER.age, sex: USER.sex, city: USER.city }
      }));
    } catch (e) { /* 隐私模式等场景静默失败，报告页走空态 */ }
  }

  function startSubmit() {
    normalizeHidden();
    saveResult();
    mode = 'submitting';
    subStep = 0;
    setTitle(TITLE_SUBMIT);
    if (prog) { prog.hidden = true; prog.innerHTML = ''; }
    view.innerHTML = submittingHtml(0);
    renderBar();
    view.scrollTop = 0;
    tickSubmit();
  }

  function tickSubmit() {
    clearTimeout(subTimer);
    if (subStep < SUB_STEPS.length) {
      subTimer = setTimeout(function () {
        if (mode !== 'submitting') return;
        subStep++;
        view.innerHTML = submittingHtml(subStep);
        tickSubmit();
      }, SUB_GAP);
      return;
    }
    subTimer = setTimeout(function () {
      /* 首页「续费」阶段据此在「线上续药 / 做随访评估」间切换 */
      if (REPORT_MODE === 'renewal') ZZ.markFollowupDone();
      location.href = REPORT_URL;
    }, SUB_TAIL);
  }

  /* ===================== 5.3 答题区渲染 ===================== */
  function questionnaireProfileHtml() {
    var avatar = USER.sex === '男' ? 'report-profile-avatar.png' : 'questionnaire-profile-female.png';
    return '<section class="quiz-person">' +
      '<img class="quiz-person__avatar" src="../../design-assets/' + avatar + '" width="23" height="23" alt="">' +
      '<div class="quiz-person__identity">' +
      '<span class="quiz-person__name">' + esc(USER.name) + '</span>' +
      '<span class="quiz-person__meta">' + esc(USER.sex + ' ' + USER.age + '岁') + '</span>' +
      '</div></section>';
  }

  function renderProgress() {
    var l = visList();
    var step = l.indexOf(cur) + 1;
    return '' +
      '<section class="prog card">' +
      '<div class="prog__top">' +
      '<span class="prog__step">第 <b class="tnum">' + step + '</b> / ' + l.length + ' 题</span>' +
      '<span class="prog__hint">约 2 分钟</span>' +
      '</div>' +
      '<div class="prog__bar"><i style="width:' + (step / l.length * 100) + '%"></i></div>' +
      '</section>';
  }

  /* 体重 / 腰围（本次测量） */
  function renderMeasure() {
    return '' +
      '<div class="nums">' +
      '<label class="num"><span class="num__k">体重</span>' +
      '<input id="inW" type="number" inputmode="decimal" min="0" max="300" placeholder="请输入" value="' + (bw || '') + '">' +
      '<span class="num__u">kg</span></label>' +
      '<label class="num"><span class="num__k">腰围</span>' +
      '<input id="inC" type="number" inputmode="decimal" min="0" max="200" placeholder="选填" value="' + (bc || '') + '">' +
      '<span class="num__u">cm</span></label>' +
      '</div>';
  }

  /* 注射日期 */
  function renderDate(q) {
    var v = typeof ans[cur] === 'string' ? ans[cur] : '';
    return '' +
      '<section class="qb card">' +
      '<h1 class="qb__t">' + esc(q.t) + '</h1>' +
      '<div class="nums">' +
      '<label class="num"><span class="num__k">日期</span>' +
      '<input id="inD" type="date" max="2026-12-31" value="' + esc(v) + '">' +
      '<button class="date__pick" id="datePickBtn" type="button" aria-label="选择用药日期">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9h17"/></svg>' +
      '</button>' +
      '</label>' +
      '</div>' +
      '</section>';
  }

  /* 开放题 / 条件追问题（type 'o'）：文本域 */
  function renderOpen() {
    var q = Q[cur];
    var v = typeof ans[cur] === 'string' ? ans[cur] : '';
    return '' +
      '<section class="qb card">' +
      '<h1 class="qb__t">' + esc(q.t) + '</h1>' +
      (q.k === 'open' ? '<p class="open-hint" id="openHint">如果有漏针、自行调整剂量、停药想法，或新的血糖数据、饮食运动变化，可以写在这里帮助医生更全面地了解你。</p>' : '') +
      (q.s ? '<p class="qb__s">' + esc(q.s) + '</p>' : '') +
      '<div class="ta">' +
      '<textarea id="inOpen" maxlength="1000" placeholder="选填"' + (q.k === 'open' ? ' aria-describedby="openHint"' : '') + '>' + esc(v) + '</textarea>' +
      '</div>' +
      '</section>';
  }

  function renderQuestion() {
    var q = Q[cur];
    if (q.type === 'o') return renderOpen();
    if (q.type === 'd') return renderDate(q);
    var html = Quiz.question(q, cur, ans, esc, ICON_BOX, renderMeasure, 'n');
    /* 「其他」行内补充（同首诊 .oth）：勾选后原地展开，不跳题 */
    if (q.type === 'm' && q.fill && ans[cur] && ans[cur].indexOf('其他') > -1) {
      var f = q.fill['其他'];
      html = html.replace('</section>',
        '<div class="oth"><input data-fill="' + f.key + '" type="text" maxlength="200" placeholder="' + esc(f.ph) + '" value="' + esc(fills[f.key] || '') + '"></div></section>');
    }
    return html;
  }

  function renderBar() {
    if (!bar) return;
    bar.hidden = false;

    if (mode === 'review') {
      bar.innerHTML = '<button class="btn btn--ghost" id="backQuizBtn" type="button">返回问卷</button>' +
        '<button class="btn" id="submitBtn" type="button">确认并提交</button>';
      bar.querySelector('#backQuizBtn').addEventListener('click', function () {
        mode = 'quiz';
        reviewFix = false;
        var l = visList();
        goTo(l[l.length - 1]);
      });
      bar.querySelector('#submitBtn').addEventListener('click', startSubmit);
      return;
    }

    if (mode === 'submitting') {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }

    if (mode === 'quiz') {
      var locked = !isAnswered(cur);
      var l = visList();
      var mainTx = reviewFix ? '保存并返回'
        : (cur === l[l.length - 1] ? '提交问卷' : '下一题');
      bar.innerHTML = (cur > 0 ? '<button class="btn btn--ghost" id="prevBtn" type="button">上一题</button>' : '') +
        '<button class="btn' + (locked ? ' is-locked' : '') + '" id="nextBtn" type="button" aria-disabled="' + (locked ? 'true' : 'false') + '">' +
        mainTx + '</button>';
      if (cur > 0) bar.querySelector('#prevBtn').addEventListener('click', goPrev);
      bar.querySelector('#nextBtn').addEventListener('click', goNext);
      return;
    }
  }

  /* keepScroll=true：重渲染后保持当前滚动位置（多选勾「其他」原地展开输入框时用），
     不触发任何 scrollIntoView / 自动定位 / 滚动动画 */
  function renderQuiz(keepScroll) {
    if (prog) {
      prog.hidden = !!reviewFix;
      prog.innerHTML = reviewFix ? '' : questionnaireProfileHtml() + renderProgress();
    }
    var st = keepScroll ? view.scrollTop : 0;
    view.innerHTML = renderQuestion();
    bindQuiz();
    renderBar();
    view.scrollTop = st;
  }

  function bindQuiz() {
    var q = Q[cur];

    if (q.type === 'o') {
      var ta = view.querySelector('#inOpen');
      if (ta) {
        ta.addEventListener('input', function () {
          ans[cur] = this.value.slice(0, 1000);
        });
      }
      return;
    }

    if (q.type === 'n') {
      var inW = view.querySelector('#inW');
      var inC = view.querySelector('#inC');
      if (inW) inW.addEventListener('input', function () { bw = parseFloat(this.value) || 0; syncBarLock(); });
      if (inC) inC.addEventListener('input', function () { bc = parseFloat(this.value) || 0; });
      return;
    }

    if (q.type === 'd') {
      var inD = view.querySelector('#inD');
      if (inD) inD.addEventListener('input', function () { ans[cur] = this.value; syncBarLock(); });
      var datePickBtn = view.querySelector('#datePickBtn');
      if (datePickBtn && inD) datePickBtn.addEventListener('click', function () {
        if (typeof inD.showPicker === 'function') {
          try { inD.showPicker(); return; } catch (_) {}
        }
        inD.focus();
        inD.click();
      });
      return;
    }

    var opts = view.querySelectorAll('.opt');
    for (var j = 0; j < opts.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () { pick(btn.getAttribute('data-v')); });
      })(opts[j]);
    }

    /* 「其他」行内补充 */
    var oth = view.querySelector('[data-fill]');
    if (oth) {
      oth.addEventListener('input', function () { fills[oth.getAttribute('data-fill')] = this.value; });
    }
  }

  /* 输入型题目：随输入实时点亮/锁定「下一题」 */
  function syncBarLock() {
    if (mode !== 'quiz' || !bar) return;
    var btn = bar.querySelector('#nextBtn');
    if (!btn) return;
    var locked = !isAnswered(cur);
    btn.classList.toggle('is-locked', locked);
    btn.setAttribute('aria-disabled', locked ? 'true' : 'false');
  }

  /* ===================== 6. 答题交互 ===================== */
  var autoTimer = null;

  function goTo(n) {
    clearTimeout(autoTimer);
    n = Math.max(0, Math.min(Q.length - 1, n));
    /* 条件题：向前 / 向后都自动跳过 */
    while (n < Q.length - 1 && !qVisible(n)) n++;
    while (n > 0 && !qVisible(n)) n--;
    cur = n;
    renderQuiz();
  }

  function afterPick(delay) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      if (mode !== 'quiz') return;
      if (!isAnswered(cur)) return;
      if (reviewFix) { reviewFix = false; showReview(); return; }
      var l = visList(), pos = l.indexOf(cur);
      if (pos < l.length - 1) goTo(l[pos + 1]);
      else showReview();
    }, delay);
  }

  function pick(v) {
    var q = Q[cur];

    if (q.type === 'm') {
      if (!ans[cur]) ans[cur] = [];
      var excl = q.excl;
      if (excl && v === excl) {
        ans[cur] = [excl];
        if (q.fill) for (var fk in q.fill) fills[q.fill[fk].key] = '';
      } else {
        var at = ans[cur].indexOf(v);
        if (at > -1) {
          ans[cur].splice(at, 1);
          if (q.fill && q.fill[v]) fills[q.fill[v].key] = '';
        } else {
          ans[cur].push(v);
          var ni = ans[cur].indexOf(excl);
          if (excl && ni > -1) ans[cur].splice(ni, 1);
          /* 医学互斥：便秘与腹泻一般不会同时出现，勾其一自动取消另一项 */
          var PAIR = { '便秘': '腹泻', '腹泻': '便秘' };
          if (q.k === 'dis' && PAIR[v]) {
            var pi = ans[cur].indexOf(PAIR[v]);
            if (pi > -1) ans[cur].splice(pi, 1);
          }
        }
      }
      normalizeHidden();      /* 条件追问随勾选增减 */
      renderQuiz(true);       /* 多选原地重渲染：保持滚动位置，输入框就地展开 */
      /* 多选不自动跳题：由用户点「下一题」手动推进 */
      return;
    }

    ans[cur] = v;
    normalizeHidden();
    renderQuiz();
    afterPick(180);
  }

  function goPrev() {
    if (mode !== 'quiz' || cur <= 0) return;
    var l = visList(), pos = l.indexOf(cur);
    if (pos > 0) goTo(l[pos - 1]);
  }

  function goNext() {
    if (mode !== 'quiz') return;
    if (!isAnswered(cur)) { toast('先完成这道题，再继续'); return; }
    if (reviewFix) { reviewFix = false; showReview(); return; }
    var l = visList(), pos = l.indexOf(cur);
    if (pos < l.length - 1) goTo(l[pos + 1]);
    else showReview();
  }

  /* ===================== 8. 顶部导航 ===================== */
  function initNav() {
    var back = document.getElementById('backBtn');
    if (back) {
      back.addEventListener('click', function () {
        if (history.length > 1) history.back();
        else location.href = HOME_URL;
      });
    }
    var more = document.getElementById('moreBtn');
    if (more) {
      more.addEventListener('click', function () {
        toast(ZZ.CFG.DISC_TOAST);
      });
    }
  }

  /* 汇总页「修改」返回指定题 */
  function bindView() {
    if (!view) return;
    view.addEventListener('click', function (e) {
      var rv = e.target.closest('[data-rv]');
      if (rv) {
        reviewFix = true;
        mode = 'quiz';
        setTitle(TITLE_QUIZ);
        goTo(parseInt(rv.getAttribute('data-rv'), 10));
      }
    });
  }

  /* ===================== 9. 启动 ===================== */
  function init() {
    view = document.getElementById('view');
    bar = document.getElementById('paybar');
    prog = document.getElementById('prog');
    if (!view || !bar) return;
    view.classList.add('view-in');
    initNav();
    bindView();
    goTo(0);
  }

  document.addEventListener('DOMContentLoaded', init);
})();

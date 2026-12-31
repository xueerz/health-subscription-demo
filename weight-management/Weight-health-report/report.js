/* =============================================================================
   体重健康评估报告 · 渲染逻辑
   -----------------------------------------------------------------------------
   · 数据来自 report-data.js 的 CASES；报告文案只由 12 题问卷答案生成，
     不含病历、化验、历史体重等非问卷内容
   · BMI 一律用身高体重实时计算，不采用样本里的四舍五入值
   · 顶部一张概览卡：样本信息、BMI 数值与分类、状态评价；其后是 01–03 三个模块
   · 支持 ?case=FV-xxx 深链；右上角浮层切换样本，切换后 replaceState 更新地址
   · 所有文案经 ZZ.esc 转义，页面内不拼接未转义字符串
   ============================================================================= */
(function () {
  'use strict';

  var esc = ZZ.esc;
  var ID_RE = /^FV-\d{3}$/;

  var view = document.getElementById('view');
  var sheet = document.getElementById('sheet');
  var sheetList = document.getElementById('sheetList');
  var moreBtn = document.getElementById('moreBtn');
  var sheetClose = document.getElementById('sheetClose');
  var backBtn = document.getElementById('backBtn');
  var svcBtn = document.getElementById('svcBtn');
  var ctaBtn = document.getElementById('ctaBtn');

  var currentId = '';

  /* ---------- 计算与判读 ---------- */

  function bmiOf(c) {
    return c.w / Math.pow(c.h / 100, 2);
  }

  function bmiText(c) {
    return bmiOf(c).toFixed(1);
  }

  /* 中国成人 BMI 分类：<18.5 偏瘦 / 18.5–23.9 正常 / 24–27.9 超重 / ≥28 肥胖 */
  function bmiClass(bmi) {
    if (bmi < 18.5) return { t: '偏瘦', warn: false };
    if (bmi < 24) return { t: '正常', warn: false };
    if (bmi < 28) return { t: '超重', warn: true };
    return { t: '肥胖', warn: true };
  }

  function findCase(id) {
    for (var i = 0; i < CASES.length; i++) {
      if (CASES[i].id === id) return CASES[i];
    }
    return null;
  }

  function caseFromUrl() {
    var m = /[?&](?:case|id)=([^&#]+)/.exec(location.search);
    if (m) {
      var id = decodeURIComponent(m[1]).toUpperCase();
      if (ID_RE.test(id) && findCase(id)) return id;
    }
    return CASES.length ? CASES[0].id : '';
  }

  /* ---------- 片段 ---------- */

  function mod(title, body, after) {
    return '<section class="mod">'
      + '<div class="mod__hd"><img class="mod__logo" src="logo-modno.png" alt="">'
      + '<div class="mod__t">' + title + '</div></div>'
      + '<div class="card mod__body">' + body + '</div>'
      + (after || '')
      + '</section>';
  }

  function focusBlock(f, i) {
    return '<div class="focus">'
      + '<div class="focus__t"><span class="focus__no">' + (i + 1) + '</span>' + esc(f.t) + '</div>'
      + '<p class="focus__p">' + esc(f.text) + '</p>'
      + '</div>';
  }

  function lifeBlock(label, text) {
    return '<div class="life"><div class="life__t">' + label + '</div>'
      + '<p class="life__r">' + esc(text) + '</p></div>';
  }

  /* ---------- 模块 03 顶部固定内容：健康影响链（沿用 1120 版式，图标在 icons/） ---------- */

  var M5_LEAD = '不良的生活方式（暴饮暴食、缺乏运动、作息不佳）导致体重增加，进而引起血压、血糖、血脂等指标异常。异常指标持续发展，最终演变为高血压、糖尿病等不可逆的慢性疾病。';

  function chainBlock() {
    var cols = [
      ['icons/ico-life.png', '生活方式'],
      ['icons/ico-weight.png', '体重增加'],
      ['icons/ico-index.png', '指标异常'],
      ['icons/ico-chronic.png', '慢性疾病']
    ];
    var links = ['影响', '导致', '发展'];
    var h = '<div class="chain">';
    cols.forEach(function (col, i) {
      h += '<div class="chain__col"><span class="chain__ico">'
        + '<img src="' + col[0] + '" alt="" aria-hidden="true" loading="lazy" decoding="async"></span>'
        + '<b class="chain__t">' + col[1] + '</b></div>';
      if (i < links.length) {
        h += '<div class="chain__lk"><span>' + links[i] + '</span>'
          + '<svg class="chain__arrow" viewBox="0 0 32 12" fill="none" aria-hidden="true">'
          + '<path d="M1 6h29M25 1l5 5-5 5" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
      }
    });
    return h + '</div>';
  }

  /* ---------- 模块 03 底部：套餐服务介绍（与 Treatment-package 首卡内容一致） ---------- */

  function pkgBlock() {
    var items = [
      ['package-doctor.png', '专业医生的科学诊断'],
      ['package-medication.png', '循证充分的正规药物'],
      ['package-nutrition.png', '健康生活方式指导'],
      ['package-guidance.png', '护士1v1线上服务']
    ];
    return '<div class="pkgwrap">'
      + '<p class="pkgwrap__tail">卓正于2026年2月推出体重健康管理服务，已经帮助近万名患者解决体重困扰，培养更健康的生活方式。<a class="pkgwrap__more" href="../First%20treatment%20package/index.html">查看详情&gt;</a></p>'
      + '<div class="svc-grid">'
      + items.map(function (it) {
        return '<div class="svc"><img src="../../assets/pkg/' + it[0] + '" alt="' + it[1] + '" loading="lazy" decoding="async"><b>' + it[1] + '</b></div>';
      }).join('')
      + '</div>'
      + '</div>';
  }

  /* ---------- 渲染 ---------- */

  function render(id) {
    var c = findCase(id);
    if (!c) {
      view.innerHTML = '<p class="m1__summary">没有找到这份样本。</p>';
      return;
    }

    var bmi = bmiOf(c);
    var bmiStr = bmiText(c);
    var cls = bmiClass(bmi);

    var meta = [c.sex, c.age + ' 岁', '身高 ' + c.h + ' cm', '体重 ' + c.w + ' kg'];
    if (c.waist) meta.push('腰围 ' + c.waist + ' cm');
    var metaHtml = meta.map(function (t) {
      return '<span class="hero__meta-field">' + esc(t) + '</span>';
    }).join('');

    var html = '';

    /* 顶部一张卡：样本信息 + BMI + 状态评价，替代原先独立的 01 模块 */
    html += '<section class="card hero">'
      + '<div class="hero__heading"><div class="hero__name">评测样本 ' + esc(c.id) + '</div><div class="hero__actions"><a class="hero__icon" href="../Referral-entry/questionnaire-view.html" data-tip="问卷查看" aria-label="问卷查看"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/></svg></a><button class="hero__icon" type="button" data-save-report data-tip="保存报告" aria-label="保存报告"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/></svg></button></div></div>'
      + '<div class="hero__meta">' + metaHtml + '</div>'
      + '<div class="hero__row">'
      + '<div class="hero__bmi">' + bmiStr + '</div>'
      + '<span class="hero__chip' + (cls.warn ? ' hero__chip--warn' : '') + '">' + cls.t + '</span>'
      + '</div>'
      + '<p class="hero__eval">' + esc(c.m1.replace('{bmi}', bmiStr)) + '</p>'
      + '</section>';

    html += mod('你的健康关注点', c.focus.map(focusBlock).join(''));

    html += mod('生活方式建议',
      lifeBlock('饮食', c.life.diet)
      + lifeBlock('运动', c.life.exercise)
      + lifeBlock('其他', c.life.other)
    );

    html += mod('让健康管理更进一步',
      '<p class="next">' + M5_LEAD + '</p>' + chainBlock()
      + c.next.split('\n').filter(Boolean).map(function (p) {
        return '<p class="next">' + esc(p) + '</p>';
      }).join('')
      + pkgBlock()
    );

    html += '';


    html += '<p class="discl">本报告基于问卷信息生成，为初步评估与健康教育用途，不构成诊断和处方；具体诊疗方案以医生面诊为准。</p>';

    view.innerHTML = html;
    view.scrollTop = 0;
    currentId = c.id;

    renderSheet(c.id);
    syncUrl(c.id);
  }

  /* ---------- 样本切换浮层 ---------- */

  function renderSheet(activeId) {
    sheetList.innerHTML = CASES.map(function (c) {
      return '<button class="sheet__i' + (c.id === activeId ? ' is-on' : '') + '" type="button" data-id="' + esc(c.id) + '">'
        + '<span class="sheet__code">' + esc(c.id) + '</span>'
        + '<span class="sheet__meta">' + esc(c.sex + ' · ' + c.age + ' 岁 · BMI ' + bmiText(c)) + '</span>'
        + '<span class="sheet__tag">' + bmiClass(bmiOf(c)).t + '</span>'
        + '</button>';
    }).join('');
  }

  function syncUrl(id) {
    try {
      history.replaceState(null, '', location.pathname + '?case=' + encodeURIComponent(id));
    } catch (e) { /* 本地 file:// 预览时忽略 */ }
  }

  function openSheet() {
    renderSheet(currentId);
    sheet.hidden = false;
    sheetClose.focus();
  }

  function closeSheet() {
    sheet.hidden = true;
    moreBtn.focus();
  }

  /* ---------- 事件 ---------- */

  moreBtn.addEventListener('click', openSheet);
  sheetClose.addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) {
    if (e.target === sheet) closeSheet();
  });
  sheetList.addEventListener('click', function (e) {
    var btn = e.target.closest('.sheet__i');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    if (!findCase(id)) return;
    closeSheet();
    render(id);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  });

  var loginReminder = document.getElementById('loginReminder');
  var exitIntent = 'back';
  function leaveReport() {
    loginReminder.close();
    if (exitIntent === 'back' && history.length > 1) history.back();
    else location.href = '../Referral-entry/index.html';
  }
  function isReportLoggedIn() {
    try { return sessionStorage.getItem('zz:reportLoggedIn') === '1'; } catch (e) { return false; }
  }
  function requestReportExit(intent) {
    exitIntent = intent;
    if (intent === 'back' && isReportLoggedIn()) {
      location.href = '../Referral-entry/index.html';
      return;
    }
    if (!loginReminder.open) loginReminder.showModal();
  }
  backBtn.addEventListener('click', function () { requestReportExit('back'); });
  document.getElementById('leaveReportBtn').addEventListener('click', leaveReport);
  document.getElementById('loginReportBtn').addEventListener('click', function () {
    var reportCase = ID_RE.test(currentId) ? currentId : '';
    location.href = '../Referral-entry/report-login.html?next=report&case=' + encodeURIComponent(reportCase);
  });

  /* 真人护士答疑：沿用询问护士对话页，按底部入口（场景 8）呼起，带入当前样本的年龄与性别 */
  function nurseHref(c) {
    var q = '?entry=8';
    if (c && c.age) q += '&age=' + encodeURIComponent(c.age);
    if (c && c.sex) q += '&gender=' + encodeURIComponent(c.sex);
    return '../Weight-loss-assistant/index.html' + q;
  }

  /* 邀请亲友评估：优先系统分享，不支持时复制「标题 + 文案 + 评估入口链接」（与 Assessment-report 分享链路一致） */
  var SHARE_TITLE = '邀请你完成健康体重管理评估';
  var SHARE_TEXT = '10个小问题，快速了解自己是否需要进行体重管理';
  var IS_GUEST = /(^|[?&])guest=1(&|$)/.test(location.search);
  var SHARE_URL = new URL('../Medication-eligibility-assessment/index.html?state=new' + (IS_GUEST ? '&guest=1' : ''), location.href).toString();
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.hidden = false;
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1800);
  }

  svcBtn.addEventListener('click',async function(){
    var url=new URL('../Referral-entry/index.html',location.href).toString();
    try{
      if(navigator.share){await navigator.share({title:'邀请亲友评估',text:'邀请你了解适合自己的健康管理方式',url:url});return;}
      if(navigator.clipboard){await navigator.clipboard.writeText(url);toast('评估链接已复制，可发送给亲友');return;}
      window.prompt('复制评估链接，邀请亲友填写',url);
    }catch(e){if(e.name!=='AbortError')window.prompt('复制评估链接，邀请亲友填写',url);}
  });
  var nurseCode = document.getElementById('nurseCode');
  document.getElementById('nurseCodeClose').addEventListener('click', function () { nurseCode.close(); });
  async function copyAssessmentCode() {
    var code = 'A8K2 M9P6';
    var button = document.getElementById('referenceCopyCode');
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(code);
        var label = button.firstChild;
        label.textContent = '已复制 ';
        setTimeout(function () { label.textContent = '复制 '; }, 1500);
      } else window.prompt('复制报告ID', code);
    } catch (e) { window.prompt('复制报告ID', code); }
  }
  document.getElementById('referenceCopyCode').addEventListener('click', copyAssessmentCode);
  function fitNurseDialog() {
    if (!nurseCode.open) return;
    nurseCode.style.setProperty('--nurse-scale', '1');
    var fullHeight = nurseCode.offsetHeight;
    var available = Math.max(240, window.innerHeight - 100);
    nurseCode.style.setProperty('--nurse-scale', String(Math.min(1, available / fullHeight)));
  }
  ctaBtn.addEventListener('click',function(){nurseCode.showModal();fitNurseDialog();});
  window.addEventListener('resize', fitNurseDialog);
  var nurseHeader = nurseCode.querySelector('.nurse-reference-hero img');
  if (nurseHeader) nurseHeader.addEventListener('load', fitNurseDialog);
  view.addEventListener('click', function (e) {
    if (e.target.closest('#generateReportImage,[data-save-report]')) {
      if (window.ReportImage) window.ReportImage.open(view);
      else toast('图片工具正在加载，请稍后重试');
    }
  });
  /* ---------- 启动 ---------- */

  /* 注册 touchstart：iOS Safari 由此立即应用 :active 按压态，松手即释放 */
  document.addEventListener('touchstart', function () {}, { passive: true });

  if (typeof CASES !== 'undefined' && CASES.length) {
    render(caseFromUrl());
  } else {
    view.innerHTML = '<p class="m1__summary">样本数据未加载，请刷新页面重试。</p>';
  }
})();

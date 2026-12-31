/* =============================================================================
   体重管理 · 减重首诊用药套餐（weight-management/Treatment-package）
   静态内容页：套餐卡 + 支付后就诊流程 + 常见问题；
   吸底「开始体重管理」进入线上订阅下单页（Payment-Page）。
   ============================================================================= */
(function () {
  'use strict';

  /* 线上订阅下单页 */
  var PAY_URL = '../../Payment-Page/index.html';
  var DOSE_PRICE = null;      /* initDose 选中的档位药价（=套餐价），传给支付页 */
  var DOSE_SPEC_TX = null;    /* 档位描述（如「替尔泊肽注射液 20mg」），写入最近订单 */
  /* 返回兜底：本页由评估报告进入，无历史记录时回到报告页 */
  var BACK_URL = '../Assessment-report/index.html';

  /* 兜底人设：直接打开本页时使用（与报告页 normal 分支口径一致） */
  var FALLBACK = { name: '王倩', age: 35, gender: '女', height: 168, weight: 80, bmi: '28.3' };

  var toast = ZZ.toast;
  var esc = ZZ.esc;

  /* 报告生成时间：取当前打开时刻（演示口径），精确到分 */
  var GEN_TIME = (function () {
    var n = new Date();
    function p2(x) { return (x < 10 ? '0' : '') + x; }
    return n.getFullYear() + '-' + p2(n.getMonth() + 1) + '-' + p2(n.getDate()) +
      ' ' + p2(n.getHours()) + ':' + p2(n.getMinutes());
  })();

  /* 结论头：用户基础信息 + 套餐匹配度（读取报告页写入的问卷结果） */
  function readUser() {
    try {
      var raw = sessionStorage.getItem('zz:assessResult');
      if (!raw) return FALLBACK;
      var r = JSON.parse(raw);
      if (!r || !r.height || !r.weight) return FALLBACK;
      r.name = FALLBACK.name;
      r.age = FALLBACK.age;
      r.gender = FALLBACK.gender;
      return r;
    } catch (e) { return FALLBACK; }
  }

  function renderHero() {
    var el = document.getElementById('hero');
    if (!el) return;
    var u = readUser();
    var bmi = parseFloat(u.bmi) || (u.weight / Math.pow(u.height / 100, 2)).toFixed(1);
    el.innerHTML =
      '<div class="hero__hd">' +
      '<span class="hero__name">' + esc(u.name) + '</span>' +
      '<span class="hero__meta">' +
      '<span class="hero__meta-field">' + esc(u.gender || '') + '</span>' +
      '<span class="hero__meta-field">' + esc(u.age) + ' 岁</span>' +
      '<span class="hero__meta-field">' + esc(u.height) + 'cm / ' + esc(u.weight) + 'kg</span>' +
      '<span class="hero__meta-field">BMI ' + Number(bmi).toFixed(1) + '</span></span>' +
      '<button type="button" class="hero__info" id="genInfoBtn" aria-label="查看生成时间" aria-expanded="false">' +
      '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M12 11.2v4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="8" r="1.1" fill="currentColor"/></svg>' +
      '</button>' +
      '<span class="hero__tip" id="genTip" hidden>生成时间：' + GEN_TIME + '</span>' +
      '</div>';
  }

  /* 套餐匹配度进入可视区后播放一次：进度填充，气泡到目标位置时弹出 */
  function initMbarReveal() {
    var bar = document.querySelector('#hero .mbar');
    if (!bar) return;
    if (!('IntersectionObserver' in window)) {
      bar.classList.add('is-revealed');
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    }, { root: document.getElementById('view'), threshold: .45 });
    observer.observe(bar);
  }

  /* 折叠动画：与评估报告页同实现 */
  function setFold(el, open) {
    clearTimeout(el._foldT);
    el._open = open;
    if (open) {
      el.style.maxHeight = el.scrollHeight + 'px';
      el._foldT = setTimeout(function () {
        if (el._open) el.style.maxHeight = 'none';
      }, 340);
    } else {
      if (!el.style.maxHeight || el.style.maxHeight === 'none') {
        el.style.maxHeight = el.scrollHeight + 'px';
        void el.offsetHeight;
      }
      el.style.maxHeight = '0px';
    }
  }

  /* 生成时间气泡：点右上角 info 图标显示，点外面/再点一次收起（与评估报告页同实现） */
  function initGenInfo() {
    var btn = document.getElementById('genInfoBtn');
    var tip = document.getElementById('genTip');
    if (!btn || !tip) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      tip.hidden = !tip.hidden;
      btn.setAttribute('aria-expanded', String(!tip.hidden));
    });
    document.addEventListener('click', function (e) {
      if (tip.hidden || tip.contains(e.target)) return;
      tip.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  /* ===== 续药剂量与价格：按报告分流取下一档套餐 =====
     URL 参数（由续药评估报告「了解用药详情」带入，可单独手开演示）：
       disp=up|hold|face   分流结果，仅 up 递增到下一档
       drug=tirz|semi      替尔泊肽 | 司美格鲁肽
       dose=<上一周期剂量>  默认 tirz 10mg / semi 0.5mg
     价格表（档位：规格 / 药价）：
       替尔泊肽   10mg ¥580 · 20mg ¥880 · 30mg ¥1200 · 40mg ¥1500
       司美格鲁肽 0.25mg 0.68mg×1.5 ¥240 · 0.5mg 1.34mg×1.5 ¥390 ·
                  1.0mg 1.34mg×3 ¥660 · 1.7mg 2.27mg×3 ¥990 · 2.4mg 3.2mg×3 ¥1290
     套餐价 = 药价；原价 = 药价 + 400（立省 ¥400 同现行口径）             */
  function initDose() {
    var line = document.getElementById('drugLine');
    var desc = document.getElementById('drugDesc');
    var price = document.getElementById('drugPrice');
    var orig = document.getElementById('pkgOrig');
    var now = document.getElementById('pkgNow');
    /* 套餐介绍卡已移除：DOM 更新有则执行，剂量/价格计算始终进行（供购买链路使用） */

    var TIRZ = [
      { dose: 10, spec: '10mg', price: 580 },
      { dose: 20, spec: '20mg', price: 880 },
      { dose: 30, spec: '30mg', price: 1200 },
      { dose: 40, spec: '40mg', price: 1500 }
    ];
    var SEMI = [
      { dose: 0.25, spec: '0.68mg×1.5', price: 240 },
      { dose: 0.5,  spec: '1.34mg×1.5', price: 390 },
      { dose: 1.0,  spec: '1.34mg×3', price: 660 },
      { dose: 1.7,  spec: '2.27mg×3', price: 990 },
      { dose: 2.4,  spec: '3.2mg×3', price: 1290 }
    ];

    var q = new URLSearchParams(location.search);
    var disp = q.get('disp');
    var drug = q.get('drug') === 'semi' ? 'semi' : 'tirz';
    var table = drug === 'semi' ? SEMI : TIRZ;
    var prev = parseFloat(q.get('dose'));
    if (!(prev > 0)) prev = drug === 'semi' ? 0.5 : 10;

    /* 定位上一周期所在档位：精确命中取下一档；未命中取首个更高档；已封顶保持 */
    var i, at = -1;
    for (i = 0; i < table.length; i++) {
      if (Math.abs(table[i].dose - prev) < 0.001) { at = i; break; }
    }
    if (at < 0) {
      for (i = 0; i < table.length; i++) { if (table[i].dose > prev) { at = i - 1; break; } }
      if (at < -1) at = -1;
    }
    var cur = (disp === 'up')
      ? table[Math.min(at + 1, table.length - 1)]
      : table[Math.max(at, 0)];
    if (at < 0) cur = table[0];

    var drugName = drug === 'semi' ? '司美格鲁肽注射液' : '替尔泊肽注射液';
    var base = drug === 'semi' ? 'GLP-1 受体激动剂' : 'GIP / GLP-1 双受体激动剂';
    if (line) line.textContent = '药物支持：' + drugName + ' ' + cur.spec;
    if (price) price.textContent = '¥' + cur.price;
    if (desc) {
      desc.textContent = (disp === 'up' && cur.dose !== prev)
        ? base + '（上一周期 ' + prev + 'mg → 本周期 ' + cur.spec + '）'
        : base;
    }
    if (orig) orig.textContent = '¥' + (cur.price + 400);
    if (now) now.textContent = '¥' + cur.price;
    DOSE_PRICE = cur.price;
    DOSE_SPEC_TX = drugName + ' ' + cur.spec;
  }

  /* 最近一次购买 → 订单记录页读取展示（患者信息取最新问卷档案） */
  function saveLastOrder() {
    var u = {};
    try { u = (JSON.parse(localStorage.getItem('zzFollowupPayload') || '{}') || {}).user || {}; } catch (e) {}
    try {
      localStorage.setItem('zzLastOrder', JSON.stringify({
        name: u.name || '李蔓',
        title: '【体重管理】续药套餐_' + (DOSE_SPEC_TX || '替尔泊肽注射液 10mg') + '_1 次_' + (DOSE_PRICE || 580) + ' 元',
        price: DOSE_PRICE || 580,
        at: Date.now()
      }));
    } catch (e) {}
  }

  function init() {
    var isFirst = new URLSearchParams(location.search).get('entry') === 'first';
    if (isFirst) {
      var intro = document.querySelector('.renewal-intro');
      if (intro) intro.hidden = true;
      document.title = '体重管理首诊套餐 · 体重管理';
      document.getElementById('topTitle').textContent = '体重管理首诊套餐';
      var packageTitle = document.querySelector('.pkg__t');
      if (packageTitle) packageTitle.textContent = '卓正医疗-体重管理首诊套餐';
    }
    renderHero();
    initMbarReveal();
    initGenInfo();
    initDose();

    /* 模块折叠 */
    document.querySelectorAll('.mod').forEach(function (mod) {
      var h = mod.querySelector('.mod__h');
      var b = mod.querySelector('.mod__b');
      if (!h || !b) return;
      h.addEventListener('click', function () {
        var folded = mod.classList.toggle('is-fold');
        h.setAttribute('aria-expanded', folded ? 'false' : 'true');
        setFold(b, !folded);
      });
    });

    /* 顶部导航 */
    var back = document.getElementById('backBtn');
    if (back) {
      back.addEventListener('click', function () {
        if (history.length > 1) history.back();
        else location.href = BACK_URL;
      });
    }
    var more = document.getElementById('moreBtn');
    if (more) {
      more.addEventListener('click', function () {
        toast('是否用药以医生面诊与处方为准');
      });
    }

    /* 吸底：未勾选协议不放行 */
    var buy = document.getElementById('buyBtn');
    var chk = document.getElementById('agrChk');
    if (buy) {
      buy.addEventListener('click', function () {
        if (!chk || !chk.checked) { toast('请先勾选同意《体重管理服务知情同意书》'); return; }
        /* 订单在支付页提交时记录，返回套餐页不应结束续药详情状态 */
        location.href = PAY_URL + (DOSE_PRICE ? '?pkgPrice=' + DOSE_PRICE : '');
      });
    }

    var view = document.getElementById('view');
    if (view) view.classList.add('view-in');
  }

  document.addEventListener('DOMContentLoaded', init);
})();

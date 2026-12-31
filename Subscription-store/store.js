(function () {
  'use strict';
  var query = new URLSearchParams(location.search);
  var home = new URLSearchParams();
  if (query.get('state') === 'new') home.set('state', 'new');
  var stage = Number(query.get('stage'));
  if (Number.isInteger(stage) && stage >= 1 && stage <= 6) home.set('stage', String(stage));
  document.getElementById('homeLink').href = '../online-service.html' + (home.toString() ? '?' + home.toString() : '');

  // ---- 轻提示 ----
  var phone = document.querySelector('.phone');
  var toast = document.createElement('div');
  toast.className = 'cat-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  phone.appendChild(toast);
  var toastTimer = null;

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-show'); }, 1600);
  }

  // ---- 列表页 ⇄ 详情页切换 ----
  var listScreen = document.getElementById('listScreen');
  var detailScreen = document.getElementById('detailScreen');
  var detailBody = document.getElementById('detailBody');
  var backBtn = document.getElementById('detailBack');
  var openedBy = null;

  function openDetail(id, row) {
    var target = document.getElementById(id);
    if (!target) return;
    Array.prototype.forEach.call(detailBody.querySelectorAll('.package'), function (a) { a.hidden = a !== target; });
    detailBody.scrollTop = 0;
    phone.classList.add('detail-open');
    listScreen.inert = true;
    detailScreen.inert = false;
    openedBy = row || null;
    backBtn.focus({ preventScroll: true });
  }

  function closeDetail() {
    if (!phone.classList.contains('detail-open')) return;
    phone.classList.remove('detail-open');
    listScreen.inert = false;
    detailScreen.inert = true;
    if (openedBy) openedBy.focus({ preventScroll: true });
    openedBy = null;
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-target].pkg-row'), function (btn) {
    btn.addEventListener('click', function () { openDetail(btn.getAttribute('data-target'), btn); });
  });
  backBtn.addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDetail();
  });

  // ---- 查看详情：药品卡平移（正面套餐 ⇄ 背面剂量价格，从右往左滑入） ----
  Array.prototype.forEach.call(document.querySelectorAll('.drug-card__btn'), function (btn) {
    btn.addEventListener('click', function () { btn.closest('.drug-card').classList.add('is-slid'); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.drug-card__backbtn'), function (btn) {
    btn.addEventListener('click', function () { btn.closest('.drug-card').classList.remove('is-slid'); });
  });

  // ---- 通用：data-toast 提示 ----
  Array.prototype.forEach.call(document.querySelectorAll('[data-toast]'), function (btn) {
    btn.addEventListener('click', function () { showToast(btn.getAttribute('data-toast')); });
  });
  // ---- 背面剂量行：点击进入原来的套餐详情页 ----
  Array.prototype.forEach.call(document.querySelectorAll('.dose-flip li[data-target]'), function (li) {
    li.addEventListener('click', function () { openDetail(li.getAttribute('data-target'), li); });
  });


  // ---- 重点分类：药品分段（两卡并排展示，选中药品高亮对应卡） ----
  var drugTabs = document.querySelectorAll('.drug-tab');
  var drugCards = document.querySelectorAll('.drug-card');

  Array.prototype.forEach.call(drugTabs, function (tab) {
    tab.addEventListener('click', function () {
      var drug = tab.getAttribute('data-drug');
      Array.prototype.forEach.call(drugTabs, function (t) {
        var on = t === tab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(drugCards, function (card) {
        card.classList.toggle('is-focus', card.getAttribute('data-drug') === drug);
      });
    });
  });

  // ---- 查看全部：展开 / 收起全部减重方案 ----
  var allToggle = document.getElementById('allToggle');
  var allList = document.getElementById('allList');

  allToggle.addEventListener('click', function () {
    var open = allList.hidden;
    allList.hidden = !open;
    allToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    allToggle.firstChild.textContent = open ? '收起' : '查看全部';
  });

  // ---- 其他分类入口：暂未上线 ----
  Array.prototype.forEach.call(document.querySelectorAll('.cat-row'), function (row) {
    row.addEventListener('click', function () {
      showToast('「' + row.getAttribute('data-cat') + '」分类即将上线，敬请期待');
    });
  });
})();

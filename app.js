/* 그림 작가 스터디 — app.js (2026-12-30)
   벤치마킹 전용: 4분류(확인 완료·찜하기·숨기기·관심 없음) · 사유 칩 · 랜덤 1회 고정 · 기사형 단일 프로필 · 바로가기
   동기화: merge.js(필드별 병합) + dsync.js(Supabase) — 편집은 항상 ‘최신 서버 확인 → 병합 → 전송’ 순서, 실패 시 dirty 재시도 */
(function () {
  'use strict';
  var D = window.GALLERY_DATA;
  if (!D) return;
  var ARTISTS = D.artists, META = D.meta, TAGS = D.tags;
  var BY_ID = {};
  ARTISTS.forEach(function (a) { BY_ID[a.id] = a; });

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clone(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }

  /* ── 분류 4종 / 저장 ── */
  var SKEY = 'illustrators-gallery-class-v2';
  var FKEY = 'illustrators-gallery-favs-v1';   /* 기존 찜 키 — 호환 유지 */
  var TKEY = 'illustrators-gallery-theme';
  var STATES = ['done', 'want', 'hide', 'nope'];
  var STATE_LABEL = { done: '확인 완료', want: '찜하기', hide: '숨기기', nope: '관심 없음' };
  var SVG = {
    done: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    want: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
    hide: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
    nope: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg>'
  };

  /* 관심 없음 사유 칩 18개 */
  var REASONS = [
    { code: 'childish', label: '화풍이 너무 유아·아동용' },
    { code: 'caricature', label: '너무 과장·캐리커처' },
    { code: 'too_dark', label: '너무 어둡고 무거움' },
    { code: 'digital_cold', label: '너무 차갑고 디지털 느낌' },
    { code: 'color_loud', label: '색감이 과함/촌스러움' },
    { code: 'line_rough', label: '선이 거칠고 산만함' },
    { code: 'no_space', label: '여백이 부족함' },
    { code: 'bg_dense', label: '배경 밀도가 너무 빽빽함' },
    { code: 'figure_off', label: '인물 비율/표정이 취향 아님' },
    { code: 'cg_ai', label: '3D/AI 느낌 강함' },
    { code: 'too_minimal', label: '너무 미니멀/단순함' },
    { code: 'too_decor', label: '너무 장식적/고전적' },
    { code: 'comic', label: '만화·웹툰풍에 치우침' },
    { code: 'commercial', label: '상업 광고 느낌이 강함' },
    { code: 'monochrome', label: '흑백·무채색 위주' },
    { code: 'narrow_topic', label: '특정 주제에 한정됨' },
    { code: 'flat_texture', label: '질감이 밋밋함' },
    { code: 'familiar', label: '이미 많이 본 익숙한 화풍' }
  ];
  var REASON_BY = {}, CODEIDX = {};
  REASONS.forEach(function (r, i) { REASON_BY[r.code] = r; CODEIDX[r.code] = i; });
  var IGM = window.IGMerge;   /* merge.js — 두 기기의 항목을 필드별로 합친다 */
  function normItem(e) { return IGM.normItem(e, CODEIDX); }

  var items = {};
  (function loadLocal() {
    try {
      var raw = JSON.parse(localStorage.getItem(SKEY) || 'null');
      if (raw && raw.items && typeof raw.items === 'object') {
        Object.keys(raw.items).forEach(function (id) {
          if (!BY_ID[id]) return;
          var ni = normItem(raw.items[id]); if (ni) items[id] = ni;
        });
      }
    } catch (e) {}
    /* 기존 찜 목록 마이그레이션 (새 기록이 없는 작가만) */
    try {
      var favs = JSON.parse(localStorage.getItem(FKEY) || '[]');
      if (Array.isArray(favs)) favs.forEach(function (id) {
        if (BY_ID[id] && !items[id]) items[id] = { v: 'want', at: 0 };
      });
    } catch (e) {}
  })();
  function clsOf(id) { var e = items[id]; return (e && e.v) || ''; }
  function wantIds() { return Object.keys(items).filter(function (id) { return items[id] && items[id].v === 'want'; }); }
  function reasonSavedCount(id) { var e = items[id]; return (e && e.v === 'nope' && e.chips) ? e.chips.length : 0; }
  function counts() {
    var c = { unseen: 0, done: 0, want: 0, hide: 0, nope: 0, all: ARTISTS.length };
    ARTISTS.forEach(function (a) { var v = clsOf(a.id); if (v) c[v]++; else c.unseen++; });
    return c;
  }

  /* ── toast (행동 버튼 포함) ── */
  var toastTimer = 0, toastFn = null;
  function hideToast() { $('toast').hidden = true; toastFn = null; }
  function toast(msg, action) {
    var t = $('toast');
    t.innerHTML = '<span class="toast-msg">' + esc(msg) + '</span>' +
      (action && action.label ? '<button type="button" id="toastAct" class="toast-act">' + esc(action.label) + '</button>' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastFn = (action && action.fn) || null;
    toastTimer = setTimeout(hideToast, action && action.label ? 6500 : 2400);
  }
  $('toast').addEventListener('click', function (e) {
    if (!e.target.closest('#toastAct')) return;
    var fn = toastFn; hideToast(); if (fn) fn();
  });

  /* ── 테마 ── */
  function applyTheme(th) {
    if (th === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
  }
  var savedTheme = 'light';
  try { savedTheme = localStorage.getItem(TKEY) || 'light'; } catch (e) {}
  applyTheme(savedTheme);
  $('themeBtn').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next); try { localStorage.setItem(TKEY, next); } catch (e) {}
  });

  /* ── 상단 통계 ── */
  var imgTotal = ARTISTS.reduce(function (n, a) { return n + a.imgs.length; }, 0);
  $('statTotal').textContent = META.total;
  $('statImg').textContent = imgTotal;

  /* ── 취향 배너 ── */
  var tasteBody = $('tasteBody'), tasteToggle = $('tasteToggle');
  tasteToggle.addEventListener('click', function () {
    var open = tasteBody.hidden;
    tasteBody.hidden = !open;
    tasteToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    $('tasteMore').textContent = open ? '접기 ▴' : '펼치기 ▾';
  });
  (function buildAxes() {
    var box = $('tasteAxes'), axes = META.pinterest.axes;
    box.innerHTML = axes.map(function (ax) {
      var cnt = ARTISTS.filter(function (a) { return a.tags.indexOf(ax.tag) >= 0; }).length;
      return '<button type="button" class="axis" data-axis-tag="' + esc(ax.tag) + '">' + esc(ax.label) + ' <small>' + cnt + '인</small></button>';
    }).join('');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-axis-tag]'); if (!b) return;
      state.tab = 'all'; state.cat = 'all'; state.q = ''; $('q').value = '';
      state.tags = new Set([b.getAttribute('data-axis-tag')]);
      state.area = '';
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('취향 축 ‘' + b.getAttribute('data-axis-tag') + '’ 화풍만 모아 봤습니다');
    });
  })();

  /* ── 상태 ── */
  var state = { tab: 'unseen', cat: 'all', tags: new Set(), q: '', area: '' };
  var TABS = [
    { k: 'unseen', label: '미확인', short: '미확인', hint: '기본 랜덤' },
    { k: 'done', label: '확인 완료', short: '확인' },
    { k: 'want', label: '찜하기', short: '찜' },
    { k: 'hide', label: '숨기기', short: '숨김' },
    { k: 'nope', label: '관심 없음', short: '관심없음' },
    { k: 'all', label: '전체', short: '전체' }
  ];
  function tabLabel(k) { for (var i = 0; i < TABS.length; i++) if (TABS[i].k === k) return TABS[i].label; return k; }

  function buildTabs() {
    $('tabs').innerHTML = TABS.map(function (t) {
      var ttl = t.hint ? ' title="' + esc(t.label + ' (' + t.hint + ') — 랜덤으로 한 번 섞인 고정 순서') + '"' : '';
      return '<button type="button" role="tab" aria-label="' + esc(t.label) + '" class="tab ' + t.k + '" data-tab="' + t.k + '"' + ttl + '>' +
        '<span class="tfull">' + esc(t.label) + '</span><span class="tshort" aria-hidden="true">' + esc(t.short || t.label) + '</span>' +
        ' <small class="tcnt" data-cnt="' + t.k + '">0</small></button>';
    }).join('');
    $('tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]'); if (!b) return;
      state.tab = b.getAttribute('data-tab');
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  buildTabs();

  /* ── 작가 유형(기존 카테고리 필터) ── */
  var CATS = [
    { k: 'all', label: '전체' },
    { k: 'must', label: '꼭 알아야 할 작가' },
    { k: 'book', label: '동화책·그림책' },
    { k: 'sns', label: 'SNS·현대' },
    { k: 'poster', label: '포스터·에디토리얼' },
    { k: 'kr', label: '국내' },
    { k: 'jp', label: '일본' },
    { k: 'intl', label: '해외' }
  ];
  function catLabel(k) { for (var i = 0; i < CATS.length; i++) if (CATS[i].k === k) return CATS[i].label; return k; }
  function renderCats() {
    $('catChips').innerHTML = '<span class="catlbl">작가 유형</span>' + CATS.map(function (c) {
      return '<button type="button" class="cchip" data-cat="' + c.k + '">' + esc(c.label) + ' <small>' + (META.tabs[c.k] || 0) + '</small></button>';
    }).join('');
    Array.prototype.forEach.call($('catChips').children, function (b) {
      if (b.getAttribute && b.getAttribute('data-cat')) b.classList.toggle('on', state.cat === b.getAttribute('data-cat'));
    });
  }
  $('catChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.getAttribute('data-cat');
    renderAll();
  });
  renderCats();

  /* ── 화풍 태그 칩 ── */
  var tagOpen = false;
  function renderTags() {
    var narrow = window.matchMedia && window.matchMedia('(max-width:720px)').matches;
    var list = (narrow && !tagOpen) ? TAGS.slice(0, 8) : TAGS;
    var html = list.map(function (t) {
      return '<button type="button" class="tchip" data-tag="' + esc(t.name) + '">' + esc(t.name) + ' <small>' + t.count + '</small></button>';
    }).join('');
    if (narrow) {
      html += tagOpen
        ? '<button type="button" class="tchip more" data-tagmore="1">접기 ▴</button>'
        : '<button type="button" class="tchip more" data-tagmore="1">화풍 태그 더 보기 +' + (TAGS.length - list.length) + ' ▾</button>';
    }
    $('tagChips').innerHTML = html;
    Array.prototype.forEach.call($('tagChips').children, function (b) {
      if (b.getAttribute('data-tag')) b.classList.toggle('on', state.tags.has(b.getAttribute('data-tag')));
    });
  }
  $('tagChips').addEventListener('click', function (e) {
    var more = e.target.closest('[data-tagmore]');
    if (more) { tagOpen = !tagOpen; renderTags(); return; }
    var b = e.target.closest('[data-tag]'); if (!b) return;
    var tg = b.getAttribute('data-tag');
    if (state.tags.has(tg)) state.tags.delete(tg); else state.tags.add(tg);
    renderAll();
  });
  renderTags();
  window.addEventListener('resize', function () { renderTags(); });

  /* ── 지역권 칩 ── */
  var AREAS = (META.areas || []);
  function areaRegions(name) {
    for (var i = 0; i < AREAS.length; i++) if (AREAS[i].name === name) return AREAS[i].regions || [];
    return [];
  }
  function renderAreas() {
    $('areaChips').innerHTML = AREAS.map(function (ar) {
      return '<button type="button" class="tchip" data-area="' + esc(ar.name) + '">' + esc(ar.name) + ' <small>' + ar.count + '</small></button>';
    }).join('');
    Array.prototype.forEach.call($('areaChips').children, function (b) {
      b.classList.toggle('on', state.area === b.getAttribute('data-area'));
    });
  }
  $('areaChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-area]'); if (!b) return;
    var nm = b.getAttribute('data-area');
    state.area = (state.area === nm) ? '' : nm;
    renderAll();
  });
  renderAreas();

  /* ── 검색 / 초기화 ── */
  var qTimer = 0;
  $('q').addEventListener('input', function () {
    clearTimeout(qTimer);
    qTimer = setTimeout(function () { state.q = $('q').value.trim(); renderAll(); }, 120);
  });
  function resetFilters() {
    state.tab = 'unseen'; state.cat = 'all'; state.tags = new Set(); state.q = ''; state.area = '';
    $('q').value = '';
    renderAll();
  }
  $('resetBtn').addEventListener('click', resetFilters);
  $('emptyReset').addEventListener('click', resetFilters);

  /* ── 모바일 필터 접기/펼치기 (기본 접힘 — 검색창·탭·카드가 먼저 보이게) ── */
  var filtersEl = $('filters'), filterToggle = $('filterToggle');
  filterToggle.addEventListener('click', function () {
    var open = !filtersEl.classList.contains('open');
    filtersEl.classList.toggle('open', open);
    filterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    $('filterCaret').textContent = open ? '▴' : '▾';
  });
  function filterCount() {
    return (state.cat !== 'all' ? 1 : 0) + (state.area ? 1 : 0) + state.tags.size + (state.q ? 1 : 0);
  }

  /* ── 랜덤 셔플: 페이지 진입/새로고침 시 1회 고정, ‘다시 섞기’로만 변경 ── */
  var shuffleIndex = {};
  function shuffleAll() {
    var ids = ARTISTS.map(function (a) { return a.id; });
    for (var i = ids.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
    }
    shuffleIndex = {};
    ids.forEach(function (id, i) { shuffleIndex[id] = i; });
  }
  shuffleAll();
  function reshuffle() {
    shuffleAll();
    renderAll();
    toast('목록 순서를 다시 섞었습니다');
  }
  $('shuffleBtn').addEventListener('click', reshuffle);

  /* ── 필터 / 정렬 ── */
  function passClass(a) {
    var v = clsOf(a.id);
    if (state.tab === 'all') return true;
    if (state.tab === 'unseen') return !v;
    return v === state.tab;
  }
  function pass(a) {
    if (!passClass(a)) return false;
    if (state.cat === 'must' && !a.must) return false;
    if ((state.cat === 'book' || state.cat === 'sns' || state.cat === 'poster') && a.cats.indexOf(state.cat) < 0) return false;
    if ((state.cat === 'kr' || state.cat === 'jp' || state.cat === 'intl') && a.group !== state.cat) return false;
    if (state.area && areaRegions(state.area).indexOf(a.region) < 0) return false;
    if (state.tags.size) {
      var ok = true; state.tags.forEach(function (t) { if (a.tags.indexOf(t) < 0) ok = false; }); if (!ok) return false;
    }
    if (state.q) {
      var q = state.q.toLowerCase();
      var hay = [a.name, a.en, a.region, a.field, a.era, a.tags.join(' '), a.trait || '', a.intro || '', a.profile || ''].join(' ').toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }
  function sortList(list) {
    return list.slice().sort(function (a, b) {
      var ia = shuffleIndex[a.id], ib = shuffleIndex[b.id];
      if (ia == null) ia = 99999; if (ib == null) ib = 99999;
      return ia - ib;
    });
  }

  /* ── 카드 (핀터레스트형: 이미지 + 한글 작가명) ── */
  function paletteBars(hexes) {
    return '<div class="pc-bars">' + hexes.map(function (h) { return '<i style="background:' + esc(h) + '"></i>'; }).join('') + '</div>';
  }
  function actButtonsHTML(a, v) {
    return '<div class="card-acts">' + STATES.map(function (k) {
      var on = v === k;
      return '<button type="button" class="act ' + k + (on ? ' on' : '') + '" data-act="' + k + '" data-id="' + esc(a.id) + '" aria-label="' + STATE_LABEL[k] + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + STATE_LABEL[k] + '">' + SVG[k] + '</button>';
    }).join('') + '</div>';
  }
  function cardHTML(a) {
    var v = clsOf(a.id);
    var badge = v ? '<span class="card-state ' + v + '">' + STATE_LABEL[v] + '</span>' : '';
    var media;
    if (a.imgs.length) {
      var im = a.imgs[0];
      media = '<div class="card-img">' +
        '<img src="' + esc(im.src) + '" width="' + im.w + '" height="' + im.h + '" alt="' + esc(a.name) + ' 대표작" loading="lazy" decoding="async">' +
        badge + actButtonsHTML(a, v) +
        '</div>';
    } else {
      media = '<div class="card-img palette-card">' + badge + paletteBars(a.palette) +
        '<div class="pc-note">이미지 미확보 — 화풍 키워드와 팔레트로 정리했습니다.</div>' +
        actButtonsHTML(a, v) + '</div>';
    }
    return '<article class="card" tabindex="0" role="button" aria-label="' + esc(a.name) + ' 상세 보기" data-card="' + esc(a.id) + '">' +
      media + '<div class="card-body"><div class="card-name">' + esc(a.name) + '</div>' + whyHTML(a.id, v) + '</div></article>';
  }
  /* 관심 없음 카드에 저장된 사유 칩·메모를 바로 보여 준다 (모달 안에만 숨기지 않음) */
  function whyHTML(id, v) {
    if (v !== 'nope') return '';
    var e = items[id]; if (!e) return '';
    var out = '';
    if (e.chips && e.chips.length) {
      out += '<div class="why-chips" aria-label="관심 없음 사유">' + e.chips.map(function (c) {
        return '<span class="why-chip">' + esc(REASON_BY[c] ? REASON_BY[c].label : c) + '</span>';
      }).join('') + '</div>';
    }
    if (e.memo) out += '<div class="why-memo">' + esc(e.memo) + '</div>';
    return out ? '<div class="card-why">' + out + '</div>' : '';
  }

  /* ── 렌더 ── */
  function renderAll() {
    var c = counts();
    Array.prototype.forEach.call($('tabs').querySelectorAll('[data-tab]'), function (b) {
      var k = b.getAttribute('data-tab');
      var on = k === state.tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
      var s = b.querySelector('.tcnt'); if (s) s.textContent = c[k];
    });
    Array.prototype.forEach.call($('catChips').querySelectorAll('[data-cat]'), function (b) {
      b.classList.toggle('on', state.cat === b.getAttribute('data-cat'));
    });
    Array.prototype.forEach.call($('tagChips').children, function (b) {
      if (b.getAttribute('data-tag')) b.classList.toggle('on', state.tags.has(b.getAttribute('data-tag')));
    });
    Array.prototype.forEach.call($('areaChips').children, function (b) {
      b.classList.toggle('on', state.area === b.getAttribute('data-area'));
    });
    var fc = filterCount();
    $('filterCount').textContent = fc; $('filterCount').hidden = !fc;
    var hasFilter = fc > 0 || state.tab !== 'unseen';
    $('resetBtn').hidden = !hasFilter;

    var list = sortList(ARTISTS.filter(pass));
    $('grid').innerHTML = list.map(cardHTML).join('');
    $('empty').hidden = list.length > 0;
    $('resultCount').textContent = list.length + '명 표시 / 전체 ' + ARTISTS.length + '명';
    var info = [];
    if (state.tab !== 'all') info.push('분류: ' + tabLabel(state.tab));
    if (state.cat !== 'all') info.push('유형: ' + catLabel(state.cat));
    if (state.area) info.push('지역권: ' + state.area);
    if (state.tags.size) info.push('화풍: ' + Array.from(state.tags).join(' + '));
    if (state.q) info.push('검색: “' + state.q + '”');
    $('activeInfo').textContent = info.join(' · ');
  }

  /* ── 저장/동기화 ── */
  var DS = null;
  try { if (window.DSync) DS = window.DSync.open('illustratorsGallery'); } catch (e) { DS = null; }
  var dirty = false, pushing = false, editSeq = 0, lastOkAt = 0, lastError = false;
  var unknownRemote = {};   /* 이 화면에 없는(데이터에서 빠진) 작가의 서버 기록 — 보낼 때 그대로 같이 보존 */
  function saveLocal() {
    try { localStorage.setItem(SKEY, JSON.stringify({ v: 2, items: items })); } catch (e) {}
    try { localStorage.setItem(FKEY, JSON.stringify(wantIds())); } catch (e) {}
  }
  function markDirty() { dirty = true; editSeq++; updateSync(); }
  function buildPayload() {
    var all = {}, out = {};
    Object.keys(unknownRemote).forEach(function (id) { all[id] = unknownRemote[id]; });
    Object.keys(items).forEach(function (id) { all[id] = items[id]; });
    Object.keys(all).sort().forEach(function (id) { out[id] = all[id]; });
    return { items: out };
  }
  function commit() {
    saveLocal(); markDirty(); renderAll(); refreshOpenDetail(); schedulePush();
  }
  function restoreSnapshot(id, snap, msg) {
    if (snap) {
      var s = normItem(clone(snap)) || { v: '', at: 0 };
      var now = Date.now();
      s.at = now;
      if (s.v === 'nope') { if (s.mat) s.mat = now; if (s.mt) s.mt = now; }
      items[id] = s;
    }
    else items[id] = { v: '', at: Date.now() };
    commit();
    if (msg) toast(msg);
  }
  function undoToast(msg, id, prev) {
    toast(msg, { label: '실행 취소', fn: function () { restoreSnapshot(id, prev, '되돌렸습니다'); } });
  }

  /* ── 카드 클릭 위임 ── */
  $('grid').addEventListener('click', function (e) {
    var act = e.target.closest('.act');
    if (act) {
      e.stopPropagation();
      handleClass(act.getAttribute('data-act'), act.getAttribute('data-id'));
      return;
    }
    var card = e.target.closest('.card');
    if (card) openDetail(card.getAttribute('data-card'));
  });
  $('grid').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest('.card');
    if (card && e.target === card) { e.preventDefault(); openDetail(card.getAttribute('data-card')); }
  });
  $('grid').addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    var wrap = img.closest('.card-img');
    if (wrap) { wrap.classList.add('imgfail'); img.remove(); }
  }, true);

  /* ── 분류 동작 ── */
  function handleClass(k, id) {
    var a = BY_ID[id]; if (!a) return;
    if (k === 'nope') { openReason(id); return; }
    var cur = clsOf(id);
    var prev = clone(items[id]);
    if (cur === k) {
      items[id] = { v: '', at: Date.now() };
      commit();
      undoToast('‘' + STATE_LABEL[k] + '’ 분류를 해제했습니다 — 미확인으로 되돌림', id, prev);
      return;
    }
    items[id] = { v: k, at: Date.now() };
    commit();
    var msg = k === 'done' ? '확인 완료 — 확인한 작가로 정리했습니다'
      : k === 'want' ? '♥ 찜하기 — 더 알고 싶은 작가·스타일로 담았습니다'
        : '숨기기 — 잠시 보관했습니다 (숨기기 탭에서 복구)';
    undoToast(msg, id, prev);
  }

  /* ── 관심 없음 사유 모달 ── */
  var reasonId = null, reasonSel = {};
  function reasonCounts() {
    var rc = {};
    Object.keys(items).forEach(function (id) {
      var e = items[id]; if (!e || e.v !== 'nope' || !Array.isArray(e.chips)) return;
      e.chips.forEach(function (c) { if (REASON_BY[c]) rc[c] = (rc[c] || 0) + 1; });
    });
    return rc;
  }
  function sortedReasons() {
    var rc = reasonCounts();
    return REASONS.map(function (c, i) { return { c: c, i: i, n: rc[c.code] || 0 }; })
      .sort(function (a, b) { return (b.n - a.n) || (a.i - b.i); })
      .map(function (x) { return x.c; });
  }
  function renderReasonChips() {
    var rc = reasonCounts();
    $('reasonChips').innerHTML = sortedReasons().map(function (c) {
      var on = !!reasonSel[c.code], n = rc[c.code] || 0;
      return '<button type="button" class="rchip' + (on ? ' on' : '') + '" data-rchip="' + c.code + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(c.label) + (n ? ' · 누적 ' + n + '회 선택' : '') + '">' +
        esc(c.label) + (n ? '<span class="rcnt">' + n + '</span>' : '') + '</button>';
    }).join('');
  }
  function openReason(id) {
    var a = BY_ID[id]; if (!a) return;
    reasonId = id; reasonSel = {};
    var cur = items[id] || {};
    if (cur.v === 'nope' && Array.isArray(cur.chips)) cur.chips.forEach(function (c) { if (REASON_BY[c]) reasonSel[c] = 1; });
    $('reasonArtist').textContent = a.name;
    $('reasonMemo').value = cur.v === 'nope' ? (cur.memo || '') : '';
    $('reasonClear').hidden = !clsOf(id);
    renderReasonChips();
    openModal($('reasonModal'));
  }
  $('reasonChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-rchip]'); if (!b) return;
    var c = b.getAttribute('data-rchip');
    if (reasonSel[c]) delete reasonSel[c]; else reasonSel[c] = 1;
    renderReasonChips();
  });
  $('reasonCancel').addEventListener('click', function () { closeModal($('reasonModal')); });
  $('reasonSave').addEventListener('click', function () {
    var id = reasonId; if (!id) return;
    var prev = clone(items[id]);
    var chips = sortedReasons().filter(function (c) { return reasonSel[c.code]; }).map(function (c) { return c.code; });
    var memo = ($('reasonMemo').value || '').trim().slice(0, 300);
    items[id] = IGM.saveNope(items[id], chips, memo, Date.now(), CODEIDX);
    commit();
    closeModal($('reasonModal'));
    undoToast('관심 없음 — 저장하고 목록에서 숨겼습니다' + (chips.length ? ' · 사유 ' + chips.length + '개' : '') + (memo ? ' · 메모' : ''), id, prev);
  });
  $('reasonClear').addEventListener('click', function () {
    var id = reasonId; if (!id) return;
    var prev = clone(items[id]);
    closeModal($('reasonModal'));
    items[id] = { v: '', at: Date.now() };
    commit();
    undoToast('관심 없음 분류를 해제했습니다 — 미확인으로 되돌림', id, prev);
  });

  /* ── 상세 모달: 바로가기 ── */
  function isOfficial(l) {
    var lb = l.label || '';
    if (/^공식 사이트$|^공식 스튜디오$|^작가 홈페이지$|^공식 스튜디오$/.test(lb)) return true;
    if (/^(Moomin|Miffy) 공식 사이트/.test(lb)) return true;
    return false;
  }
  function linkA(url, label, cls, title) {
    return '<a class="lk' + (cls ? ' ' + cls : '') + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + ' ↗</a>';
  }
  function detailLinksHTML(a) {
    var official = [], insta = [], others = [], wikiKo = null, wikiEn = null;
    (a.links || []).forEach(function (l) {
      if (isOfficial(l)) { official.push(l); return; }
      if (l.label === '인스타그램') { insta.push(l); return; }
      if (/알라딘 작가/.test(l.label)) return;
      if (/Wikipedia|위키백과/i.test(l.label)) {
        if (/ko\.wikipedia\.org/.test(l.url)) { if (!wikiKo) wikiKo = l; }
        else if (/en\.wikipedia\.org/.test(l.url)) { if (!wikiEn) wikiEn = l; }
        else if (/위키백과/.test(l.label)) { if (!wikiKo) wikiKo = l; } else { if (!wikiEn) wikiEn = l; }
        return;
      }
      if (l.label === '공식 온라인숍') return; /* 쇼핑몰 버튼으로 표시 */
      others.push(l);
    });
    var out = [], light = [];
    official.slice(0, 2).forEach(function (l, i) {
      out.push(linkA(l.url, i === 0 ? '공식 사이트' : '공식 사이트 ' + (i + 1), 'main', l.label + ' — ' + l.url));
    });
    insta.slice(0, 1).forEach(function (l) { out.push(linkA(l.url, '인스타그램', 'main', '작가 인스타그램 프로필 — ' + l.url)); });
    (a.shops || []).forEach(function (s, i) { out.push(linkA(s.url, i === 0 ? '쇼핑몰' : '쇼핑몰 ' + (i + 1), 'main shop', s.label + ' — ' + s.url)); });
    if (a.namuwiki) out.push(linkA(a.namuwiki, '나무위키', 'main wiki', '나무위키 문서 — ' + a.namuwiki));
    else if (wikiKo) out.push(linkA(wikiKo.url, '한국어 위키피디아', 'main wiki', '한국어 위키백과 — ' + wikiKo.url));
    else if (wikiEn) out.push(linkA(wikiEn.url, '영어 위키피디아', 'main wiki', '영어 위키백과 — ' + wikiEn.url));
    if (a.aladin) light.push(linkA(a.aladin.url, a.aladin.label, 'light' + (a.aladin.search ? ' search' : ''), a.aladin.search ? '알라딘 공식 도서 검색 (보조)' : '알라딘 작가 페이지 — ' + a.aladin.url));
    if (!a.namuwiki) light.push(linkA('https://namu.wiki/Search?q=' + encodeURIComponent(a.name), '나무위키 검색', 'light search', '나무위키에서 ‘' + a.name + '’ 검색 (공식 검색 URL)'));
    others.forEach(function (l) { light.push(linkA(l.url, l.label, 'light other', l.label + ' — ' + l.url)); });
    return out.join('') + light.join('');
  }

  /* ── 상세 모달 ── */
  function detailHTML(a) {
    var v = clsOf(a.id);
    var gal;
    if (a.imgs.length) {
      var n = Math.min(a.imgs.length, 4);
      gal = '<div class="gal g' + n + '">' + a.imgs.slice(0, 4).map(function (im, i) {
        var inner = '<img src="' + esc(im.src) + '" width="' + im.w + '" height="' + im.h + '" alt="' + esc(a.name) + ' 대표작 ' + (i + 1) + '" decoding="async">' +
          (im.cap ? '<figcaption>' + esc(im.cap) + '</figcaption>' : '');
        if (a.sourceUrl) {
          return '<figure><a class="gal-a" href="' + esc(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer" title="작품 출처 페이지 열기 — ' + esc(a.sourceUrl) + '">' + inner + '<span class="gal-out">원본 페이지 ↗</span></a></figure>';
        }
        return '<figure>' + inner + '</figure>';
      }).join('') + '</div>' +
        (a.sourceUrl ? '' : '<div class="gal-note">원본 링크 미확인 — 작품 출처는 아래 이미지 출처 표기를 참고하세요.</div>');
    } else {
      gal = '<div class="palette-card" style="margin:6px;border-radius:12px">' + paletteBars(a.palette) +
        '<div class="pc-note">대표작 이미지 미확보 — 공식 페이지에서 작품을 확인하고, 화풍은 키워드·팔레트로 참고하세요.</div></div>';
    }
    var tags = a.tags.map(function (t) { return '<button type="button" data-tag="' + esc(t) + '">#' + esc(t) + '</button>'; }).join('');
    var credits = a.imgs.map(function (im) { return im.credit; }).filter(Boolean);
    var uniq = []; credits.forEach(function (c) { if (uniq.indexOf(c) < 0) uniq.push(c); });
    var creditLine = [];
    if (uniq.length) creditLine.push('이미지 출처: ' + uniq.join(' / '));
    if (a.creditNote) creditLine.push(a.creditNote);
    if (!a.sourceUrl) creditLine.push('원본 링크 미확인');
    var actions = '<div class="d-actions" role="group" aria-label="분류">' + STATES.map(function (k) {
      var on = v === k;
      var extra = (k === 'nope' && on && reasonSavedCount(a.id)) ? ' <span class="d-cnt">사유 ' + reasonSavedCount(a.id) + '</span>' : '';
      return '<button type="button" class="d-btn ' + k + (on ? ' on' : '') + '" data-dact="' + k + '" data-id="' + esc(a.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + SVG[k] + '<span>' + STATE_LABEL[k] + (on ? ' ✓' : '') + '</span>' + extra + '</button>';
    }).join('') + '</div>';

    var whyDetail = (v === 'nope') ? whyHTML(a.id, v).replace('class="card-why"', 'class="d-why"') : '';
    return gal +
      '<div class="d-head">' +
      '<h2 class="d-title" id="detailTitle">' + esc(a.name) + '<span class="en">' + esc(a.en) + '</span></h2>' +
      '<div class="d-meta">' +
      (a.must ? '<span class="must-badge">꼭 알아야 할 작가</span>' : '') +
      '<span>' + esc(a.region) + '</span><span class="dot">·</span><span>' + esc(a.era) + '</span><span class="dot">·</span><span>' + esc(a.field) + '</span>' +
      '</div>' +
      '<div class="d-tags">' + tags + '</div>' +
      '</div>' +
      actions +
      whyDetail +
      '<div class="d-links">' + detailLinksHTML(a) + '</div>' +
      '<div class="d-article">' +
      '<p class="d-profile">' + esc(a.profile || ((a.intro || '') + ' ' + (a.trait || '')).trim()) + '</p>' +
      (creditLine.length ? '<div class="d-credit">' + esc(creditLine.join(' · ')) + '</div>' : '') +
      '</div>';
  }

  var detailId = null;
  function openDetail(id) {
    var a = BY_ID[id]; if (!a) return;
    detailId = id;
    $('detailBody').innerHTML = detailHTML(a);
    openModal($('detailModal'));
    $('detailModal').querySelector('.modal-card').scrollTop = 0;
    bindDetail();
  }
  function refreshOpenDetail() {
    if (detailId && !$('detailModal').hidden && BY_ID[detailId]) {
      var sc = $('detailModal').querySelector('.modal-card').scrollTop;
      $('detailBody').innerHTML = detailHTML(BY_ID[detailId]);
      $('detailModal').querySelector('.modal-card').scrollTop = sc;
      bindDetail();
    }
  }
  function bindDetail() {
    var box = $('detailBody');
    box.onclick = function (e) {
      var act = e.target.closest('[data-dact]');
      if (act) {
        var id = act.getAttribute('data-id'), k = act.getAttribute('data-dact');
        handleClass(k, id);
        return;
      }
      var tg = e.target.closest('[data-tag]');
      if (tg) {
        var t = tg.getAttribute('data-tag');
        closeModal($('detailModal'));
        state.tab = 'all'; state.cat = 'all'; state.q = ''; $('q').value = ''; state.area = '';
        state.tags = new Set([t]);
        renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' });
        toast('‘' + t + '’ 화풍만 모아 봤습니다');
      }
    };
  }
  $('detailBody').addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    var fig = img.closest('figure'); if (fig) { fig.classList.add('imgfail'); img.remove(); }
  }, true);

  /* ── 모달 공통 (ESC + 바깥 클릭) ── */
  var stack = [];
  function openModal(el) {
    if (stack.indexOf(el) < 0) stack.push(el);
    el.hidden = false;
    document.body.classList.add('locked');
    var x = el.querySelector('.x'); if (x) x.focus();
  }
  function closeModal(el) {
    if (!el) return;
    el.hidden = true;
    stack = stack.filter(function (m) { return m !== el; });
    if (!stack.length) document.body.classList.remove('locked');
    if (el === $('detailModal')) detailId = null;
    if (el === $('reasonModal')) reasonId = null;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); closeModal(stack[stack.length - 1]); }
  });
  Array.prototype.forEach.call(document.querySelectorAll('.modal'), function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.hasAttribute('data-close')) closeModal(m);
    });
  });

  /* ── DSync (폰·PC 분류 동기화) ──
     저장할 때마다: 최신 서버를 먼저 확인(refresh) → 서버값 수신·병합(merge.js) → 합쳐진 전체를 전송.
     전송 실패·오프라인이면 dirty를 유지하고 주기적으로 다시 보낸다(값을 버리지 않음). */
  function mergeRemoteMap(remoteItems) {
    var changed = false, needPush = false;
    Object.keys(remoteItems).forEach(function (id) {
      var b = normItem(remoteItems[id]); if (!b) return;
      if (!BY_ID[id]) {
        unknownRemote[id] = unknownRemote[id] ? IGM.mergeItem(unknownRemote[id], b, CODEIDX) : b;
        return;
      }
      var a = items[id];
      if (!a) { items[id] = b; changed = true; return; }
      var m = IGM.mergeItem(a, b, CODEIDX);
      if (!IGM.same(m, a)) { items[id] = m; changed = true; }
      if (!IGM.same(m, b)) needPush = true;   /* 이 기기에만 있는 값이 있다 → 다시 올려야 함 */
    });
    if (changed) { saveLocal(); renderAll(); refreshOpenDetail(); }
    return needPush;
  }
  function mergeLegacyFavs(ids) {
    var changed = false;
    (ids || []).forEach(function (id) {
      if (!BY_ID[id]) return;
      var cur = items[id];
      if (!cur) { items[id] = { v: 'want', at: 0 }; changed = true; }
    });
    if (changed) { saveLocal(); renderAll(); refreshOpenDetail(); }
    return changed;
  }
  function sameAsRemote() {
    var remote = DS && DS.value('class_v2');
    var rItems = (remote && remote.items && typeof remote.items === 'object') ? remote.items : {};
    var remoteKnown = {};
    Object.keys(rItems).forEach(function (id) { if (BY_ID[id]) remoteKnown[id] = rItems[id]; });
    var localCanon = IGM.canon(items, CODEIDX);
    var remoteCanon = IGM.canon(remoteKnown, CODEIDX);
    if (!Object.keys(localCanon).length && !Object.keys(remoteCanon).length) return true;
    return IGM.same(localCanon, remoteCanon);
  }
  function fmtClock(t) {
    if (!t) return '';
    var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function updateSync() {
    var pill = $('syncPill'), txt = $('syncText');
    if (!pill) return;
    pill.classList.remove('on', 'off', 'wait', 'err');
    var st = DS ? DS.status() : 'off';
    var cls, label, tip;
    if (!DS) { cls = 'off'; label = '로컬 저장'; tip = '이 브라우저에만 저장됩니다'; }
    else if (pushing || st === 'wait' || (st === 'on' && dirty)) { cls = 'wait'; label = '동기화 중'; tip = '폰·PC 동기화 진행 중'; }
    else if (st === 'on' && !dirty) { cls = 'on'; label = '동기화됨'; tip = '폰·PC 동기화됨' + (lastOkAt ? ' · 마지막 ' + fmtClock(lastOkAt) : ''); }
    else if (lastError) { cls = 'err'; label = '오류'; tip = '동기화 오류 — 자동으로 다시 시도합니다 (이 기기에는 저장됨)'; }
    else { cls = 'off'; label = '로컬 저장'; tip = '서버 연결 대기 중 — 이 기기에 저장 중'; }
    pill.classList.add(cls);
    txt.textContent = label;
    pill.title = tip;
    pill.setAttribute('aria-label', '동기화 상태: ' + label);
  }
  function schedulePush() {
    if (!DS) { updateSync(); return; }
    if (!pushing && DS.status() === 'on') pushState();
    else updateSync();
  }
  function pushState() {
    if (!DS || pushing) return;
    if (DS.status() !== 'on') { updateSync(); return; }
    pushing = true; updateSync();
    DS.refresh().then(function (ok) {
      if (!ok) { pushing = false; lastError = true; updateSync(); return null; }
      var seq = editSeq;   /* 새로 확인한 서버값까지 합친 뒤의 편집 번호 */
      var p1 = DS.put('class_v2', buildPayload());
      var p2 = DS.put('favs', wantIds().slice().sort());
      return Promise.all([p1, p2]).then(function (res) {
        pushing = false;
        if (res[0]) {
          lastOkAt = Date.now(); lastError = false;
          if (editSeq === seq) dirty = false;
          updateSync();
          if (dirty) setTimeout(pushState, 250);   /* 전송 중 새 편집이 있었으면 한 번 더 */
        } else {
          lastError = true; updateSync();           /* dirty 유지 → 다음 주기에 재시도 */
        }
      });
    }).catch(function () { pushing = false; lastError = true; updateSync(); });
  }
  if (DS) {
    DS.on(function (key, val) {
      if (key === 'class_v2' && val && val.items && typeof val.items === 'object') {
        if (mergeRemoteMap(val.items)) markDirty();
        updateSync();
        if (dirty && !pushing) schedulePush();
      } else if (key === 'favs' && Array.isArray(val)) {
        mergeLegacyFavs(val);   /* 옛 찜 목록은 class_v2에 없는 작가만 at:0으로 보태 둔다 — 전송은 class_v2 비교(sameAsRemote)가 판단 */
      }
    });
    DS.start().then(function (ok) {
      if (!ok) { lastError = (typeof navigator === 'undefined' || navigator.onLine !== false); updateSync(); return; }
      lastError = false;
      if (!sameAsRemote()) markDirty();
      updateSync();
      if (dirty) pushState();
    }).catch(function () { lastError = true; updateSync(); });
    /* 오프라인·연결 실패 뒤 주기적으로 다시 확인하고, 밀린 편집을 올린다 */
    setInterval(function () {
      if (!DS || pushing) return;
      if (DS.status() === 'on') {
        if (dirty) pushState(); else updateSync();
      } else if (dirty) {
        DS.refresh().then(function (ok) {
          if (ok) { lastError = false; updateSync(); pushState(); }
          else updateSync();
        });
      } else updateSync();
    }, 6000);
    window.addEventListener('online', function () { if (DS.status() !== 'on') DS.refresh().then(function () { updateSync(); if (dirty) pushState(); }); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && dirty && !pushing && DS.status() === 'on') pushState(); });
  } else updateSync();

  /* ── 초기 렌더 ── */
  saveLocal();
  renderAll();

  window.__galleryAPI = {
    openDetail: openDetail, openReason: openReason, closeOpen: function () { if (stack.length) closeModal(stack[stack.length - 1]); },
    state: state, counts: counts, clsOf: clsOf, items: items, sortedReasons: sortedReasons, reshuffle: reshuffle,
    currentIds: function () { return sortList(ARTISTS.filter(pass)).map(function (a) { return a.id; }); },
    sync: { push: pushState, isDirty: function () { return dirty; }, status: function () { return DS ? DS.status() : 'none'; } }
  };
})();

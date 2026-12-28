/* 일러스트레이터 스터디 — app.js (2026-12-29) */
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

  /* ── 상태 ── */
  var state = { tab: 'all', tags: new Set(), q: '', favOnly: false, area: '' };
  var FKEY = 'illustrators-gallery-favs-v1';
  var CKEY = 'illustrators-gallery-cmp-v1';
  var TKEY = 'illustrators-gallery-theme';
  var favs = [];
  var cmp = [];
  try { favs = JSON.parse(localStorage.getItem(FKEY) || '[]'); if (!Array.isArray(favs)) favs = []; } catch (e) { favs = []; }
  try { cmp = JSON.parse(localStorage.getItem(CKEY) || '[]'); if (!Array.isArray(cmp)) cmp = []; } catch (e) { cmp = []; }
  cmp = cmp.filter(function (id) { return BY_ID[id]; }).slice(0, 2);
  favs = favs.filter(function (id) { return BY_ID[id]; });
  function saveFavs() { try { localStorage.setItem(FKEY, JSON.stringify(favs)); } catch (e) {} }
  function saveCmp() { try { localStorage.setItem(CKEY, JSON.stringify(cmp)); } catch (e) {} }
  function isFav(id) { return favs.indexOf(id) >= 0; }
  function isCmp(id) { return cmp.indexOf(id) >= 0; }

  /* ── toast ── */
  var toastTimer = 0;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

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
  $('statTotal').textContent = META.total;
  $('statImg').textContent = META.withImg;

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
      state.tab = 'all'; state.q = ''; $('q').value = '';
      state.tags = new Set([b.getAttribute('data-axis-tag')]);
      state.favOnly = false; state.area = '';
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('취향 축 ‘' + b.getAttribute('data-axis-tag') + '’ 화풍만 모아 봤습니다');
    });
  })();

  /* ── 탭 ── */
  var TABS = [
    { k: 'all', label: '전체' },
    { k: 'must', label: '꼭 알아야 할 작가', cls: 'must' },
    { k: 'book', label: '동화책·그림책' },
    { k: 'sns', label: 'SNS·현대' },
    { k: 'poster', label: '포스터·에디토리얼' },
    { k: 'kr', label: '국내' },
    { k: 'jp', label: '일본' },
    { k: 'intl', label: '해외' }
  ];
  function tabLabel(k) { for (var i = 0; i < TABS.length; i++) if (TABS[i].k === k) return TABS[i].label; return k; }
  function buildTabs() {
    $('tabs').innerHTML = TABS.map(function (t) {
      return '<button type="button" role="tab" class="tab ' + (t.cls || '') + '" data-tab="' + t.k + '">' + esc(t.label) + ' <small>' + META.tabs[t.k] + '</small></button>';
    }).join('');
    $('tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]'); if (!b) return;
      state.tab = b.getAttribute('data-tab');
      renderAll();
    });
  }
  buildTabs();

  /* ── 태그 칩 ── */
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
    state.tab = 'all'; state.tags = new Set(); state.q = ''; state.favOnly = false; state.area = ''; $('q').value = '';
    renderAll();
  }
  $('resetBtn').addEventListener('click', resetFilters);
  $('emptyReset').addEventListener('click', resetFilters);

  /* ── 좋아요 / 비교 헤더 버튼 ── */
  $('favBtn').addEventListener('click', function () {
    state.favOnly = !state.favOnly; renderAll();
    if (state.favOnly) toast('찜한 작가 ' + favs.length + '명만 보고 있습니다');
  });
  $('cmpBtn').addEventListener('click', function () {
    if (!cmp.length) { toast('비교할 작가를 카드의 ⇄ 버튼으로 담아 주세요'); return; }
    openCompare();
  });

  /* ── 정렬 / 필터 ── */
  function sortArtists(list) {
    return list.slice().sort(function (a, b) {
      if (a.must !== b.must) return a.must ? -1 : 1;
      return a.order - b.order;
    });
  }
  function pass(a) {
    if (state.tab === 'must' && !a.must) return false;
    if ((state.tab === 'book' || state.tab === 'sns' || state.tab === 'poster') && a.cats.indexOf(state.tab) < 0) return false;
    if ((state.tab === 'kr' || state.tab === 'jp' || state.tab === 'intl') && a.group !== state.tab) return false;
    if (state.area && areaRegions(state.area).indexOf(a.region) < 0) return false;
    if (state.favOnly && !isFav(a.id)) return false;
    if (state.tags.size) {
      var ok = true; state.tags.forEach(function (t) { if (a.tags.indexOf(t) < 0) ok = false; }); if (!ok) return false;
    }
    if (state.q) {
      var q = state.q.toLowerCase();
      var hay = [a.name, a.en, a.region, a.field, a.era, a.tags.join(' '), a.trait, a.intro].join(' ').toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }

  /* ── 카드 HTML ── */
  function paletteBars(hexes) {
    return '<div class="pc-bars">' + hexes.map(function (h) { return '<i style="background:' + esc(h) + '"></i>'; }).join('') + '</div>';
  }
  function cardHTML(a) {
    var tags = a.tags.slice(0, 3).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    var acts = '<div class="card-acts">' +
      '<button type="button" class="act fav' + (isFav(a.id) ? ' on' : '') + '" data-act="fav" data-id="' + esc(a.id) + '" aria-label="찜" title="찜">' + (isFav(a.id) ? '♥' : '♡') + '</button>' +
      '<button type="button" class="act cmp' + (isCmp(a.id) ? ' on' : '') + '" data-act="cmp" data-id="' + esc(a.id) + '" aria-label="비교 담기" title="비교 담기">' + (isCmp(a.id) ? '✓' : '⇄') + '</button>' +
      '</div>';
    var media;
    if (a.imgs.length) {
      var im = a.imgs[0];
      media = '<div class="card-img">' +
        (a.must ? '<span class="card-badge">꼭 알아야 할</span>' : '') + acts +
        '<img src="' + esc(im.src) + '" width="' + im.w + '" height="' + im.h + '" alt="' + esc(a.name) + ' 대표작" loading="lazy" decoding="async">' +
        '</div>';
    } else {
      media = '<div class="card-img palette-card">' +
        (a.must ? '<span class="card-badge" style="position:static;display:inline-block;margin-bottom:10px">꼭 알아야 할</span>' : '') + acts.replace('class="card-acts"', 'class="card-acts" style="position:absolute"') +
        paletteBars(a.palette) +
        '<div class="pc-note">이미지 미확보 — 화풍 키워드와 팔레트로 정리했습니다.</div>' +
        '</div>';
    }
    return '<article class="card" tabindex="0" role="button" aria-label="' + esc(a.name) + ' 상세 보기" data-card="' + esc(a.id) + '">' +
      media +
      '<div class="card-body">' +
      '<div class="card-name">' + esc(a.name) + '<span class="en">' + esc(a.en) + '</span></div>' +
      '<div class="card-meta">' + esc(a.region) + ' · ' + esc(a.field) + '</div>' +
      '<div class="card-tags">' + tags + '</div>' +
      '</div></article>';
  }

  /* ── 렌더 ── */
  function renderAll() {
    // 탭 상태
    Array.prototype.forEach.call($('tabs').children, function (b) {
      var on = b.getAttribute('data-tab') === state.tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    // 태그 상태
    Array.prototype.forEach.call($('tagChips').children, function (b) {
      b.classList.toggle('on', state.tags.has(b.getAttribute('data-tag')));
    });
    Array.prototype.forEach.call($('areaChips').children, function (b) {
      b.classList.toggle('on', state.area === b.getAttribute('data-area'));
    });
    // 헤더 버튼
    $('favCount').textContent = favs.length;
    $('cmpCount').textContent = cmp.length;
    $('favBtn').classList.toggle('on', state.favOnly);
    $('cmpBtn').classList.toggle('on', cmp.length > 0);
    var hasFilter = state.tab !== 'all' || state.tags.size > 0 || state.q !== '' || state.favOnly || state.area !== '';
    $('resetBtn').hidden = !hasFilter;

    var list = sortArtists(ARTISTS.filter(pass));
    $('grid').innerHTML = list.map(cardHTML).join('');
    $('empty').hidden = list.length > 0;
    $('resultCount').textContent = list.length + '명 표시 / 전체 ' + ARTISTS.length + '명';
    var info = [];
    if (state.tab !== 'all') info.push('탭: ' + tabLabel(state.tab));
    if (state.area) info.push('지역권: ' + state.area);
    if (state.tags.size) info.push('화풍: ' + Array.from(state.tags).join(' + '));
    if (state.q) info.push('검색: “' + state.q + '”');
    if (state.favOnly) info.push('찜만 보기');
    $('activeInfo').textContent = info.join(' · ');
  }

  /* ── 카드 클릭 위임 ── */
  $('grid').addEventListener('click', function (e) {
    var act = e.target.closest('.act');
    if (act) {
      e.stopPropagation();
      var id = act.getAttribute('data-id');
      if (act.getAttribute('data-act') === 'fav') toggleFav(id, true);
      else if (act.getAttribute('data-act') === 'cmp') toggleCmp(id, true);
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

  function toggleFav(id, rerender) {
    var i = favs.indexOf(id);
    if (i >= 0) { favs.splice(i, 1); toast('찜을 뺐습니다'); }
    else { favs.push(id); toast('♥ 찜했습니다 — ‘찜’ 버튼으로 모아 보기'); }
    saveFavs(); if (DS) DS.put('favs', favs);
    if (rerender) renderAll();
    refreshOpenDetail();
  }
  function toggleCmp(id, rerender) {
    var i = cmp.indexOf(id);
    if (i >= 0) { cmp.splice(i, 1); toast('비교에서 뺐습니다'); }
    else {
      if (cmp.length >= 2) { var drop = cmp.shift(); toast('최대 2명 — 먼저 담은 ‘' + (BY_ID[drop] ? BY_ID[drop].name : '') + '’을 빼고 담았습니다'); }
      cmp.push(id);
      toast('⇄ 비교에 담았습니다 (' + cmp.length + '/2) — 상단 ‘비교’ 버튼으로 나란히 보기');
    }
    saveCmp();
    if (rerender) renderAll();
    refreshOpenDetail();
    if (!$('cmpModal').hidden) buildCompare();
  }

  /* ── 상세 모달 ── */
  function detailHTML(a) {
    var gal;
    if (a.imgs.length) {
      var n = Math.min(a.imgs.length, 4);
      gal = '<div class="gal g' + n + '">' + a.imgs.slice(0, 4).map(function (im, i) {
        return '<figure><img src="' + esc(im.src) + '" width="' + im.w + '" height="' + im.h + '" alt="' + esc(a.name) + ' 대표작 ' + (i + 1) + '">' +
          (im.cap ? '<figcaption>' + esc(im.cap) + '</figcaption>' : '') + '</figure>';
      }).join('') + '</div>';
    } else {
      gal = '<div class="palette-card" style="margin:6px;border-radius:12px">' + paletteBars(a.palette) +
        '<div class="pc-note">대표작 이미지 미확보 — 아래 공식 페이지에서 작품을 확인하고, 화풍은 키워드·팔레트로 참고하세요.</div></div>';
    }
    var links = a.links.map(function (l) {
      return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>';
    }).join('');
    if (a.sourceUrl && !a.links.some(function (l) { return l.url === a.sourceUrl; })) {
      links += '<a href="' + esc(a.sourceUrl) + '" target="_blank" rel="noopener">대표작 출처 ↗</a>';
    }
    var sw = a.palette.map(function (h) {
      return '<div class="sw"><i style="background:' + esc(h) + '"></i><code>' + esc(h) + '</code></div>';
    }).join('');
    var tags = a.tags.map(function (t) { return '<button type="button" data-tag="' + esc(t) + '">#' + esc(t) + '</button>'; }).join('');
    var credits = a.imgs.map(function (im) { return im.credit; }).filter(Boolean);
    var uniq = []; credits.forEach(function (c) { if (uniq.indexOf(c) < 0) uniq.push(c); });
    var creditLine = [];
    if (uniq.length) creditLine.push('이미지 출처: ' + uniq.join(' / '));
    if (a.creditNote) creditLine.push(a.creditNote);

    return gal +
      '<div class="d-head">' +
      '<h2 class="d-title" id="detailTitle">' + esc(a.name) + '<span class="en">' + esc(a.en) + '</span></h2>' +
      '<div class="d-meta">' +
      (a.must ? '<span class="must-badge">꼭 알아야 할 작가</span>' : '') +
      '<span>' + esc(a.region) + '</span><span class="dot">·</span><span>' + esc(a.era) + '</span><span class="dot">·</span><span>' + esc(a.field) + '</span>' +
      '</div>' +
      '<div class="d-tags">' + tags + '</div>' +
      '</div>' +
      '<div class="d-actions">' +
      '<button type="button" class="d-btn fav' + (isFav(a.id) ? ' on' : '') + '" data-dact="fav" data-id="' + esc(a.id) + '">' + (isFav(a.id) ? '♥ 찜함' : '♡ 찜하기') + '</button>' +
      '<button type="button" class="d-btn cmp' + (isCmp(a.id) ? ' on' : '') + '" data-dact="cmp" data-id="' + esc(a.id) + '">' + (isCmp(a.id) ? '✓ 비교 담김' : '⇄ 비교 담기') + '</button>' +
      (a.links[0] ? '<a class="d-btn primary" href="' + esc(a.links[0].url) + '" target="_blank" rel="noopener">' + esc(a.links[0].label) + ' ↗</a>' : '') +
      '<button type="button" class="d-btn" data-dact="copy" data-id="' + esc(a.id) + '">프롬프트 포인트 복사</button>' +
      '</div>' +
      '<div class="d-grid">' +
      '<section class="d-sec"><h3>소개</h3><p>' + esc(a.intro) + '</p></section>' +
      '<section class="d-sec"><h3>화풍 특징</h3><p class="trait">' + esc(a.trait) + '</p></section>' +
      '<section class="d-sec"><h3>색감 팔레트</h3><div class="swatches">' + sw + '</div><p class="palnote">' + esc(a.paletteNote) + '</p></section>' +
      '<section class="d-sec"><h3>프롬프트 참고 포인트</h3><div class="prompt-box">' + esc(a.prompt) + '</div></section>' +
      '<section class="d-sec full"><h3>공식 SNS · 웹 · 대표작 출처</h3><div class="d-links">' + links + '</div></section>' +
      '</div>' +
      (creditLine.length ? '<div class="d-credit">' + esc(creditLine.join(' · ')) + '</div>' : '');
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
        if (k === 'fav') toggleFav(id, true);
        else if (k === 'cmp') toggleCmp(id, true);
        else if (k === 'copy') copyPrompt(BY_ID[id]);
        return;
      }
      var tg = e.target.closest('[data-tag]');
      if (tg) {
        var t = tg.getAttribute('data-tag');
        closeModal($('detailModal'));
        state.tab = 'all'; state.q = ''; $('q').value = ''; state.favOnly = false; state.area = '';
        state.tags = new Set([t]);
        renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' });
        toast('‘' + t + '’ 화풍만 모아 봤습니다');
      }
    };
  }
  function copyPrompt(a) {
    var text = a.name + ' (' + a.en + ') — 프롬프트 참고 포인트\n' + a.prompt + '\n팔레트: ' + a.palette.join(' ');
    var done = function () { toast('프롬프트 참고 포인트를 복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사에 실패했습니다'); }
    document.body.removeChild(ta);
  }

  /* ── 비교 모달 ── */
  function cmpCol(a, i) {
    if (!a) {
      return '<div class="cmp-col"><div class="cempty">아직 비어 있습니다.<br>작가 카드의 ⇄ 버튼으로 담아 주세요.</div></div>';
    }
    var im = a.imgs[0];
    var img = im ? '<div class="cimg"><img src="' + esc(im.src) + '" width="' + im.w + '" height="' + im.h + '" alt="' + esc(a.name) + ' 대표작"></div>'
      : '<div class="cempty">' + paletteBars(a.palette) + '<br>이미지 미확보 — 팔레트로 비교</div>';
    var sw = a.palette.map(function (h) { return '<div class="sw"><i style="background:' + esc(h) + '"></i><code>' + esc(h) + '</code></div>'; }).join('');
    var tg = a.tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    return '<div class="cmp-col" data-cmp-col="' + esc(a.id) + '">' + img +
      '<div class="cmp-info">' +
      '<div class="cmp-name"><h3>' + esc(a.name) + '<small>' + esc(a.en) + '</small></h3>' +
      '<button type="button" class="cmp-remove" data-cact="remove" data-id="' + esc(a.id) + '">빼기 ✕</button></div>' +
      '<div class="cmp-meta">' + esc(a.region) + ' · ' + esc(a.era) + ' · ' + esc(a.field) + '</div>' +
      (a.must ? '<div class="cmp-meta" style="margin-top:4px"><span class="must-badge">꼭 알아야 할 작가</span></div>' : '') +
      '<div class="cmp-row"><h4>화풍 태그</h4><div class="cmp-tags">' + tg + '</div></div>' +
      '<div class="cmp-row"><h4>색감 팔레트</h4><div class="swatches">' + sw + '</div></div>' +
      '<div class="cmp-row"><h4>화풍 특징</h4><p>' + esc(a.trait) + '</p></div>' +
      '<div class="cmp-row"><h4>프롬프트 참고 포인트</h4><p>' + esc(a.prompt) + '</p></div>' +
      '<div class="cmp-row"><h4>한 줄 소개</h4><p>' + esc(a.intro) + '</p></div>' +
      '</div></div>';
  }
  function buildCompare() {
    var a = BY_ID[cmp[0]] || null, b = BY_ID[cmp[1]] || null;
    $('cmpSub').textContent = cmp.length === 2 ? '두 작가의 그림·화풍 태그·색감·프롬프트 포인트를 나란히 비교합니다.'
      : '작가 카드의 ⇄ 버튼으로 최대 2명을 담습니다. (현재 ' + cmp.length + '/2)';
    $('cmpBody').innerHTML = '<div class="cmp-grid">' + cmpCol(a, 0) + cmpCol(b, 1) + '</div>' +
      (cmp.length === 2 ? '<div style="display:flex;justify-content:center;gap:8px;margin-top:14px"><button type="button" class="ghost-btn" data-cact="clear">비교 비우기</button></div>' : '');
    $('cmpBody').onclick = function (e) {
      var b2 = e.target.closest('[data-cact]'); if (!b2) return;
      var k = b2.getAttribute('data-cact');
      if (k === 'remove') toggleCmp(b2.getAttribute('data-id'), true);
      else if (k === 'clear') { cmp = []; saveCmp(); renderAll(); buildCompare(); toast('비교를 비웠습니다'); }
    };
  }
  function openCompare() { buildCompare(); openModal($('cmpModal')); }

  /* ── 모달 공통 ── */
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
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); closeModal(stack[stack.length - 1]); }
  });
  Array.prototype.forEach.call(document.querySelectorAll('.modal'), function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.hasAttribute('data-close')) closeModal(m);
    });
  });
  window.__galleryAPI = { openDetail: openDetail, openCompare: openCompare, state: state, closeOpen: function () { if (stack.length) closeModal(stack[stack.length - 1]); } };

  /* ── DSync (폰·PC 찜 동기화) ── */
  var DS = null;
  try { if (window.DSync) DS = window.DSync.open('illustratorsGallery'); } catch (e) { DS = null; }
  function updateSync() {
    var pill = $('syncPill'), txt = $('syncText');
    pill.classList.remove('on', 'off', 'wait');
    if (!DS) { pill.classList.add('off'); txt.textContent = '로컬 저장'; return; }
    var st = DS.status();
    if (st === 'on') { pill.classList.add('on'); txt.textContent = '동기화됨'; }
    else if (st === 'starting') { pill.classList.add('wait'); txt.textContent = '연결 중'; }
    else { pill.classList.add('off'); txt.textContent = '로컬 저장'; }
  }
  if (DS) {
    DS.on(function (key, val) {
      if (key !== 'favs' || !Array.isArray(val)) return;
      val.forEach(function (id) { if (BY_ID[id] && favs.indexOf(id) < 0) favs.push(id); });
      saveFavs(); renderAll(); refreshOpenDetail(); updateSync();
    });
    DS.start().then(function (ok) { updateSync(); if (ok) DS.put('favs', favs); }).catch(function () { updateSync(); });
  } else updateSync();

  /* ── 초기 렌더 ── */
  renderAll();
})();

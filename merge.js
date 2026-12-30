/* ============================================================================
   merge.js — 그림 작가 스터디 분류(class_v2) 병합 규칙 (2026-12-30)
   폰·PC가 같은 작가를 서로 다르게 편집해도 잃는 값이 없도록, 항목을 필드별로 합친다.

   항목 모양
     { v: 'done'|'want'|'hide'|'nope'|'', at: 분류 시각(ms),
       chips: [사유 코드…], mat: 사유 편집 시각(ms), rm: { 코드: 해제 시각(ms) },
       memo: '직접 메모', mt: 메모 저장 시각(ms), mx: 메모 지움 시각(ms) }

   병합 규칙 (두 기기 어느 쪽 순서로 합쳐도 같은 결과 — 교환·결합·멱등)
     · 분류(v): at이 더 늦은 쪽. at이 같으면 분류가 있는 쪽 → 코드 비교로 결정적.
     · 분류가 'nope'이 아니면 사유·메모는 버린다.
     · 양쪽 다 'nope'이면
         사유(chips): 합집합. 단, 해제 표시(rm)가 추가 표시(mat)보다 늦거나 같으면 뺀다.
         메모(memo): 지움 표시(mx)보다 늦게 저장된 것 중 가장 늦은 쪽. 같으면 결정적 비교.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IGMerge = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var V_OK = { done: 1, want: 1, hide: 1, nope: 1, '': 1 };

  function pos(n) { n = Number(n); return n > 0 ? Math.floor(n) : 0; }
  function has(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); }
  function clone(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }

  /* 정규화: 필드를 정해진 순서로 담고, 알 수 없는 사유 코드는 거른다. */
  function normItem(e, codeIdx) {
    if (!e || typeof e !== 'object') return null;
    codeIdx = codeIdx || {};
    var v = (typeof e.v === 'string' && has(V_OK, e.v)) ? e.v : '';
    var at = pos(e.at);
    var out = { v: v, at: at };
    if (v !== 'nope') return out;

    var mat = pos(e.mat);
    var mt = pos(e.mt);
    var mx = pos(e.mx);

    var chips = [], seen = {};
    if (Array.isArray(e.chips)) e.chips.forEach(function (c) {
      if (typeof c === 'string' && has(codeIdx, c) && !seen[c]) { seen[c] = 1; chips.push(c); }
    });
    var memo = typeof e.memo === 'string' ? e.memo.trim().slice(0, 300) : '';

    /* 옛 기록엔 mat·mt가 없다 → 분류 시각(at)으로 채운다. */
    if (!mat && (chips.length || memo)) mat = at;
    if (chips.length && !pos(e.mat) && at) mat = at;
    if (memo && !mt) mt = mat || at;

    var rm = {};
    if (e.rm && typeof e.rm === 'object') {
      Object.keys(e.rm).forEach(function (c) {
        var t = pos(e.rm[c]);
        if (t > 0 && has(codeIdx, c)) rm[c] = t;
      });
    }
    /* 이 저장 시각(mat) 이후에 해제된 사유는 뺀다. */
    if (chips.length && Object.keys(rm).length) {
      chips = chips.filter(function (c) { return !(rm[c] && rm[c] >= mat); });
    }
    chips.sort(function (a, b) { return codeIdx[a] - codeIdx[b]; });

    if (chips.length) out.chips = chips;
    if (memo) out.memo = memo;
    if (mat > 0) out.mat = mat;
    if (memo && mt > 0) out.mt = mt;
    if (mx > 0) out.mx = mx;
    var rmKeys = Object.keys(rm).filter(function (c) { return chips.indexOf(c) < 0; });
    if (rmKeys.length) {
      rmKeys.sort(function (a, b) { return codeIdx[a] - codeIdx[b]; });
      out.rm = {};
      rmKeys.forEach(function (c) { out.rm[c] = rm[c]; });
    }
    return out;
  }

  /* 분류 우열: 양수면 a, 음수면 b, 0이면 같음 */
  function cmpStatus(a, b) {
    var ta = pos(a && a.at), tb = pos(b && b.at);
    if (ta !== tb) return ta > tb ? 1 : -1;
    var va = (a && a.v) || '', vb = (b && b.v) || '';
    var ea = va ? 1 : 0, eb = vb ? 1 : 0;
    if (ea !== eb) return ea > eb ? 1 : -1;
    if (va === vb) return 0;
    return va > vb ? 1 : -1;
  }

  function mergeNope(a, b, codeIdx) {
    var c = cmpStatus(a, b);
    var w = c >= 0 ? a : b, l = c >= 0 ? b : a;
    var out = { v: 'nope', at: w.at };

    /* 사유 합집합 + 해제 표시 */
    var rm = {};
    [a.rm, b.rm].forEach(function (m) {
      if (!m) return;
      Object.keys(m).forEach(function (k) { if (!rm[k] || m[k] > rm[k]) rm[k] = m[k]; });
    });
    var adds = {};
    [a, b].forEach(function (s) {
      if (!Array.isArray(s.chips)) return;
      var ts = s.mat || s.at || 0;
      s.chips.forEach(function (k) { if (!adds[k] || ts > adds[k]) adds[k] = ts; });
    });
    var chips = [];
    Object.keys(adds).forEach(function (k) {
      if (adds[k] > (rm[k] || 0)) chips.push(k);
    });
    chips.sort(function (x, y) { return codeIdx[x] - codeIdx[y]; });

    /* 메모: 지움 표시(mx)보다 늦게 저장된 것 중 가장 늦은 쪽 */
    var cands = [];
    [a, b].forEach(function (s) {
      if (s.memo) cands.push({ m: s.memo, t: s.mt || s.mat || s.at || 0 });
    });
    var clr = Math.max(pos(a.mx), pos(b.mx));
    cands = cands.filter(function (x) { return x.t > clr; });
    cands.sort(function (x, y) {
      if (y.t !== x.t) return y.t - x.t;
      return x.m > y.m ? -1 : (x.m < y.m ? 1 : 0);
    });

    var mat = Math.max(pos(a.mat), pos(b.mat), cands.length ? cands[0].t : 0);
    if (chips.length) out.chips = chips;
    if (cands.length) { out.memo = cands[0].m; out.mt = cands[0].t; }
    if (mat > 0) out.mat = mat;
    if (clr > 0) out.mx = clr;
    var rmKeys = Object.keys(rm).filter(function (k) { return chips.indexOf(k) < 0; });
    if (rmKeys.length) {
      rmKeys.sort(function (x, y) { return codeIdx[x] - codeIdx[y]; });
      out.rm = {};
      rmKeys.forEach(function (k) { out.rm[k] = rm[k]; });
    }
    return out;
  }

  function mergeItem(a, b, codeIdx) {
    codeIdx = codeIdx || {};
    a = a ? normItem(a, codeIdx) : null;
    b = b ? normItem(b, codeIdx) : null;
    if (!a) return b;
    if (!b) return a;
    var c = cmpStatus(a, b);
    var w = c >= 0 ? a : b, l = c >= 0 ? b : a;
    if (w.v !== 'nope') return { v: w.v, at: w.at };
    if (l.v !== 'nope') return clone(w);
    return mergeNope(a, b, codeIdx);
  }

  /* 항목 하나에 대한 명시적 저장(사유 모달 저장)을 다음 상태로 만든다. */
  function saveNope(prev, sel, memo, now, codeIdx) {
    codeIdx = codeIdx || {};
    prev = prev ? normItem(prev, codeIdx) : null;
    var wasNope = !!(prev && prev.v === 'nope');
    var oldChips = (wasNope && Array.isArray(prev.chips)) ? prev.chips : [];
    var oldMemo = (wasNope && prev.memo) ? prev.memo : '';
    var oldRm = (wasNope && prev.rm) ? clone(prev.rm) : {};

    var chips = [];
    (sel || []).forEach(function (c) { if (has(codeIdx, c) && chips.indexOf(c) < 0) chips.push(c); });
    chips.sort(function (a, b) { return codeIdx[a] - codeIdx[b]; });
    memo = typeof memo === 'string' ? memo.trim().slice(0, 300) : '';

    var rm = oldRm;
    oldChips.forEach(function (c) { if (chips.indexOf(c) < 0) rm[c] = now; });
    chips.forEach(function (c) { if (rm[c]) delete rm[c]; });

    var out = { v: 'nope', at: (wasNope && prev.at) ? prev.at : now, mat: now };
    if (chips.length) out.chips = chips;
    if (memo) { out.memo = memo; out.mt = now; }
    if (oldMemo && !memo) out.mx = now;
    if (Object.keys(rm).length) out.rm = rm;
    return normItem(out, codeIdx);
  }

  /* 두 기기의 items 맵 합치기 (유효한 id만 거른다) */
  function mergeItems(a, b, codeIdx, isValid) {
    var out = {}, seen = {};
    function put(map) {
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function (id) {
        if (isValid && !isValid(id)) return;
        var n = normItem(map[id], codeIdx);
        if (!n) return;
        if (seen[id]) out[id] = mergeItem(out[id], n, codeIdx);
        else { out[id] = n; seen[id] = 1; }
      });
    }
    put(a); put(b);
    return out;
  }

  function canon(items, codeIdx) {
    var out = {}, keys = Object.keys(items || {}).sort();
    keys.forEach(function (id) {
      var n = normItem(items[id], codeIdx);
      if (n) out[id] = n;
    });
    return out;
  }

  function same(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  return {
    normItem: normItem, mergeItem: mergeItem, mergeItems: mergeItems,
    saveNope: saveNope, canon: canon, same: same, cmpStatus: cmpStatus
  };
});

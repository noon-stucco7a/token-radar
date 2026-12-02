// Token Launch Radar: the page's behaviour.
//
// The page is static and offline: every figure it shows arrived in
// ../data.js, written by the same program that wrote board.json, from the
// same snapshot. The detail view recomputes each row's implied value from
// the published model constants and the row's own published factors, and
// says so when the recomputation lands on the board's dollar — the page
// and the board carry the same arithmetic, and the reader can watch it
// agree.

(function () {
  'use strict';

  var D = window.LAUNCH_RADAR;
  if (!D) return;

  var state = {
    tab: 'board',
    q: '',
    category: '',
    chain: '',
    watchOnly: false,
    sort: 'rank',
    selected: null,
  };

  function $(id) { return document.getElementById(id); }

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }

  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- masthead and footer -------------------------------------------------

  function renderStats() {
    var c = D.counts;
    var items = [
      [String(c.board), 'protocols ranked'],
      [String(c.watchlist), 'watchlist covered'],
      [String(c.early), 'early finds below the floor'],
      [String(D.global_median) + 'x', 'global median cap/TVL'],
    ];
    $('masthead-stats').innerHTML = items.map(function (it) {
      return '<div class="stat"><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></div>';
    }).join('');
    $('foot-line').textContent =
      'Snapshot: ' + D.source + ' · Board of ' + c.board + ' rows from ' + c.protocols +
      ' protocols · Model: ' + D.model_label + ' · Data as of ' + D.as_of + '.';
  }

  // ---- filters -------------------------------------------------------------

  function fillFilters() {
    var cats = {};
    var chains = {};
    D.rows.forEach(function (r) {
      if (r.category) cats[r.category] = true;
      r.chains.forEach(function (ch) { chains[ch] = true; });
    });
    var catSel = $('f-category');
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      catSel.appendChild(o);
    });
    var chainSel = $('f-chain');
    Object.keys(chains).sort().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      chainSel.appendChild(o);
    });
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.watchOnly && !r.on_watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      return true;
    });
    if (state.sort === 'tvl') rows.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (state.sort === 'change') rows.sort(function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); });
    else if (state.sort === 'age') rows.sort(function (a, b) { return (b.age_days || 0) - (a.age_days || 0); });
    else rows.sort(function (a, b) { return a.rank - b.rank; });
    return rows;
  }

  // ---- board ---------------------------------------------------------------

  function renderBoard() {
    var rows = visibleRows();
    $('row-count').textContent = 'showing ' + rows.length + ' of ' + D.rows.length;
    var html = '';
    rows.forEach(function (r) {
      var cls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      html += '<tr tabindex="0" data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="is-selected"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="pname">' + (r.on_watchlist ? '<span class="watchdot" title="On the watchlist"></span>' : '') + esc(r.name) + '</span><br><span class="pslug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageLabel(r.age_days) + '</td>' +
        '<td class="num">' + r.anchor_multiple.toFixed(2) + 'x</td>' +
        '<td class="num implied">' + money(r.implied_value_usd) + '</td>' +
        '<td><span class="open-hint">plan →</span></td>' +
        '</tr>';
    });
    $('board-body').innerHTML = html || '<tr><td colspan="9">No protocol matches those filters.</td></tr>';
  }

  // ---- detail --------------------------------------------------------------

  function recompute(row) {
    var p = D.pricing;
    var change = row.change_7d === null ? 0 : Math.min(p.momentumCapPct, Math.max(p.momentumFloorPct, row.change_7d));
    var momentum = Math.round((1 + (change / 100) * p.momentumWeight) * 10000) / 10000;
    var raw = row.tvl_usd * row.anchor_multiple * momentum * row.seasoning_factor * p.launchDiscount;
    return Math.max(1, Math.round(raw));
  }

  function renderDetail(row) {
    var check = recompute(row);
    var agrees = check === row.implied_value_usd;
    var steps = row.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').innerHTML =
      '<h2>' + (row.on_watchlist ? '<span class="watchdot"></span>' : '') + esc(row.name) + '</h2>' +
      '<p class="dslug">#' + row.rank + ' · ' + esc(row.slug) + (row.on_watchlist ? ' · on the watchlist' : ' · early find below the floor') + '</p>' +
      '<dl class="kv">' +
      '<dt>Implied value</dt><dd>' + money(row.implied_value_usd) + '</dd>' +
      '<dt>TVL</dt><dd>' + money(row.tvl_usd) + '</dd>' +
      '<dt>Category</dt><dd>' + esc(row.category || 'Uncategorized') + '</dd>' +
      '<dt>Chains</dt><dd>' + esc(row.chains.join(', ') || '—') + '</dd>' +
      '<dt>7-day change</dt><dd>' + pct(row.change_7d) + '</dd>' +
      '<dt>Age, no token</dt><dd>' + ageLabel(row.age_days) + '</dd>' +
      '<dt>Anchor multiple</dt><dd>' + row.anchor_multiple.toFixed(4) + 'x</dd>' +
      '<dt>Momentum factor</dt><dd>x' + row.momentum_factor.toFixed(4) + '</dd>' +
      '<dt>Seasoning factor</dt><dd>x' + row.seasoning_factor.toFixed(4) + '</dd>' +
      '<dt>Launch discount</dt><dd>x' + D.pricing.launchDiscount + '</dd>' +
      '</dl>' +
      '<p class="checkline">' + (agrees
        ? 'Recomputed on this page from the published model: ' + money(check) + ' — matches the board.'
        : 'Page recomputation gives ' + money(check) + '; the board carries ' + money(row.implied_value_usd) + '.') + '</p>' +
      '<h3>Why this value</h3><p class="why">' + esc(row.why) + '</p>' +
      '<h3>How to farm it</h3><ol class="steps">' + steps + '</ol>';
  }

  function select(slug, pushHash) {
    var row = null;
    D.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    renderBoard();
    renderDetail(row);
    if (pushHash) history.replaceState(null, '', '#p=' + slug);
  }

  // ---- method --------------------------------------------------------------

  function renderMethod() {
    var p = D.pricing;
    var anchorRows = D.anchors.map(function (a) {
      return '<tr><td>' + esc(a.category) + '</td><td class="num">' + a.live_peers + '</td>' +
        '<td class="num">' + (a.raw_median === null ? '—' : a.raw_median.toFixed(4) + 'x') + '</td>' +
        '<td class="num implied">' + a.anchor.toFixed(4) + 'x</td></tr>';
    }).join('');
    $('method-body').innerHTML =
      '<h2>How the value is derived</h2>' +
      '<p>The radar asks one question of every protocol that records no token: if it launched a token and the market priced it the way it already prices its live peers, what would that token be worth? The answer is built only from the snapshot\'s own figures — TVL, seven-day TVL change, and how long the protocol has run with no token. No protocol name is looked up anywhere in the model.</p>' +
      '<h3>1. The anchor multiple</h3>' +
      '<p>For each category, take every protocol whose token already trades and form market cap / TVL. The category\'s anchor is the median of those ratios, shrunk toward the all-protocol median of <code>' + D.global_median + 'x</code> with a phantom weight of <code>' + p.shrinkWeight + '</code> peers, then clamped to [' + p.anchorMin + ', ' + p.anchorMax + ']. A category with no live peer inherits the global median. Thin evidence is priced as thin evidence.</p>' +
      '<h3>2. Momentum and seasoning</h3>' +
      '<p>The base value, TVL x anchor, moves with the seven-day change clamped to [' + p.momentumFloorPct + '%, +' + p.momentumCapPct + '%] and weighted x' + p.momentumWeight + '; an unreported change is neutral. Age seasons the estimate from x' + p.seasoningBase + ' up to x' + (p.seasoningBase + p.seasoningSpan) + ' across ' + p.seasoningDays + ' days tracked with no token; an unknown listing date gets x' + p.seasoningUnknown + '.</p>' +
      '<h3>3. The launch discount</h3>' +
      '<p>A token that does not trade yet carries launch and liquidity risk its live peers have shed, so every estimate is multiplied by <code>' + p.launchDiscount + '</code> on purpose. The formula is <code>implied = TVL x anchor x momentum x seasoning x ' + p.launchDiscount + '</code>, rounded to whole dollars. Open any row on the board: the page recomputes its value from these constants in front of you.</p>' +
      '<h3>Who is on the board</h3>' +
      '<p>Every protocol on the snapshot\'s watchlist — TVL at or above ' + money(D.floor_usd) + ' and recording no token — is ranked, all ' + D.counts.watchlist + ' of them. Below that floor the radar adds every further independent pre-token protocol it can defend: not a versioned pool of an existing protocol, not a wrapped or staked product of a token that already trades, and not a bridge, staking or exchange product category. That is ' + D.counts.early + ' early finds. Protocols whose token already trades are never ranked; they are the measuring stick, shown under Live tokens.</p>' +
      '<h3>The anchors this board was priced with</h3>' +
      '<table class="board"><thead><tr><th>Category</th><th class="num">Live peers</th><th class="num">Raw median</th><th class="num">Anchor used</th></tr></thead><tbody>' + anchorRows + '</tbody></table>';
  }

  // ---- live ----------------------------------------------------------------

  function renderLive() {
    $('live-body').innerHTML = D.live.map(function (r) {
      var cls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      return '<tr><td><span class="pname">' + esc(r.name) + '</span><br><span class="pslug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + (r.mcap_per_tvl === null ? '—' : r.mcap_per_tvl.toFixed(2) + 'x') + '</td>' +
        '<td class="num ' + cls + '">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
  }

  // ---- tabs and hash ---------------------------------------------------------

  function showTab(name) {
    state.tab = name;
    ['board', 'method', 'live'].forEach(function (t) {
      $('view-' + t).classList.toggle('is-active', t === name);
    });
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === name);
    });
  }

  function applyHash() {
    var hash = location.hash.replace(/^#/, '');
    if (!hash) return;
    var parts = hash.split('&');
    parts.forEach(function (part) {
      var kv = part.split('=');
      var key = decodeURIComponent(kv[0] || '');
      var val = decodeURIComponent(kv.slice(1).join('=') || '');
      if (key === 'p' && val) { showTab('board'); select(val, false); }
      if (key === 'category') {
        state.category = val;
        $('f-category').value = val;
        showTab('board');
        renderBoard();
      }
      if (key === 'tab' && (val === 'method' || val === 'live' || val === 'board')) showTab(val);
    });
  }

  // ---- wiring ----------------------------------------------------------------

  function init() {
    renderStats();
    fillFilters();
    renderBoard();
    renderMethod();
    renderLive();
    $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
    $('f-category').addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
    $('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
    $('f-sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
    $('f-watch').addEventListener('change', function (e) { state.watchOnly = e.target.checked; renderBoard(); });
    $('board-body').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-slug]');
      if (tr) select(tr.getAttribute('data-slug'), true);
    });
    $('board-body').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var tr = e.target.closest('tr[data-slug]');
      if (tr) { e.preventDefault(); select(tr.getAttribute('data-slug'), true); }
    });
    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
    });
    window.addEventListener('hashchange', applyHash);
    applyHash();
    if (!state.selected && D.rows.length > 0) select(D.rows[0].slug, false);
  }

  init();
})();

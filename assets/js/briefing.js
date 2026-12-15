/* UX Design Briefing: renders data/briefings.json into the page.
   Page shell (header, menu, footer, backdrop) comes from the design system's shell.js, loaded in index.html.
   Safety: everything that came from the model or from a feed goes through textContent, never innerHTML,
   and only http(s) links are rendered. */
(() => {
  const STALE_DAYS = 9;
  const ORDER = ['discovery', 'leadership', 'systems', 'tooling', 'operations'];
  const feedEl = document.getElementById('feed');
  const filtersEl = document.getElementById('filters');
  const statusEl = document.getElementById('runStatus');
  const runText = document.getElementById('runText');
  let selected = new Set(['all']);

  // Safe DOM builder
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().filter(Boolean).forEach((k) => n.append(k));
    return n;
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

  const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  function relDays(iso) {
    const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  }

  // the design system's status line: success, warning, error, loading or none
  const STATUS = { fresh: 'success', stale: 'warning', error: 'error', loading: 'loading', pending: 'none' };
  function setStatus(state, message) {
    statusEl.dataset.state = STATUS[state] || 'none';
    runText.textContent = message;
  }

  /* ---- stat row: numbers from the last run. They appear as they are (no pop-in) in one static aqua, like the
     portfolio's Lab pages; the bar keeps data-num-pop="manual" so the design system does not pop the placeholders. ---- */
  function setStats(values) {
    values.forEach((v, i) => { const n = document.getElementById('stat' + i); if (n) n.textContent = v; });
  }

  function renderBriefing(b, i) {
    const detailId = `detail-${i}`;
    const sources = (b.sources || []).filter((s) => safeUrl(s.url));
    const outletCount = new Set(sources.map((s) => s.outlet)).size;

    const toggle = el('button', { class: 'pm-btn pm-btn--ghost', type: 'button', 'aria-expanded': 'false', 'aria-controls': detailId, text: 'Show context and next steps' });
    const detail = el('div', { class: 'detail pm-prose', id: detailId, hidden: true },
      el('div', {}, el('h4', { text: 'Context' }), el('p', { text: b.context })),
      el('div', {}, el('h4', { text: 'What to try' }),
        el('ol', { class: 'steps' }, (b.steps || []).map((s) =>
          el('li', {}, el('span', {}, el('strong', { text: s.label + '. ' }), s.text))))),
      b.caveat ? el('p', { class: 'caveat', text: 'What these sources don’t settle: ' + b.caveat }) : null
    );
    toggle.addEventListener('click', () => {
      const open = detail.hidden;
      detail.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Hide context and next steps' : 'Show context and next steps';
    });

    return el('article', { class: 'pm-card briefing', 'data-category': b.category, 'data-question': b.questionId || null, 'aria-labelledby': `title-${i}` },
      el('div', { class: 'briefing-meta' },
        el('span', { class: 'pm-tag', text: b.categoryLabel }),
        el('span', { text: `${plural(sources.length, 'article')} from ${plural(outletCount, 'publication')}` })),
      el('h2', { id: `title-${i}`, text: b.title }),
      el('p', { class: 'dek', text: b.dek }),
      b.scenario ? el('div', { class: 'pm-alert pm-alert--warning pm-alert--inline scenario' },
        el('p', { class: 'pm-alert__title', text: 'Illustrative scenario' }),
        el('p', { text: b.scenario })) : null,
      el('p', { class: 'positions-head', text: b.relation === 'disagree' ? 'Where the sources disagree' : 'Where the sources put the weight' }),
      el('div', { class: 'positions' }, (b.positions || []).map((p) =>
        el('section', { class: 'position' },
          el('h3', { text: p.label }),
          el('p', { text: p.summary }),
          el('p', { class: 'argued', text: 'Argued in ' + (p.outlets || []).join(', ') })))),
      detail,
      el('div', { class: 'card-actions' }, toggle),
      el('div', { class: 'sources' },
        el('p', { class: 'sources-head', text: 'Read the sources' }),
        el('ul', {}, sources.map((s) =>
          el('li', {},
            el('a', { href: safeUrl(s.url), target: '_blank', rel: 'noopener', text: s.title }),
            el('span', { class: 'src-meta', text: `${s.outlet}, ${fmtDate(s.date + 'T12:00:00')}` })))))
    );
  }

  function applyFilter() {
    filtersEl.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(selected.has(c.dataset.category))));
    feedEl.querySelectorAll('.briefing').forEach((card) => {
      card.hidden = !(selected.has('all') || selected.has(card.dataset.category));
    });
  }

  function toggleFilter(cat) {
    if (cat === 'all') selected = new Set(['all']);
    else {
      selected.delete('all');
      selected.has(cat) ? selected.delete(cat) : selected.add(cat);
      if (selected.size === 0) selected.add('all');
    }
    applyFilter();
  }

  function renderFilters(briefings) {
    const cats = ORDER.filter((c) => briefings.some((b) => b.category === c));
    if (cats.length < 2) return; // a filter with one option is noise
    const labelFor = (c) => briefings.find((b) => b.category === c).categoryLabel;
    const chip = (cat, label, count) => {
      const b = el('button', { class: 'pm-pill pm-pill--interactive chip', type: 'button', 'data-category': cat, 'aria-pressed': 'false' }, label, count != null ? el('span', { class: 'pm-pill__count', text: String(count) }) : null);
      b.addEventListener('click', () => toggleFilter(cat));
      return b;
    };
    filtersEl.append(chip('all', 'All topics'));
    cats.forEach((c) => filtersEl.append(chip(c, labelFor(c), briefings.filter((b) => b.category === c).length)));
    filtersEl.hidden = false;
    applyFilter();
  }

  function renderSources(feeds) {
    if (!Array.isArray(feeds) || !feeds.length) return;
    const list = document.getElementById('sourceList');
    feeds.forEach((f) => {
      const label = f.ok ? `${f.name} (${f.articles})` : `${f.name}, didn’t respond`;
      const item = el('li', { class: f.ok ? null : 'down' });
      const href = safeUrl(f.site);
      item.append(href ? el('a', { href, target: '_blank', rel: 'noopener', text: label }) : label);
      list.append(item);
    });
    document.getElementById('sourceStatus').hidden = false;
  }

  /* ---- trends: which tracked questions came up in which weeks (data/trends.json, built from the archive) ----
     Layout: on a laptop, one row per question with a column per week; under 860px each row stacks (question and
     count, then the week strip under it). Colors are the design system's chart tokens, set in site.css. */
  const TREND_WINDOW = 12; // weeks shown and counted
  const fmtWeek = (ymd, opts = { month: 'short', day: 'numeric' }) => new Date(ymd + 'T12:00:00Z').toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
  let helpSeq = 0;

  function help(label, title, body, items) {
    const id = `trend-help-${++helpSeq}`;
    const card = el('div', { class: 'pm-help__card', id, role: 'tooltip' },
      el('p', { class: 'pm-help__title', text: title }),
      body ? el('p', { text: body }) : null,
      items.length ? el('ul', { class: 'pm-help__list' }, items.map((it) => el('li', {}, it.title, el('span', { text: it.meta })))) : null);
    const btn = el('button', { class: 'pm-help__btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': 'About: ' + label });
    btn.innerHTML = '<svg class="pm-icon" aria-hidden="true" focusable="false"><use href="assets/icons.svg#pm-icon-info"/></svg>'; // static markup only
    return { btn, card };
  }

  function renderTrends(trends) {
    const weeks = (trends.weeks || []).slice(-TREND_WINDOW);
    const runWeeks = weeks.filter((w) => w.run);
    if (runWeeks.length < 2) return null; // one week is not a trend

    const hitsFor = (qid) => runWeeks.flatMap((w) => w.briefings.filter((b) => b.questionId === qid).map((b) => ({ ...b, week: w.week })));
    const rows = (trends.questions || []).map((q) => ({ ...q, hits: hitsFor(q.id) }))
      .map((r) => ({ ...r, weeksSeen: new Set(r.hits.map((h) => h.week)).size, last: r.hits.length ? r.hits[r.hits.length - 1].week : '' }))
      .sort((a, b) => b.weeksSeen - a.weeksSeen || b.last.localeCompare(a.last));
    const newHits = hitsFor('new');

    const chart = document.getElementById('trendChart');
    const strip = (state) => el('span', { class: 'trend-strip', 'aria-hidden': 'true' }, weeks.map((w) => el('span', { class: 'trend-dot', 'data-state': state(w) })));

    // week header (laptop): month shown where it changes, day under it
    let prevMonth = '';
    const head = el('div', { class: 'trend-row trend-head', 'aria-hidden': 'true' },
      el('span'), el('span', { class: 'trend-count', text: 'Weeks' }),
      el('span', { class: 'trend-strip' }, weeks.map((w) => {
        const m = fmtWeek(w.week, { month: 'short' });
        const cell = el('span', { class: 'trend-week' + (w.run ? '' : ' is-norun') },
          el('span', { class: 'trend-week__m', text: m !== prevMonth ? m : '' }),
          el('span', { class: 'trend-week__d', text: fmtWeek(w.week, { day: 'numeric' }) }));
        prevMonth = m;
        return cell;
      })));

    // rank: questions with the same number of weeks share a number (1, 2, 2, 4)
    rows.forEach((r, i) => { r.rank = i && r.weeksSeen === rows[i - 1].weeksSeen ? rows[i - 1].rank : i + 1; });

    const row = (kind, rank, label, count, items, title, body, state) => {
      const h = help(label, title, body, items);
      return el('div', { class: 'trend-row', 'data-kind': kind },
        el('span', { class: 'trend-label' },
          el('span', { class: 'trend-num', text: rank ? String(rank) : '' }),
          el('span', { class: 'trend-q', text: label },
            // the help wraps the icon only, so its card opens next to the icon (design system placement rules)
            el('span', { class: 'pm-help trend-help' }, h.btn, h.card))),
        el('span', { class: 'trend-count', text: count }),
        strip(state));
    };
    const itemsOf = (hits) => hits.slice().reverse().slice(0, 6).map((h) => ({ title: h.title, meta: 'Week of ' + fmtWeek(h.week, { month: 'short', day: 'numeric', year: 'numeric' }) }));
    const of = (n) => `${n} of ${runWeeks.length} weeks`;

    chart.replaceChildren(head,
      ...rows.map((r) => row('question', r.rank, r.question, of(r.weeksSeen), itemsOf(r.hits),
        `Came up in ${of(r.weeksSeen)} with a run`,
        r.weeksSeen ? 'Briefings that matched this question, newest first:' : 'No briefing has matched this question in these weeks.',
        (w) => (!w.run ? 'norun' : w.briefings.some((b) => b.questionId === r.id) ? 'hit' : 'miss'))),
      row('new', null, 'New questions, not on the list yet', of(new Set(newHits.map((h) => h.week)).size), itemsOf(newHits),
        'Briefings that matched none of the tracked questions',
        'A question joins the list after it comes up twice. Newest first:',
        (w) => (!w.run ? 'norun' : w.briefings.some((b) => b.questionId === 'new') ? 'new' : 'miss')));

    // lead sentence, from the data
    const top = rows.filter((r) => r.weeksSeen === rows[0].weeksSeen && r.weeksSeen > 0);
    const gaps = weeks.length - runWeeks.length;
    const latest = runWeeks[runWeeks.length - 1];
    const latestNew = latest.briefings.filter((b) => b.questionId === 'new').length;
    const parts = [`I track ${rows.length} questions across ${runWeeks.length} weekly runs since ${fmtWeek(weeks[0].week, { month: 'long', day: 'numeric' })}.`];
    if (top.length === 1) parts.push(`The most persistent one came up in ${of(top[0].weeksSeen)}: “${top[0].question}”`);
    else if (top.length > 1) parts.push(`${top.length} questions are tied for the most weeks, at ${of(top[0].weeksSeen)} each.`);
    if (latestNew) parts.push(`The latest run raised ${latestNew === 1 ? 'one question' : latestNew + ' questions'} not on the list.`);
    if (gaps) parts.push(`${gaps === 1 ? 'One week' : gaps + ' weeks'} had no run and ${gaps === 1 ? 'shows' : 'show'} as a gap.`);
    const lead = parts.join(' ');
    document.getElementById('trendLead').textContent = lead;
    chart.setAttribute('role', 'group');
    chart.setAttribute('aria-label', 'Tracked questions by week. ' + lead);
    document.getElementById('trendAxis').textContent =
      `Each dot is one week, starting Monday, from ${fmtWeek(weeks[0].week)} to ${fmtWeek(weeks[weeks.length - 1].week, { month: 'short', day: 'numeric', year: 'numeric' })}, oldest on the left.`;
    document.getElementById('trends').hidden = false;

    // label each briefing card with its question's history
    const seen = new Map(rows.map((r) => [r.id, r.weeksSeen]));
    feedEl.querySelectorAll('.briefing[data-question]').forEach((card) => {
      const qid = card.dataset.question;
      const text = qid === 'new' ? 'New question this week' : seen.has(qid) ? `Recurring question: ${of(seen.get(qid))}` : null;
      if (text) card.querySelector('.briefing-meta').append(el('span', { class: 'briefing-trend', 'data-kind': qid === 'new' ? 'new' : 'question', text }));
    });
    return true;
  }

  async function loadTrends() {
    try {
      const res = await fetch('data/trends.json', { cache: 'no-store' });
      if (!res.ok) return;
      renderTrends(await res.json());
    } catch { /* the trend chart is optional: the briefings still show without it */ }
  }

  function notice(title, body) {
    feedEl.replaceChildren(el('div', { class: 'pm-empty' }, el('h2', { class: 'pm-empty__title', text: title }), el('p', { text: body })));
  }

  async function load() {
    let data;
    try {
      const res = await fetch('data/briefings.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      data = await res.json();
    } catch {
      setStatus('error', 'The briefing data didn’t load.');
      notice('Briefing unavailable', 'The data file couldn’t be loaded. Refresh the page; if it still fails, the latest run may not have deployed yet.');
      return;
    }

    if (data.status !== 'ok' || !data.briefings?.length) {
      setStatus('pending', 'No briefing has been generated yet.');
      notice('First briefing pending', 'The pipeline hasn’t completed its first run. Briefings appear here after the next scheduled Monday run.');
      return;
    }

    const feeds = data.feeds || [];
    const okFeeds = feeds.filter((f) => f.ok).length;
    const ageDays = (Date.now() - new Date(data.generatedAt).getTime()) / 86400000;
    const summary = `Generated ${fmtDate(data.generatedAt)} (${relDays(data.generatedAt)}) from ${data.articlesScanned} articles across ${okFeeds} of ${feeds.length} sources.`;
    setStatus(ageDays > STALE_DAYS ? 'stale' : 'fresh', ageDays > STALE_DAYS ? summary + ' The weekly run is overdue, so this may be out of date.' : summary);
    setStats([String(data.briefings.length), String(data.articlesScanned), `${okFeeds} of ${feeds.length}`]);

    feedEl.replaceChildren(...data.briefings.map(renderBriefing));
    renderFilters(data.briefings);
    renderSources(data.feeds);
    loadTrends();
  }

  load();
})();

/* Maintenance — view of the Maintenance Google Sheet, offline-capable.
 * Editors can also reorder items within a Current section; the rows are moved in the sheet itself.
 * Built on the SuperValue app pattern: Apps Script endpoint + static web app + localStorage copy.
 * Access: one-tap Google sign-in; the script only answers people the sheet is shared with. */
(function () {
  'use strict';

  var VERSION = '1.3.0';
  var CFG = window.MA_CONFIG || {};

  // ---------- text ----------
  var T = {
    en: {
      title: 'Maintenance', search: 'Search…', signIn: 'Sign in to see the maintenance list',
      signInHint: 'Use the Google account the Maintenance sheet is shared with.',
      notShared: 'The Maintenance sheet is not shared with {e}.',
      notSharedHint: 'Ask Andrew to share the sheet with this account, or sign in with another one.',
      otherAccount: 'Use another account', signOut: 'Sign out', refresh: 'Refresh now',
      openSheet: 'Open the sheet', signedInAs: 'Signed in as', close: 'Close',
      updating: 'Updating…', updated: 'Updated', offline: 'Offline · copy from', stale: 'Sign in to update · copy from',
      never: 'not yet', loading: 'Loading…', noCopy: 'No internet and no saved copy yet. Open the app once with internet.',
      notSetUp: 'The app is not set up yet. See SETUP.md in internal/maintenance.',
      error: 'Could not update', recent: 'Recently Repaired', parts: 'needs parts', needsTr: 'needs translation',
      added: 'added', done: 'done', items: 'items', nothing: 'No items match.', other: 'Other',
      tabCurrent: 'Current Items', tabLog: 'Log', version: 'Version',
      reorder: 'Reorder', reorderDone: 'Done', reorderHint: 'Drag ☰ to move an item. The new order is saved to the sheet.',
      drag: 'Drag to reorder', saving: 'Saving…', saved: 'Order saved to the sheet',
      saveFailed: 'Could not save the new order. Showing the sheet as it is.', orderChanged: 'The sheet was changed by someone else. Showing the latest list, try again.',
      notEditor: 'Only people who can edit the sheet can reorder.', needsOnline: 'Reordering needs internet.'
    },
    es: {
      title: 'Mantenimiento', search: 'Buscar…', signIn: 'Inicie sesión para ver la lista de mantenimiento',
      signInHint: 'Use la cuenta de Google con la que se compartió la hoja de mantenimiento.',
      notShared: 'La hoja de mantenimiento no está compartida con {e}.',
      notSharedHint: 'Pídale a Andrew que comparta la hoja con esta cuenta, o inicie sesión con otra.',
      otherAccount: 'Usar otra cuenta', signOut: 'Cerrar sesión', refresh: 'Actualizar ahora',
      openSheet: 'Abrir la hoja', signedInAs: 'Sesión iniciada como', close: 'Cerrar',
      updating: 'Actualizando…', updated: 'Actualizado', offline: 'Sin conexión · copia del', stale: 'Inicie sesión para actualizar · copia del',
      never: 'todavía no', loading: 'Cargando…', noCopy: 'Sin internet y sin copia guardada. Abra la app una vez con internet.',
      notSetUp: 'La app todavía no está configurada. Vea SETUP.md en internal/maintenance.',
      error: 'No se pudo actualizar', recent: 'Reparaciones recientes', parts: 'faltan piezas', needsTr: 'falta traducción',
      added: 'agregado', done: 'hecho', items: 'artículos', nothing: 'Ningún artículo coincide.', other: 'Otros',
      tabCurrent: 'Artículos actuales', tabLog: 'Registro', version: 'Versión',
      reorder: 'Reordenar', reorderDone: 'Listo', reorderHint: 'Arrastre ☰ para mover un artículo. El nuevo orden se guarda en la hoja.',
      drag: 'Arrastre para reordenar', saving: 'Guardando…', saved: 'Orden guardado en la hoja',
      saveFailed: 'No se pudo guardar el nuevo orden. Se muestra la hoja como está.', orderChanged: 'Otra persona cambió la hoja. Se muestra la lista actualizada, intente de nuevo.',
      notEditor: 'Solo quienes pueden editar la hoja pueden reordenar.', needsOnline: 'Para reordenar se necesita internet.'
    }
  };
  // Spanish names for the sheet's section titles. The Translations tab overrides these.
  var SECTION_ES = {
    'monitor': 'Monitoreo', 'current items': 'Artículos actuales', 'no tour day': 'Día sin tour',
    'upholstery (bertha)': 'Tapicería (Bertha)', 'upholstery': 'Tapicería', 'capture': 'Pendiente',
    'waiting for parts': 'En espera de piezas', 'ideas': 'Ideas', 'restock parts': 'Repuestos a conseguir',
    'recently repaired': 'Reparaciones recientes'
  };
  var SECTION_ICON = [
    [/monitor/i, '🧐'], [/current/i, '🔧'], [/no tour/i, '⛵'], [/upholster/i, '☂️'], [/capture/i, '📋'],
    [/waiting/i, '⏳'], [/idea/i, '💡'], [/restock/i, '🔁'], [/recent|repaired|log/i, '✅']
  ];

  // ---------- storage ----------
  function load(k, d) { try { var v = localStorage.getItem('ma.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { if (v === null) localStorage.removeItem('ma.' + k); else localStorage.setItem('ma.' + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

  var urlLang = (new URLSearchParams(location.search).get('lang') || '').toLowerCase();
  var S = {
    data: load('data', null),          // last good answer from the sheet
    lastSync: load('lastSync', 0),
    token: load('token', null),        // Google sign-in, lasts 1 hour: { t, exp, email }
    session: load('session', null),    // the script's own sign-in, lasts weeks: { t, exp, email }
    lang: urlLang === 'es' || urlLang === 'en' ? urlLang
      : load('lang', (navigator.language || 'en').slice(0, 2) === 'es' ? 'es' : 'en'),
    closed: load('closed', {}),        // section title -> collapsed
    tab: load('tab', 'current') === 'log' ? 'log' : 'current',   // current | log
    state: 'idle',                     // idle | syncing | signin | not_shared | error
    lastError: '', blockedEmail: '', query: '',
    reorder: false,                    // Current tab shows drag handles and arrows
    saving: false                      // a new order is on its way to the sheet
  };
  store('lang', S.lang);

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function t(k) { return (T[S.lang] && T[S.lang][k]) || T.en[k] || k; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function online() { return navigator.onLine !== false; }
  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 2500);
  }
  function fmtTime(ts) {
    var d = new Date(ts), loc = S.lang === 'es' ? 'es' : 'en';
    return d.toLocaleDateString(loc, { month: 'short', day: 'numeric' }) + ' ' +
      d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  }
  function ago(ts) {
    if (!ts) return t('never');
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return S.lang === 'es' ? 'ahora' : 'just now';
    var m = Math.round(s / 60); if (m < 60) return (S.lang === 'es' ? 'hace ' : '') + m + ' min' + (S.lang === 'es' ? '' : ' ago');
    return fmtTime(ts);
  }
  /** "11/24/26", "11/24/2026" or "2026-11-24" -> Date, else null */
  function parseDate(s) {
    s = String(s || '').trim(); var m;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
      var y = Number(m[3]); if (y < 100) y += 2000;
      return new Date(y, Number(m[1]) - 1, Number(m[2]));
    }
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return null;
  }
  function fmtDate(s) {
    var d = parseDate(s); if (!d) return s;
    var opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(S.lang === 'es' ? 'es' : 'en', opts);
  }
  function decodeJwt(tok) {
    try {
      var p = tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (p.length % 4) p += '=';
      return JSON.parse(decodeURIComponent(atob(p).split('').map(function (c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2); }).join('')));
    } catch (e) { return null; }
  }

  // ---------- translation ----------
  var TR = {};
  function buildTr() {
    TR = {};
    ((S.data && S.data.translations) || []).forEach(function (p) { TR[String(p[0]).toLowerCase()] = p[1]; });
  }
  /** Short values (System, Component, Loc, section titles): Translations tab, then built-ins, else as is. */
  function trWord(v, builtIn) {
    if (S.lang !== 'es' || !v) return v;
    var k = String(v).toLowerCase();
    if (TR[k]) return TR[k];
    if (builtIn && builtIn[k]) return builtIn[k];
    if (v.indexOf(',') >= 0) return v.split(',').map(function (x) { return trWord(x.trim(), builtIn); }).join(', ');
    return v;
  }
  /** Description: Desc-SPA, then a whole-sentence match in Translations, else null (needs translation). */
  function trDesc(it) {
    if (S.lang !== 'es') return it.eng;
    if (it.spa) return it.spa;
    return TR[String(it.eng || '').toLowerCase()] || null;
  }
  function sectionName(title) { return title ? trWord(title, SECTION_ES) : t('other'); }
  function sectionIcon(title) {
    for (var i = 0; i < SECTION_ICON.length; i++) if (SECTION_ICON[i][0].test(title || '')) return SECTION_ICON[i][1];
    return '•';
  }

  // ---------- rendering ----------
  function matches(it) {
    if (!S.query) return true;
    var q = S.query.toLowerCase();
    return [it.eng, it.spa, it.system, it.component, it.loc, it.people, trWord(it.system), trWord(it.component), trWord(it.loc)]
      .some(function (v) { return v && String(v).toLowerCase().indexOf(q) >= 0; });
  }

  function itemHtml(it, isLog, ord) {
    var desc = trDesc(it), missing = desc === null;
    if (missing) desc = it.eng;
    var meta = [];
    var what = [trWord(it.system), trWord(it.component)].filter(Boolean).join(' · ');
    if (what) meta.push('<span class="what">' + esc(what) + '</span>');
    if (it.loc) meta.push('<span class="loc">📍 ' + esc(trWord(it.loc)) + '</span>');
    if (it.people) meta.push('<span class="ppl">👤 ' + esc(it.people) + '</span>');
    if (isLog && it.done) meta.push('<span class="date">✓ ' + esc(fmtDate(it.done)) + '</span>');
    else if (it.added) meta.push('<span class="date">' + esc(t('added')) + ' ' + esc(fmtDate(it.added)) + '</span>');
    var tags = '';
    if (it.parts && !isLog) tags += '<span class="tag parts">⏳ ' + esc(t('parts')) + '</span>';
    if (missing) tags += '<span class="tag tr" title="' + esc(t('needsTr')) + '">EN · ' + esc(t('needsTr')) + '</span>';
    var body = '<div class="desc">' + esc(desc) + '</div>' +
      (tags ? '<div class="tags">' + tags + '</div>' : '') +
      (meta.length ? '<div class="meta">' + meta.join('') + '</div>' : '');
    if (!ord) return '<li class="item' + (missing ? ' untranslated' : '') + '">' + body + '</li>';
    // reorder mode: ord = { s: section index, i: index in the section, group: 'p' | 'n' }
    return '<li class="item ord' + (missing ? ' untranslated' : '') + '" data-s="' + ord.s + '" data-i="' + ord.i + '" data-group="' + ord.group + '">' +
      '<div class="body">' + body + '</div><div class="ctl">' +
      '<span class="grip" role="button" aria-label="' + esc(t('drag')) + '" title="' + esc(t('drag')) + '">☰</span></div></li>';
  }

  function sectionHtml(id, title, icon, items, isLog, extra, secIdx) {
    var closed = !S.query && S.closed[title];
    var ord = !isLog && S.reorder;
    return '<details class="section" id="' + id + '"' + (closed ? '' : ' open') + ' data-title="' + esc(title) + '">' +
      '<summary><span class="icon">' + icon + '</span><span class="name">' + esc(isLog ? t('recent') : sectionName(title)) +
      '</span><span class="count">' + items.length + '</span></summary>' +
      '<ul>' + items.map(function (it, i) {
        if (!ord) return itemHtml(it, isLog);
        var g = function (x) { return x && x.parts ? 'p' : 'n'; };   // needs-parts items stay at the bottom, so each group moves on its own
        return itemHtml(it, false, { s: secIdx, i: i, group: g(it) });
      }).join('') + '</ul>' + (extra || '') + '</details>';
  }

  /** A section's items as shown: needs-parts last, otherwise sheet order. */
  function shownItems(sec) {
    return sec.items.map(function (it, j) { return { it: it, j: j }; })
      .sort(function (a, b) { return (a.it.parts ? 1 : 0) - (b.it.parts ? 1 : 0) || a.j - b.j; })
      .map(function (x) { return x.it; });
  }
  /** Reordering needs the script to say this person can edit, and row numbers to name the items. */
  function canReorder() {
    return !!(S.data && S.data.canEdit && (S.data.current || []).every(function (sec) {
      return sec.items.every(function (it) { return it.row > 0; }); }));
  }

  function tabHtml(id, label, n) {
    var on = S.tab === id;
    return '<button type="button" role="tab" class="tab' + (on ? ' on' : '') + '" aria-selected="' + on + '" data-tab="' + id + '">' +
      esc(label) + ' <span class="count">' + n + '</span></button>';
  }

  function render() {
    document.documentElement.lang = S.lang;
    document.title = t('title') + ' | Phoenix Internal';
    $('#title').textContent = t('title');
    $('#search').placeholder = t('search');
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === S.lang); });
    renderSync();
    var main = $('#main'), jump = $('#jump');

    if (!S.data) $('#tabs').innerHTML = '';
    if (!CFG.clientId || !CFG.scriptUrl) { jump.innerHTML = ''; main.innerHTML = '<p class="msg">' + esc(t('notSetUp')) + '</p>'; return; }
    if (S.state === 'not_shared') {
      jump.innerHTML = ''; $('#tabs').innerHTML = '';
      main.innerHTML = '<div class="msg card"><p><strong>' + esc(t('notShared').replace('{e}', S.blockedEmail)) + '</strong></p>' +
        '<p>' + esc(t('notSharedHint')) + '</p><div id="gbtn"></div>' +
        '<p><button type="button" class="btn" data-act="switch">' + esc(t('otherAccount')) + '</button></p></div>';
      renderButton();
      return;
    }
    if (!S.data) {
      jump.innerHTML = '';
      if (S.state === 'signin' || !signedIn()) {
        main.innerHTML = '<div class="msg card signin"><p><strong>' + esc(t('signIn')) + '</strong></p><p>' + esc(t('signInHint')) +
          '</p><div id="gbtn"></div></div>';
        renderButton();
      } else if (!online()) {
        main.innerHTML = '<p class="msg">' + esc(t('noCopy')) + '</p>';
      } else {
        main.innerHTML = '<p class="msg">' + esc(S.state === 'error' ? t('error') + ': ' + S.lastError : t('loading')) + '</p>';
      }
      return;
    }

    if (S.reorder && (!canReorder() || S.tab !== 'current')) S.reorder = false;
    $('#search').disabled = S.reorder;
    var html = '', chips = '', nCur = 0;
    (S.data.current || []).forEach(function (sec, i) {
      var items = shownItems(sec).filter(matches);
      if (!items.length) return;
      nCur += items.length;
      var id = 'sec-' + i;
      html += sectionHtml(id, sec.title, sectionIcon(sec.title), items, false, '', i);
      chips += '<a href="#' + id + '" class="chip">' + sectionIcon(sec.title) + ' ' + esc(sectionName(sec.title)) + '</a>';
    });
    var log = (S.data.log || []).filter(matches).map(function (it, i) { return { it: it, i: i, d: parseDate(it.done) }; });
    log.sort(function (a, b) {               // newest first; undated keep sheet order at the end
      if (a.d && b.d) return b.d - a.d || a.i - b.i;
      if (a.d) return -1; if (b.d) return 1; return a.i - b.i;
    });
    log = log.map(function (x) { return x.it; });
    $('#tabs').innerHTML = tabHtml('current', t('tabCurrent'), nCur) + tabHtml('log', t('tabLog'), log.length);
    if (S.tab === 'log') {
      html = log.length ? '<div class="section log" id="log"><ul>' +
        log.map(function (it) { return itemHtml(it, true); }).join('') + '</ul></div>' : '';
      chips = '';
    }
    if (!(S.tab === 'log' ? log.length : nCur)) html = '<p class="msg">' + esc(t('nothing')) + '</p>';
    if (S.tab === 'current' && canReorder() && nCur) {
      html = '<div class="tools' + (S.reorder ? ' on' : '') + '">' +
        (S.reorder ? '<span class="hint">' + esc(t('reorderHint')) + '</span>' : '') +
        '<button type="button" class="btn small' + (S.reorder ? ' primary' : '') + '" data-act="reorder">' +
        esc(S.reorder ? t('reorderDone') : '↕ ' + t('reorder')) + '</button></div>' + html;
    }
    if (S.state === 'signin') html = '<div class="banner"><span>' + esc(t('stale') + ' ' + fmtTime(S.lastSync)) + '</span><div id="gbtn"></div></div>' + html;
    main.innerHTML = html;
    jump.innerHTML = chips;
    jump.hidden = !chips;
    if (S.state === 'signin') renderButton();
  }

  function renderSync() {
    var b = $('#syncBtn'), txt, cls = 'pill';
    if (S.saving) { txt = t('saving'); cls += ' busy'; }
    else if (S.state === 'syncing') { txt = t('updating'); cls += ' busy'; }
    else if (!S.data) { txt = ''; }
    else if (!online()) { txt = t('offline') + ' ' + fmtTime(S.lastSync); cls += ' warn'; }
    else if (S.state === 'error') { txt = t('error') + ' · ' + ago(S.lastSync); cls += ' warn'; }
    else txt = t('updated') + ' ' + ago(S.lastSync);
    b.textContent = txt; b.className = cls; b.hidden = !txt;
  }

  function renderAccount() {
    var who = (S.session && S.session.email) || (S.token && S.token.email);
    var d = S.data || {};
    $('#acct').innerHTML = '<form method="dialog" class="sheet">' +
      (who ? '<p class="meta">' + esc(t('signedInAs')) + '</p><p><strong>' + esc(who) + '</strong></p>' : '') +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-act="refresh">' + esc(t('refresh')) + '</button>' +
      (d.sheetUrl ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(d.sheetUrl) + '">' + esc(t('openSheet')) + '</a>' : '') +
      (who ? '<button type="button" class="btn" data-act="signout">' + esc(t('signOut')) + '</button>' : '') +
      '<button type="button" class="btn" data-act="close">' + esc(t('close')) + '</button></div>' +
      '<p class="meta">' + esc(t('updated')) + ': ' + esc(S.lastSync ? fmtTime(S.lastSync) : t('never')) + ' · ' + esc(t('version')) + ' ' + VERSION + '</p></form>';
  }

  // ---------- Google sign-in ----------
  var gisInit = false;
  function gis() { return window.google && google.accounts && google.accounts.id; }
  function initGis() {
    if (gisInit || !gis() || !CFG.clientId) return !!gisInit;
    google.accounts.id.initialize({
      client_id: CFG.clientId, callback: onCredential, auto_select: true,
      cancel_on_tap_outside: false, use_fedcm_for_prompt: true, itp_support: true
    });
    gisInit = true;
    return true;
  }
  function renderButton() {
    var el = $('#gbtn'); if (!el || !initGis()) return;
    google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with',
      locale: S.lang === 'es' ? 'es' : 'en' });
  }
  function askSignIn() { if (initGis()) google.accounts.id.prompt(); }
  function tokenValid() { return !!S.token && S.token.exp * 1000 - 60000 > Date.now(); }
  function sessionValid() { return !!S.session && S.session.exp * 1000 - 60000 > Date.now(); }
  function signedIn() { return tokenValid() || sessionValid(); }
  function dropSession() { S.session = null; store('session', null); }
  function onCredential(resp) {
    var p = decodeJwt(resp && resp.credential);
    if (!p) return;
    S.token = { t: resp.credential, exp: p.exp, email: String(p.email || '').toLowerCase() };
    store('token', S.token);
    if (S.state === 'not_shared' || S.state === 'signin') S.state = 'idle';
    refresh();
  }
  window.__maGisReady = function () {
    initGis();
    if (!signedIn() && online()) askSignIn();
    render();
  };

  // ---------- loading ----------
  var inflight = null, refreshAfterSave = false;
  function refresh(force) {
    if (!CFG.scriptUrl) return null;
    if (S.saving) { refreshAfterSave = true; return null; }   // a refresh now could undo an order that isn't saved yet
    if (inflight) return force ? inflight.then(function () { return refresh(force); }) : inflight;
    if (!online()) { render(); return null; }
    if (!signedIn()) { S.state = 'signin'; render(); askSignIn(); return null; }
    S.state = 'syncing'; renderSync();
    // a fresh Google sign-in wins (it may be another account); otherwise use the long-lived session
    var useSession = !tokenValid();
    var url = CFG.scriptUrl + (CFG.scriptUrl.indexOf('?') >= 0 ? '&' : '?') +
      (useSession ? 'session=' + encodeURIComponent(S.session.t) : 'idToken=' + encodeURIComponent(S.token.t));
    var retry = false;
    inflight = fetch(url, { method: 'GET', redirect: 'follow', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          S.data = { current: res.current || [], log: res.log || [], translations: res.translations || [], sheetUrl: res.sheetUrl || '',
            canEdit: !!res.canEdit };
          S.lastSync = Date.now(); S.state = 'idle'; S.lastError = '';
          store('data', S.data); store('lastSync', S.lastSync);
          keepSession(res);
          buildTr();
          if (force) toast(t('updated'));
        } else if (res.code === 'not_shared') {
          S.state = 'not_shared'; S.blockedEmail = res.email || (S.token && S.token.email) || (S.session && S.session.email) || '';
          S.token = null; store('token', null); dropSession();
          S.data = null; S.lastSync = 0; store('data', null); store('lastSync', 0);   // access removed: drop the copy
          if (gis()) google.accounts.id.disableAutoSelect();
        } else if (res.code === 'signin') {
          if (useSession) { dropSession(); retry = tokenValid(); }
          else { S.token = null; store('token', null); }
          if (!retry && !sessionValid()) { S.state = 'signin'; askSignIn(); }
          else retry = true;
        } else { S.state = 'error'; S.lastError = res.error || 'error'; }
      })
      .catch(function (e) { S.state = online() ? 'error' : 'idle'; S.lastError = String(e && e.message || e); })
      .then(function () { inflight = null; if (retry) return refresh(force); render(); });
    return inflight;
  }

  function keepSession(res) {
    if (res.session && res.session.t) {   // renewed on every answer, so active phones stay signed in
      S.session = { t: res.session.t, exp: res.session.exp, email: String(res.session.email || '').toLowerCase() };
      store('session', S.session);
      S.token = null; store('token', null);   // no longer needed
    }
  }

  // ---------- reordering ----------
  // Each change is shown at once and saved in the background, one section at a time.
  // The script moves the real rows in the Current tab and answers with their new row numbers.
  var dirty = [];   // section indexes waiting to be saved
  function moveItem(si, from, to) {
    var sec = S.data.current[si]; if (!sec || from === to) return;
    var list = shownItems(sec);
    var it = list.splice(from, 1)[0]; list.splice(to, 0, it);
    sec.items = list;
    store('data', S.data);
    if (dirty.indexOf(si) < 0) dirty.push(si);
    render();
    saveNext();
  }
  function saveNext() {
    if (S.saving) return;
    if (!dirty.length) { if (refreshAfterSave) { refreshAfterSave = false; refresh(); } return; }
    if (!online()) { dirty = []; toast(t('needsOnline')); refresh(); return; }
    if (!signedIn()) { dirty = []; refresh(); return; }
    var si = dirty.shift(), sec = S.data.current[si], sent = sec.items.slice();
    var body = { action: 'reorder', title: sec.title, titleRow: sec.row || 0,
      order: sent.map(function (it) { return { row: it.row, eng: it.eng }; }) };
    if (tokenValid()) body.idToken = S.token.t; else body.session = S.session.t;
    S.saving = true; renderSync();
    var fail = null;
    fetch(CFG.scriptUrl, { method: 'POST', redirect: 'follow', cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res.ok) { fail = res.code === 'changed' ? t('orderChanged') : res.code === 'not_editor' ? t('notEditor') : t('saveFailed'); return; }
        keepSession(res);
        (res.rows || []).forEach(function (r, k) { if (sent[k]) sent[k].row = r; });   // the same objects, even if moved again since
        if (!dirty.length && res.current) {      // nothing else waiting: take the sheet's own view
          S.data.current = res.current; S.lastSync = Date.now(); store('lastSync', S.lastSync);
        }
        store('data', S.data);
        if (!dirty.length) toast(t('saved'));
      })
      .catch(function () { fail = t('saveFailed'); })
      .then(function () {
        S.saving = false;
        if (fail) { dirty = []; refreshAfterSave = false; toast(fail); refresh(); return; }   // show the sheet as it is now
        render(); saveNext();
      });
  }

  // Drag by the ☰ handle (pointer events, so it works with a finger on iPhone and a mouse alike).
  var drag = null;
  document.addEventListener('pointerdown', function (e) {
    var g = e.target.closest('.item.ord .grip'); if (!g) return;
    var li = g.closest('.item');
    e.preventDefault();
    drag = { li: li, ul: li.parentNode, y0: e.clientY, top0: li.offsetTop, from: Number(li.dataset.i), id: e.pointerId };
    try { g.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    li.classList.add('dragging');
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    var li = drag.li, grp = li.dataset.group, y = e.clientY;
    var prev = li.previousElementSibling, next = li.nextElementSibling;
    var mid = function (el) { var r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    if (prev && prev.dataset.group === grp && y < mid(prev)) drag.ul.insertBefore(li, prev);
    else if (next && next.dataset.group === grp && y > mid(next)) drag.ul.insertBefore(next, li);
    li.style.transform = 'translateY(' + (y - drag.y0 - (li.offsetTop - drag.top0)) + 'px)';
    if (y < 170) window.scrollBy(0, -8); else if (y > window.innerHeight - 50) window.scrollBy(0, 8);
  }, { passive: false });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    d.li.classList.remove('dragging'); d.li.style.transform = '';
    var to = Array.prototype.indexOf.call(d.ul.children, d.li);
    if (to >= 0 && d.li.isConnected && to !== d.from) moveItem(Number(d.li.dataset.s), d.from, to);   // list redrawn mid-drag: ignore
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  function signOut() {
    if (gis()) google.accounts.id.disableAutoSelect();
    S.token = null; S.session = null; S.data = null; S.lastSync = 0; S.state = 'signin';
    store('token', null); store('session', null); store('data', null); store('lastSync', 0);
    render();
  }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-lang]');
    if (b) { S.lang = b.dataset.lang; store('lang', S.lang); render(); return; }
    var tb = e.target.closest('[data-tab]');
    if (tb) { S.tab = tb.dataset.tab; store('tab', S.tab); render(); window.scrollTo(0, 0); return; }
    var a = e.target.closest('[data-act]'); if (!a) return;
    var act = a.dataset.act;
    if (act === 'reorder') {
      if (!S.reorder && !online()) { toast(t('needsOnline')); return; }
      S.reorder = !S.reorder;
      if (S.reorder) { S.query = ''; $('#search').value = ''; }
      render(); return;
    }
    if (act === 'switch') { signOut(); askSignIn(); }
    else if (act === 'refresh') { $('#acct').close(); refresh(true); }
    else if (act === 'signout') { $('#acct').close(); signOut(); }
    else if (act === 'close') $('#acct').close();
  });
  $('#acctBtn').addEventListener('click', function () { renderAccount(); $('#acct').showModal(); });
  $('#syncBtn').addEventListener('click', function () { refresh(true); });
  $('#search').addEventListener('input', function (e) { S.query = e.target.value.trim(); render(); });
  // remember collapsed sections (click on the summary, before the browser toggles it)
  document.addEventListener('click', function (e) {
    var sm = e.target.closest('details.section > summary'); if (!sm || S.query) return;
    var d = sm.parentNode, k = d.dataset.title; if (!k) return;
    if (d.open) S.closed[k] = true; else delete S.closed[k];
    store('closed', S.closed);
  });
  window.addEventListener('online', function () { refresh(); });
  window.addEventListener('offline', render);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && Date.now() - S.lastSync > 5 * 60000) refresh();
  });
  setInterval(renderSync, 30000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  // ---------- start ----------
  buildTr();
  render();
  if (signedIn()) refresh();
  else if (gis()) window.__maGisReady();

  window.__ma = { refresh: refresh, state: function () { return S; }, version: VERSION, saving: function () { return S.saving || dirty.length > 0; } };
})();

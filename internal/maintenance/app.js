/* Maintenance — view of the Maintenance Google Sheet, offline-capable.
 * Editors can also add, edit, reorder and complete Current items; every change is made in the sheet itself.
 * Built on the SuperValue app pattern: Apps Script endpoint + static web app + localStorage copy.
 * Access: one-tap Google sign-in; the script only answers people the sheet is shared with.
 * Signing in and talking to the sheet's script is done by the shared ../google-sheet/google-sheet.js. */
(function () {
  'use strict';

  var VERSION = '1.8.0';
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
      error: 'Could not update', recent: 'Recently Repaired', parts: 'needs parts', needsTr: 'needs translation', needsEn: 'needs English',
      added: 'added', done: 'done', items: 'items', nothing: 'No items match.', other: 'Other',
      tabCurrent: 'Current Items', tabLog: 'Log', version: 'Version',
      reorder: 'Reorder', reorderDone: 'Done', reorderHint: 'Drag ☰ to move an item. The new order is saved to the sheet.',
      drag: 'Drag to reorder', saving: 'Saving…', saved: 'Order saved to the sheet',
      saveFailed: 'Could not save the new order. Showing the sheet as it is.', orderChanged: 'The sheet was changed by someone else. Showing the latest list, try again.',
      notEditor: 'Only people who can edit the sheet can reorder.', needsOnline: 'Reordering needs internet.',
      add: 'Add', addTitle: 'New item', editTitle: 'Edit item', edit: 'Edit',
      fSection: 'Section', fEng: 'Description (English)', fSpa: 'Description (Spanish)', fSystem: 'System',
      fComponent: 'Component', fLoc: 'Location', fPeople: 'People', fParts: 'Needs parts',
      save: 'Save', cancel: 'Cancel', itemAdded: 'Added to the sheet', itemSaved: 'Saved to the sheet',
      needEng: 'Write a description in English or Spanish.', editOnline: 'Adding and editing need internet.',
      itemChanged: 'Someone else changed this item in the sheet meanwhile. Their changes are now in the form too. Check it and save again.',
      itemGone: 'This item was changed or removed in the sheet. Close this and open the item again.', secChanged: 'The sheet was changed by someone else. Check the section and save again.',
      notEditorEdit: 'Only people who can edit the sheet can add or edit items.', editFailed: 'Could not save. Try again.',
      complete: 'Completed or progress', doneBtn: 'Completed', doneTitle: 'Mark as completed', doneOn: 'Completed on',
      doneHint: 'Today, unless you pick another day.', doneBad: 'Pick today or an earlier day.', itemDone: 'Completed · moved to the Log',
      doneChanged: 'Someone else changed this item in the sheet meanwhile. The list is updated: check it and tap Completed again.',
      notEditorDone: 'Only people who can edit the sheet can mark items completed.', doneOnline: 'Marking items completed needs internet.',
      optDone: 'Completed', optProgress: 'Progress made', progressTitle: 'Log progress', progressOn: 'Worked on',
      progressNote: 'What was done (optional)', progressBtn: 'Log progress', progressHint: 'The item stays in its list. An entry goes into the Log.',
      itemProgress: 'Progress added to the Log'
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
      error: 'No se pudo actualizar', recent: 'Reparaciones recientes', parts: 'faltan piezas', needsTr: 'falta traducción', needsEn: 'falta inglés',
      added: 'agregado', done: 'hecho', items: 'artículos', nothing: 'Ningún artículo coincide.', other: 'Otros',
      tabCurrent: 'Artículos actuales', tabLog: 'Registro', version: 'Versión',
      reorder: 'Reordenar', reorderDone: 'Listo', reorderHint: 'Arrastre ☰ para mover un artículo. El nuevo orden se guarda en la hoja.',
      drag: 'Arrastre para reordenar', saving: 'Guardando…', saved: 'Orden guardado en la hoja',
      saveFailed: 'No se pudo guardar el nuevo orden. Se muestra la hoja como está.', orderChanged: 'Otra persona cambió la hoja. Se muestra la lista actualizada, intente de nuevo.',
      notEditor: 'Solo quienes pueden editar la hoja pueden reordenar.', needsOnline: 'Para reordenar se necesita internet.',
      add: 'Agregar', addTitle: 'Nuevo artículo', editTitle: 'Editar artículo', edit: 'Editar',
      fSection: 'Sección', fEng: 'Descripción (inglés)', fSpa: 'Descripción (español)', fSystem: 'Sistema',
      fComponent: 'Componente', fLoc: 'Ubicación', fPeople: 'Personas', fParts: 'Faltan piezas',
      save: 'Guardar', cancel: 'Cancelar', itemAdded: 'Agregado a la hoja', itemSaved: 'Guardado en la hoja',
      needEng: 'Escriba una descripción en inglés o en español.', editOnline: 'Para agregar o editar se necesita internet.',
      itemChanged: 'Otra persona cambió este artículo en la hoja. Sus cambios ya están en el formulario. Revíselo y guarde de nuevo.',
      itemGone: 'Este artículo se cambió o se quitó en la hoja. Cierre esto y abra el artículo de nuevo.', secChanged: 'Otra persona cambió la hoja. Revise la sección y guarde de nuevo.',
      notEditorEdit: 'Solo quienes pueden editar la hoja pueden agregar o editar artículos.', editFailed: 'No se pudo guardar. Intente de nuevo.',
      complete: 'Completado o avance', doneBtn: 'Completado', doneTitle: 'Marcar como completado', doneOn: 'Completado el',
      doneHint: 'Hoy, salvo que elija otro día.', doneBad: 'Elija hoy o un día anterior.', itemDone: 'Completado · pasado al registro',
      doneChanged: 'Otra persona cambió este artículo en la hoja. La lista está actualizada: revísela y toque Completado otra vez.',
      notEditorDone: 'Solo quienes pueden editar la hoja pueden marcar artículos como completados.', doneOnline: 'Para marcar como completado se necesita internet.',
      optDone: 'Completado', optProgress: 'Hubo avance', progressTitle: 'Registrar avance', progressOn: 'Trabajado el',
      progressNote: 'Qué se hizo (opcional)', progressBtn: 'Registrar avance', progressHint: 'El artículo sigue en su lista. Se agrega una entrada al registro.',
      itemProgress: 'Avance agregado al registro'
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
  /** A Date -> 'yyyy-mm-dd' in this phone's time zone (what <input type=date> uses). */
  function isoDay(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fmtDate(s) {
    var d = parseDate(s); if (!d) return s;
    var opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(S.lang === 'es' ? 'es' : 'en', opts);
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
  /** Description: Desc-SPA, then a whole-sentence match in Translations, else null (needs translation).
   *  In English: Desc-ENG, else null (a Spanish-only item). */
  function trDesc(it) {
    if (S.lang !== 'es') return it.eng || null;
    if (it.spa) return it.spa;
    return (it.eng && TR[String(it.eng).toLowerCase()]) || null;
  }
  /** Text to show, never blank: this language's description, else the one the item has. */
  function descOf(it) { return trDesc(it) || it.eng || it.spa || ''; }
  /** What names an item besides its row (as the script's maKey_): Desc-ENG, else Desc-SPA. */
  function itemKey(it) { return it && it.eng ? 'en:' + it.eng : 'es:' + ((it && it.spa) || ''); }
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

  function itemHtml(it, isLog, ord, ed) {
    var desc = trDesc(it), missing = desc === null;
    if (missing) desc = descOf(it);
    var mark = !missing ? '' : it.eng ? 'EN · ' + t('needsTr') : 'ES · ' + t('needsEn');   // the language shown instead
    var meta = [];
    var what = [trWord(it.system), trWord(it.component)].filter(Boolean).join(' · ');
    if (what) meta.push('<span class="what">' + esc(what) + '</span>');
    if (it.loc) meta.push('<span class="loc">📍 ' + esc(trWord(it.loc)) + '</span>');
    if (it.people) meta.push('<span class="ppl">👤 ' + esc(it.people) + '</span>');
    if (isLog && it.done) meta.push('<span class="date">✓ ' + esc(fmtDate(it.done)) + '</span>');
    else if (it.added) meta.push('<span class="date">' + esc(t('added')) + ' ' + esc(fmtDate(it.added)) + '</span>');
    var tags = '';
    if (it.parts && !isLog) tags += '<span class="tag parts">⏳ ' + esc(t('parts')) + '</span>';
    if (missing) tags += '<span class="tag tr" title="' + esc(mark) + '">' + esc(mark) + '</span>';
    var body = '<div class="desc">' + esc(desc) + '</div>' +
      (tags ? '<div class="tags">' + tags + '</div>' : '') +
      (meta.length ? '<div class="meta">' + meta.join('') + '</div>' : '');
    if (!ord && ed !== undefined) {   // editors: ✓ marks the item completed, a pencil opens its form
      var at = '" data-s="' + ed + '" data-row="' + it.row + '" aria-label="';
      return '<li class="item ed' + (missing ? ' untranslated' : '') + '"><div class="body">' + body + '</div><div class="ctl">' +
        '<button type="button" class="pen ok" data-act="done' + at + esc(t('complete')) + '" title="' + esc(t('complete')) + '">✓</button>' +
        '<button type="button" class="pen" data-act="edit' + at + esc(t('edit')) + '" title="' + esc(t('edit')) + '">✎</button></div></li>';
    }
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
        if (!ord) return itemHtml(it, isLog, null, !isLog && canEdit() && it.row > 0 ? secIdx : undefined);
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

  /** Adding and editing need the script to say this person can edit the sheet. */
  function canEdit() { return !!(S.data && S.data.canEdit); }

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
    if (S.tab === 'current' && canEdit()) {
      html = '<div class="tools' + (S.reorder ? ' on' : '') + '">' +
        (S.reorder ? '<span class="hint">' + esc(t('reorderHint')) + '</span>'
          : '<button type="button" class="btn small" data-act="add">+ ' + esc(t('add')) + '</button>') +
        (canReorder() && nCur ? '<button type="button" class="btn small' + (S.reorder ? ' primary' : '') + '" data-act="reorder">' +
          esc(S.reorder ? t('reorderDone') : '↕ ' + t('reorder')) + '</button>' : '') + '</div>' + html;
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
    var who = sheet.email();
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

  // ---------- Google sign-in and the sheet's script (shared module) ----------
  var sheet = GoogleSheet.connect({
    clientId: CFG.clientId, scriptUrl: CFG.scriptUrl, storagePrefix: 'ma.',
    onSignIn: function () {
      if (S.state === 'not_shared' || S.state === 'signin') S.state = 'idle';
      refresh();
    },
    onReady: function () {
      if (!sheet.signedIn() && online()) sheet.signIn();
      render();
    }
  });
  function signedIn() { return sheet.signedIn(); }
  function renderButton() { sheet.renderButton($('#gbtn'), { lang: S.lang }); }

  // ---------- loading ----------
  var inflight = null, refreshAfterSave = false;
  function refresh(force) {
    if (!CFG.scriptUrl) return null;
    if (S.saving) { refreshAfterSave = true; return null; }   // a refresh now could undo an order that isn't saved yet
    if (inflight) return force ? inflight.then(function () { return refresh(force); }) : inflight;
    if (!online()) { render(); return null; }
    if (!signedIn()) { S.state = 'signin'; render(); sheet.signIn(); return null; }
    S.state = 'syncing'; renderSync();
    inflight = sheet.read()
      .then(function (res) {
        if (res.ok) {
          S.data = { current: res.current || [], log: res.log || [], translations: res.translations || [], sheetUrl: res.sheetUrl || '',
            canEdit: !!res.canEdit };
          S.lastSync = Date.now(); S.state = 'idle'; S.lastError = '';
          store('data', S.data); store('lastSync', S.lastSync);
          buildTr();
          if (force) toast(t('updated'));
        } else if (res.code === 'not_shared') {
          S.state = 'not_shared'; S.blockedEmail = res.email || '';
          S.data = null; S.lastSync = 0; store('data', null); store('lastSync', 0);   // access removed: drop the copy
        } else if (res.code === 'signin') {
          S.state = 'signin'; sheet.signIn();
        } else { S.state = 'error'; S.lastError = res.error || 'error'; }
      })
      .catch(function (e) { S.state = online() ? 'error' : 'idle'; S.lastError = String(e && e.message || e); })
      .then(function () { inflight = null; render(); });
    return inflight;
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
      order: sent.map(function (it) { return { row: it.row, eng: it.eng || '', spa: it.spa || '' }; }) };
    S.saving = true; renderSync();
    var fail = null;
    sheet.write(body)
      .then(function (res) {
        if (!res.ok) { fail = res.code === 'changed' ? t('orderChanged') : res.code === 'not_editor' ? t('notEditor') : t('saveFailed'); return; }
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

  // ---------- adding and editing ----------
  // The form saves straight to the sheet and the list is then taken from the script's answer.
  // An edit carries the item as the app last saw it, so the script can refuse it if the sheet changed meanwhile.
  var E = null;   // open form: { si, row, was, title }   (row 0 = a new item)
  var dlg = document.createElement('dialog'); dlg.id = 'edit'; document.body.appendChild(dlg);
  var FIELDS = ['eng', 'spa', 'system', 'component', 'loc', 'people'];

  function findItem(row, key) {   // in the latest data: same row and description (itemKey), else the only item with it
    var all = [], hit = null;
    ((S.data && S.data.current) || []).forEach(function (sec, si) { sec.items.forEach(function (it) { all.push({ si: si, it: it }); }); });
    all.forEach(function (x) { if (!hit && x.it.row === row && itemKey(x.it) === key) hit = x; });
    if (!hit) { var same = all.filter(function (x) { return itemKey(x.it) === key; }); if (same.length === 1) hit = same[0]; }
    return hit;
  }
  function suggestions(f) {       // values already used in the sheet, for the System/Component/Location/People boxes
    var seen = {}, out = [];
    ((S.data.current || []).reduce(function (a, s) { return a.concat(s.items); }, [])).concat(S.data.log || []).forEach(function (it) {
      var v = it[f]; if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = 1; out.push(v); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b); });
  }
  function field(name, label, val, list) {
    return '<label>' + esc(label) + '<input name="' + name + '" value="' + esc(val) + '" autocomplete="off"' +
      (list ? ' list="dl-' + name + '"' : '') + '></label>';
  }
  function openEditor(si, row) {
    if (!online()) { toast(t('editOnline')); return; }
    var it = {}, secs = S.data.current || [];
    if (row) { var sec = secs[si]; it = sec && sec.items.filter(function (x) { return x.row === row; })[0]; if (!it) return; }
    else {   // a new item goes to the section used last time, else "Current Items", else the first
      var last = load('addSec', 'Current Items'), pick = -1;
      secs.forEach(function (s, i) { if (pick < 0 && s.title === last) pick = i; });
      if (pick < 0) secs.forEach(function (s, i) { if (pick < 0 && /^current items$/i.test(s.title)) pick = i; });
      si = Math.max(0, pick);
    }
    E = { mode: 'edit', si: si, row: row || 0, was: row ? JSON.parse(JSON.stringify(it)) : null };
    var opts = secs.map(function (s, i) {
      return '<option value="' + i + '"' + (i === si ? ' selected' : '') + '>' + esc(sectionName(s.title)) + '</option>'; }).join('');
    var lists = ['system', 'component', 'loc', 'people'].map(function (f) {
      return '<datalist id="dl-' + f + '">' + suggestions(f).map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
    }).join('');
    dlg.innerHTML = '<form class="sheet editf" novalidate>' +
      '<h2>' + esc(t(row ? 'editTitle' : 'addTitle')) + '</h2>' +
      (row ? '' : '<label>' + esc(t('fSection')) + '<select name="sec">' + opts + '</select></label>') +
      '<label>' + esc(t('fEng')) + '<textarea name="eng" rows="2">' + esc(it.eng || '') + '</textarea></label>' +
      '<label>' + esc(t('fSpa')) + '<textarea name="spa" rows="2">' + esc(it.spa || '') + '</textarea></label>' +
      '<div class="two">' + field('system', t('fSystem'), it.system || '', 1) + field('component', t('fComponent'), it.component || '', 1) + '</div>' +
      '<div class="two">' + field('loc', t('fLoc'), it.loc || '', 1) + field('people', t('fPeople'), it.people || '', 1) + '</div>' +
      '<label class="chk"><input type="checkbox" name="parts"' + (it.parts ? ' checked' : '') + '> ' + esc(t('fParts')) + '</label>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary">' + esc(t('save')) + '</button></div>' + lists + '</form>';
    dlg.showModal();
    if (!row) dlg.querySelector(S.lang === 'es' ? '[name=spa]' : '[name=eng]').focus();   // either one is enough
  }
  /** The ✓ form: Completed (the item moves to the Log) or Progress made (it stays, an entry goes to the Log).
   *  The day is today unless another one is picked. */
  function openDone(si, row) {
    if (!online()) { toast(t('doneOnline')); return; }
    var sec = (S.data.current || [])[si], it = sec && sec.items.filter(function (x) { return x.row === row; })[0];
    if (!it) return;
    var today = isoDay(new Date()), desc = descOf(it);
    E = { mode: 'done', si: si, row: row, was: JSON.parse(JSON.stringify(it)) };
    dlg.innerHTML = '<form class="sheet editf donef" novalidate>' +
      '<h2></h2>' +
      '<p class="what">' + esc(desc) + '</p>' +
      '<div class="seg" role="radiogroup">' +
      '<label><input type="radio" name="kind" value="done" checked> ' + esc(t('optDone')) + '</label>' +
      '<label><input type="radio" name="kind" value="progress"> ' + esc(t('optProgress')) + '</label></div>' +
      '<label><span class="dayl"></span><input type="date" name="date" value="' + today + '" max="' + today + '" required></label>' +
      '<p class="hint">' + esc(t('doneHint')) + '</p>' +
      '<label class="pnote" hidden>' + esc(t('progressNote')) + '<textarea name="note" rows="2" maxlength="500"></textarea></label>' +
      '<p class="hint phint" hidden>' + esc(t('progressHint')) + '</p>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary"></button></div></form>';
    doneKind();
    dlg.showModal();
    dlg.querySelector('[type=submit]').focus();   // one tap for today; the date box is there to pick another day
  }
  /** Shows the form for the chosen kind: Completed or Progress made. */
  function doneKind() {
    var f = dlg.querySelector('.donef'); if (!f) return;
    var p = f.kind.value === 'progress';
    f.querySelector('h2').textContent = t(p ? 'progressTitle' : 'doneTitle');
    f.querySelector('.dayl').textContent = t(p ? 'progressOn' : 'doneOn');
    f.querySelector('.pnote').hidden = !p; f.querySelector('.phint').hidden = !p;
    f.querySelector('[type=submit]').textContent = p ? '↻ ' + t('progressBtn') : '✓ ' + t('doneBtn');
  }
  function formError(msg) { var p = dlg.querySelector('.err'); if (p) { p.textContent = msg || ''; p.hidden = !msg; } }
  function closeEditor() { E = null; if (dlg.open) dlg.close(); }

  dlg.addEventListener('close', function () { E = null; });
  dlg.addEventListener('input', function (e) {
    if ((e.target.name === 'eng' || e.target.name === 'spa') && e.target.value.trim()) formError('');
    if (e.target.name === 'date') formError(okDay(e.target.value) ? '' : t('doneBad'));
  });
  dlg.addEventListener('change', function (e) { if (e.target.name === 'kind') { doneKind(); formError(''); } });
  function okDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= isoDay(new Date()); }

  function submitDone(f) {
    var date = f.date.value;
    if (!okDay(date)) { formError(t('doneBad')); f.date.focus(); return; }
    if (!online()) { formError(t('doneOnline')); return; }
    if (!signedIn()) { formError(t('editFailed')); refresh(); return; }
    if (S.saving || dirty.length) { setTimeout(function () { f.requestSubmit(); }, 300); return; }   // a new order is still being saved
    var prog = f.kind.value === 'progress';
    var body = prog ? { action: 'progress', row: E.row, was: E.was, date: date, note: f.note.value.trim() }
      : { action: 'complete', row: E.row, was: E.was, date: date };
    var btn = f.querySelector('[type=submit]'), label = btn.textContent; btn.disabled = true; btn.textContent = t('saving');
    formError('');
    S.saving = true; renderSync();
    var res = null;
    sheet.write(body)
      .then(function (r) { res = r; }, function () { res = null; })
      .then(function () {
        S.saving = false;
        if (btn.isConnected) { btn.disabled = false; btn.textContent = label; }
        if (res && res.ok) {
          S.data.current = res.current || S.data.current; S.data.log = res.log || S.data.log; S.lastSync = Date.now();
          store('data', S.data); store('lastSync', S.lastSync);
          closeEditor(); toast(t(prog ? 'itemProgress' : 'itemDone'));
          render(); saveNext();
          return;
        }
        if (!res || res.code !== 'changed') {
          formError(res && res.code === 'not_editor' ? t('notEditorDone') : t('editFailed'));
          saveNext(); return;
        }
        // the sheet changed meanwhile: show the latest list; if the item is still there, let them check it and try again
        refreshAfterSave = false;
        Promise.resolve(refresh(true)).then(function () {
          if (!E) return;
          var hit = res.gone ? null : findItem(E.row, itemKey(E.was));
          if (!hit) { formError(t('itemGone')); btn.disabled = true; return; }
          E.row = hit.it.row; E.si = hit.si; E.was = JSON.parse(JSON.stringify(hit.it));
          var w = dlg.querySelector('.what'); if (w) w.textContent = descOf(hit.it);
          formError(t('doneChanged'));
        });
      });
  }

  dlg.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!E) return;
    if (E.mode === 'done') { submitDone(e.target); return; }
    var f = e.target, item = { parts: f.parts.checked };
    FIELDS.forEach(function (k) { item[k] = f[k].value.trim(); });
    if (!item.eng && !item.spa) { formError(t('needEng')); f.eng.focus(); return; }   // either language is enough
    if (!online()) { formError(t('editOnline')); return; }
    if (!signedIn()) { formError(t('editFailed')); refresh(); return; }
    if (S.saving || dirty.length) { setTimeout(function () { f.requestSubmit(); }, 300); return; }   // a new order is still being saved
    var body;
    if (E.row) body = { action: 'edit', row: E.row, was: E.was, item: item };
    else {
      var sec = S.data.current[Number(f.sec.value)];
      body = { action: 'add', title: sec.title, titleRow: sec.row || 0, item: item };
      store('addSec', sec.title);
    }
    var btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = t('saving');
    formError('');
    S.saving = true; renderSync();
    var res = null;
    sheet.write(body)
      .then(function (r) { res = r; }, function () { res = null; })
      .then(function () {
        S.saving = false;
        if (btn.isConnected) { btn.disabled = false; btn.textContent = t('save'); }
        if (res && res.ok) {
          S.data.current = res.current || S.data.current; S.lastSync = Date.now();
          store('data', S.data); store('lastSync', S.lastSync);
          closeEditor(); toast(t(body.action === 'add' ? 'itemAdded' : 'itemSaved'));
          render(); saveNext();
          return;
        }
        if (!res || res.code !== 'changed') {
          formError(res && res.code === 'not_editor' ? t('notEditorEdit') : t('editFailed'));
          saveNext(); return;
        }
        // the sheet changed meanwhile: show the latest list, keep what was typed
        refreshAfterSave = false;
        Promise.resolve(refresh(true)).then(function () {
          if (!E) return;
          if (body.action === 'add') { formError(t('secChanged')); return; }
          var hit = res.gone ? null : findItem(E.row, itemKey(E.was));
          if (!hit) hit = findItem(E.row, itemKey(item));   // e.g. someone typed the same change
          if (!hit) { formError(t('itemGone')); btn.disabled = true; return; }
          // fields this person didn't touch take the sheet's new values; their own changes stay
          var now = hit.it;
          FIELDS.forEach(function (k) { if (f[k].value.trim() === (E.was[k] || '')) f[k].value = now[k] || ''; });
          if (f.parts.checked === !!E.was.parts) f.parts.checked = !!now.parts;
          E.row = now.row; E.si = hit.si; E.was = JSON.parse(JSON.stringify(now));
          formError(t('itemChanged'));
        });
      });
  });

  function signOut() {
    sheet.signOut();
    S.data = null; S.lastSync = 0; S.state = 'signin';
    store('data', null); store('lastSync', 0);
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
    if (act === 'add') { openEditor(null, 0); return; }
    if (act === 'edit') { openEditor(Number(a.dataset.s), Number(a.dataset.row)); return; }
    if (act === 'done') { openDone(Number(a.dataset.s), Number(a.dataset.row)); return; }
    if (act === 'edit-cancel') { closeEditor(); return; }
    if (act === 'switch') { signOut(); sheet.signIn(); }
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

  window.__ma = { refresh: refresh, state: function () { return S; }, version: VERSION, saving: function () { return S.saving || dirty.length > 0; } };
})();

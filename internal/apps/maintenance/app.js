/* Maintenance — view of the Maintenance Google Sheet, offline-capable.
 * Editors can also add, edit, reorder, complete and delete Current items, and add and edit Log entries, with or without internet: each change is saved on
 * the phone first (the shared outbox, ../google-sheet/offline-sync.js) and made in the sheet when there is signal.
 * A change the sheet refuses (someone changed that item in the sheet meanwhile) waits in a review list for the user.
 * Access: one-tap Google sign-in; the script only answers people the sheet is shared with.
 * Signing in and talking to the sheet's script is done by the shared ../google-sheet/google-sheet.js. */
(function () {
  'use strict';

  var VERSION = '1.12.1';
  var CFG = window.MA_CONFIG || {};

  // ---------- text ----------
  var T = {
    en: {
      title: 'Maintenance', search: 'Search…', signIn: 'Sign in to see the maintenance list',
      signInHint: 'Use the Google account the Maintenance sheet is shared with.',
      notShared: 'The Maintenance sheet is not shared with {e}.',
      notSharedHint: 'Ask Andrew to share the sheet with this account, or sign in with another one.',
      otherAccount: 'Use another account', signOut: 'Sign out', refresh: 'Refresh now', saveRefresh: 'Save and refresh now',
      openSheet: 'Open the sheet', signedInAs: 'Signed in as', close: 'Close',
      updating: 'Updating…', updated: 'Updated', offline: 'Offline · copy from', stale: 'Sign in to update · copy from',
      never: 'not yet', loading: 'Loading…', noCopy: 'No internet and no saved copy yet. Open the app once with internet.',
      notSetUp: 'The app is not set up yet. See SETUP.md in internal/apps/maintenance.',
      error: 'Could not update', recent: 'Recently Repaired', parts: 'needs parts', needsTr: 'needs translation', needsEn: 'needs English',
      added: 'added', done: 'done', items: 'items', nothing: 'No items match.', other: 'Other',
      tabCurrent: 'Current Items', tabLog: 'Log', version: 'Version',
      reorder: 'Reorder', reorderDone: 'Done', reorderHint: 'Drag ☰ to move an item. The new order is saved to the sheet.',
      drag: 'Drag to reorder', saving: 'Saving…', saved: 'New order saved',
      notEditor: 'You can view the sheet but not edit it. Changes not saved yet were dropped.',
      add: 'Add', addTitle: 'New item', editTitle: 'Edit item', edit: 'Edit',
      fSection: 'Section', fEng: 'Description (English)', fSpa: 'Description (Spanish)', fSystem: 'System',
      fComponent: 'Component', fLoc: 'Location', fPeople: 'People', fParts: 'Needs parts',
      save: 'Save', cancel: 'Cancel', itemAdded: 'Added', itemSaved: 'Saved',
      needEng: 'Write a description in English or Spanish.', itemGoneForm: 'This item is no longer in the list. Close this and open it again.',
      complete: 'Completed or progress', doneBtn: 'Completed', doneTitle: 'Mark as completed', doneOn: 'Completed on',
      doneHint: 'Today, unless you pick another day.', doneBy: 'Done by', doneByHint: 'Who did the work. Starts as the people on the item; change it if someone else did it.', doneBad: 'Pick today or an earlier day.', itemDone: 'Completed · moved to the Log',
      optDone: 'Completed', optProgress: 'Progress made', progressTitle: 'Log progress', progressOn: 'Worked on',
      progressNote: 'What was done (optional)', progressBtn: 'Log progress', progressHint: 'The item stays in its list. An entry goes into the Log.',
      itemProgress: 'Progress added to the Log',
      onPhone: ' · saved on this phone until there is internet', waiting: 'waiting', couldNotSave: 'Could not save',
      pendingN: '{n} change(s) waiting to be saved to the sheet', unsent: 'Not in the sheet yet',
      signOutLose: '{n} change(s) are not in the sheet yet and will be lost. Sign out anyway?',
      outdated: 'The sheet script needs updating (deploy gas/ again)',
      rvBanner: '{n} change(s) not made: the sheet was changed meanwhile.', rvOpen: 'Review', rvToast: 'Changes need your review',
      rvTitle: 'Changes to review', rvHint: 'The sheet was changed while these were waiting on this phone, so they were not made. Choose what to do with each.',
      rvAdd: 'New item', rvEdit: 'Edit', rvDone: 'Completed', rvProgress: 'Progress', rvReorder: 'New order of',
      rvChanged: 'Someone changed this item in the sheet meanwhile.', rvGone: 'This item is no longer in the sheet.',
      rvSecChanged: 'The section was changed in the sheet meanwhile.', rvNow: 'The sheet has now:', rvWas: 'Was:', rvYours: 'Yours:',
      rvApply: 'Apply my change to it', rvKeep: 'Keep the sheet\'s', rvAnyway: 'Do it anyway', rvRetry: 'Try again', rvDrop: 'Discard',
      del: 'Delete item', delConfirm: 'Delete this item? It is removed from the list and does not go to the Log.', itemDeleted: 'Deleted',
      logEditTitle: 'Edit Log entry', fDone: 'Completed on', rvDelete: 'Delete', rvLogEdit: 'Log entry edit',
      logAdd: 'Add new item', logAddTitle: 'Log work done', logAddHint: 'For work that was never on the Current list. It goes straight into the Log.',
      itemLogged: 'Added to the Log', rvLogAdd: 'New Log entry'
    },
    es: {
      title: 'Mantenimiento', search: 'Buscar…', signIn: 'Inicie sesión para ver la lista de mantenimiento',
      signInHint: 'Use la cuenta de Google con la que se compartió la hoja de mantenimiento.',
      notShared: 'La hoja de mantenimiento no está compartida con {e}.',
      notSharedHint: 'Pídale a Andrew que comparta la hoja con esta cuenta, o inicie sesión con otra.',
      otherAccount: 'Usar otra cuenta', signOut: 'Cerrar sesión', refresh: 'Actualizar ahora', saveRefresh: 'Guardar y actualizar ahora',
      openSheet: 'Abrir la hoja', signedInAs: 'Sesión iniciada como', close: 'Cerrar',
      updating: 'Actualizando…', updated: 'Actualizado', offline: 'Sin conexión · copia del', stale: 'Inicie sesión para actualizar · copia del',
      never: 'todavía no', loading: 'Cargando…', noCopy: 'Sin internet y sin copia guardada. Abra la app una vez con internet.',
      notSetUp: 'La app todavía no está configurada. Vea SETUP.md en internal/apps/maintenance.',
      error: 'No se pudo actualizar', recent: 'Reparaciones recientes', parts: 'faltan piezas', needsTr: 'falta traducción', needsEn: 'falta inglés',
      added: 'agregado', done: 'hecho', items: 'artículos', nothing: 'Ningún artículo coincide.', other: 'Otros',
      tabCurrent: 'Artículos actuales', tabLog: 'Registro', version: 'Versión',
      reorder: 'Reordenar', reorderDone: 'Listo', reorderHint: 'Arrastre ☰ para mover un artículo. El nuevo orden se guarda en la hoja.',
      drag: 'Arrastre para reordenar', saving: 'Guardando…', saved: 'Nuevo orden guardado',
      notEditor: 'Puede ver la hoja pero no cambiarla. Se descartaron los cambios sin guardar.',
      add: 'Agregar', addTitle: 'Nuevo artículo', editTitle: 'Editar artículo', edit: 'Editar',
      fSection: 'Sección', fEng: 'Descripción (inglés)', fSpa: 'Descripción (español)', fSystem: 'Sistema',
      fComponent: 'Componente', fLoc: 'Ubicación', fPeople: 'Personas', fParts: 'Faltan piezas',
      save: 'Guardar', cancel: 'Cancelar', itemAdded: 'Agregado', itemSaved: 'Guardado',
      needEng: 'Escriba una descripción en inglés o en español.', itemGoneForm: 'Este artículo ya no está en la lista. Cierre esto y ábralo de nuevo.',
      complete: 'Completado o avance', doneBtn: 'Completado', doneTitle: 'Marcar como completado', doneOn: 'Completado el',
      doneHint: 'Hoy, salvo que elija otro día.', doneBy: 'Hecho por', doneByHint: 'Quién hizo el trabajo. Empieza con las personas del artículo; cámbielo si lo hizo otra persona.', doneBad: 'Elija hoy o un día anterior.', itemDone: 'Completado · pasado al registro',
      optDone: 'Completado', optProgress: 'Hubo avance', progressTitle: 'Registrar avance', progressOn: 'Trabajado el',
      progressNote: 'Qué se hizo (opcional)', progressBtn: 'Registrar avance', progressHint: 'El artículo sigue en su lista. Se agrega una entrada al registro.',
      itemProgress: 'Avance agregado al registro',
      onPhone: ' · guardado en este teléfono hasta que haya internet', waiting: 'pendientes', couldNotSave: 'No se pudo guardar',
      pendingN: '{n} cambio(s) por guardar en la hoja', unsent: 'Todavía no está en la hoja',
      signOutLose: '{n} cambio(s) todavía no están en la hoja y se perderán. ¿Cerrar sesión igual?',
      outdated: 'Hay que actualizar el script de la hoja (volver a desplegar gas/)',
      rvBanner: '{n} cambio(s) sin hacer: la hoja cambió mientras tanto.', rvOpen: 'Revisar', rvToast: 'Hay cambios para revisar',
      rvTitle: 'Cambios para revisar', rvHint: 'La hoja cambió mientras estos esperaban en este teléfono, así que no se hicieron. Elija qué hacer con cada uno.',
      rvAdd: 'Nuevo artículo', rvEdit: 'Edición', rvDone: 'Completado', rvProgress: 'Avance', rvReorder: 'Nuevo orden de',
      rvChanged: 'Otra persona cambió este artículo en la hoja mientras tanto.', rvGone: 'Este artículo ya no está en la hoja.',
      rvSecChanged: 'La sección cambió en la hoja mientras tanto.', rvNow: 'La hoja tiene ahora:', rvWas: 'Antes:', rvYours: 'Suyo:',
      rvApply: 'Aplicar mi cambio', rvKeep: 'Dejar el de la hoja', rvAnyway: 'Hacerlo igual', rvRetry: 'Intentar de nuevo', rvDrop: 'Descartar',
      del: 'Eliminar artículo', delConfirm: '¿Eliminar este artículo? Se quita de la lista y no pasa al registro.', itemDeleted: 'Eliminado',
      logEditTitle: 'Editar entrada del registro', fDone: 'Completado el', rvDelete: 'Eliminación', rvLogEdit: 'Edición del registro',
      logAdd: 'Agregar artículo', logAddTitle: 'Registrar trabajo hecho', logAddHint: 'Para trabajo que nunca estuvo en la lista actual. Va directo al registro.',
      itemLogged: 'Agregado al registro', rvLogAdd: 'Nueva entrada del registro'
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
    lang: urlLang === 'es' || urlLang === 'en' ? urlLang
      : load('lang', (navigator.language || 'en').slice(0, 2) === 'es' ? 'es' : 'en'),
    closed: load('closed', {}),        // section title -> collapsed
    tab: load('tab', 'current') === 'log' ? 'log' : 'current',   // current | log
    state: 'idle',                     // idle | signin | not_shared | error
    blockedEmail: '', query: '',
    reorder: false                     // Current tab shows drag handles
  };
  store('lang', S.lang);

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function t(k) { return (T[S.lang] && T[S.lang][k]) || T.en[k] || k; }
  function tn(k, n) { return t(k).replace('{n}', n); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function online() { return navigator.onLine !== false; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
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

  // ---------- the list: the sheet's copy with this phone's unsent changes on top ----------
  var FIELDS = ['eng', 'spa', 'system', 'component', 'loc', 'people'];
  /** An item's editable values, as the script's maCleanItem_ compares them. */
  function itemOf(it) {
    var o = { parts: !!(it && it.parts) };
    FIELDS.forEach(function (f) { o[f] = (it && it[f]) || ''; });
    return o;
  }
  var LOG_FIELDS = FIELDS.concat('done');
  /** A Log entry's editable values, as the script's maCleanLog_ compares them. */
  function logOf(it) { var o = {}; LOG_FIELDS.forEach(function (f) { o[f] = (it && it[f]) || ''; }); return o; }
  /** 'yyyy-mm-dd' -> 'MM/dd/yy', the way the script writes Date-Comp (so a later change compares equal). */
  function sheetDate(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[2] + '/' + m[3] + '/' + m[1].slice(2) : ''; }
  /** In log, the sheet entry a logEdit means: same row and description, else the only one with that description. */
  function findLog(log, row, was) {
    var key = itemKey(was), rows = log.filter(function (x) { return x.row > 0; }), hit = null;
    rows.forEach(function (x) { if (!hit && x.row === row && itemKey(x) === key) hit = x; });
    if (!hit) { var same = rows.filter(function (x) { return itemKey(x) === key; }); if (same.length === 1) hit = same[0]; }
    return hit;
  }
  /** Every item gets a uid the page can name it by: 'r' + its sheet row, or 'n' + the id of the op that adds it. */
  function uidOf(it) { return it._add ? 'n' + it._add : 'r' + it.row; }
  function findSection(secs, title, titleRow) {
    var same = secs.filter(function (s) { return s.title === title; });
    if (same.length === 1) return same[0];
    return same.filter(function (s) { return s.row === titleRow; })[0] || null;
  }
  /** In secs, the item an op means: same row and description, else the only one with that description,
   *  else (op.added) the item that op added on this phone. Returns { sec, i, it } or null. */
  function findItem(secs, row, was, added) {
    var all = [];
    secs.forEach(function (sec) { sec.items.forEach(function (it, i) { all.push({ sec: sec, i: i, it: it }); }); });
    if (added) { var a = all.filter(function (x) { return x.it._add === added; })[0]; if (a) return a; }
    var key = itemKey(was), hit = null;
    all.forEach(function (x) { if (!hit && !x.it._add && x.it.row === row && itemKey(x.it) === key) hit = x; });
    if (!hit) { var same = all.filter(function (x) { return !x.it._add && itemKey(x.it) === key; }); if (same.length === 1) hit = same[0]; }
    return hit;
  }
  function logEntry(it, op) {
    var e = clone(it); delete e._op; delete e._add; delete e.row;
    e.done = op.date; e._op = op;
    if (typeof op.people === 'string') e.people = op.people;   // who did it, when not the item's people
    if (op.action === 'progress') ['eng', 'spa'].forEach(function (f) { if (e[f]) e[f] = (op.note ? op.note + ' ' : '') + '#' + e[f]; });
    return e;
  }
  /** { current, log } as they will be once the queued changes are made. Changed items have _op. */
  var viewCache = null;
  function view() {
    if (viewCache) return viewCache;
    var cur = clone((S.data && S.data.current) || []), log = clone((S.data && S.data.log) || []);
    box.ops().forEach(function (op) {
      if (op.action === 'add') {
        var sec = findSection(cur, op.title, op.titleRow);
        if (sec) sec.items.push(Object.assign({ row: 0, _add: op.id, _op: op }, op.item));
        return;
      }
      if (op.action === 'reorder') {
        var s = findSection(cur, op.title, op.titleRow); if (!s) return;
        var rest = s.items.slice(), list = [];
        op.order.forEach(function (o) {
          var h = findItem([{ items: rest }], o.row, o, o.added);
          if (h) { list.push(h.it); rest.splice(h.i, 1); }
        });
        s.items = list.concat(rest);
        return;
      }
      if (op.action === 'logAdd') {   // work never on Current: a Log entry only
        var ne = { row: 0, done: op.date, _op: op };
        FIELDS.forEach(function (f) { if (op.item[f]) ne[f] = op.item[f]; });
        log.unshift(ne);
        return;
      }
      if (op.action === 'logEdit') {
        var le = findLog(log, op.logRow, op.was); if (!le) return;
        FIELDS.forEach(function (f) { le[f] = op.item[f] || ''; });
        if (op.item.date) le.done = sheetDate(op.item.date);
        le._op = op;
        return;
      }
      var x = findItem(cur, op.row, op.was, op.added); if (!x) return;
      if (op.action === 'delete') { x.sec.items.splice(x.i, 1); return; }
      if (op.action === 'edit') { Object.assign(x.it, op.item); if (!op.item.parts) delete x.it.parts; x.it._op = op; }
      else if (op.action === 'complete') { x.sec.items.splice(x.i, 1); log.unshift(logEntry(x.it, op)); }
      else if (op.action === 'progress') log.unshift(logEntry(x.it, op));
    });
    viewCache = { current: cur, log: log };
    return viewCache;
  }
  function changed() { viewCache = null; }
  function byUid(uid) {
    var hit = null;
    view().current.forEach(function (sec, si) { sec.items.forEach(function (it) { if (!hit && uidOf(it) === uid) hit = { sec: sec, si: si, it: it }; }); });
    return hit;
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
    var unsent = it._op ? ' <i class="dot" title="' + esc(t('unsent')) + '"></i>' : '';
    var body = '<div class="desc">' + esc(desc) + unsent + '</div>' +
      (tags ? '<div class="tags">' + tags + '</div>' : '') +
      (meta.length ? '<div class="meta">' + meta.join('') + '</div>' : '');
    var cls = (missing ? ' untranslated' : '') + (it._op ? ' unsent' : '');
    if (!ord && ed && isLog) {   // editors: a pencil opens the Log entry's form (a new entry not sent yet: its add form)
      var tgt = it.row > 0 ? '" data-act="logedit" data-row="' + it.row : '" data-act="logaddedit" data-id="' + esc(it._op.id);
      return '<li class="item ed' + cls + '"><div class="body">' + body + '</div><div class="ctl">' +
        '<button type="button" class="pen' + tgt + '" aria-label="' + esc(t('edit')) +
        '" title="' + esc(t('edit')) + '">✎</button></div></li>';
    }
    if (!ord && ed) {   // editors: ✓ marks the item completed, a pencil opens its form
      var at = '" data-uid="' + esc(uidOf(it)) + '" aria-label="';
      return '<li class="item ed' + cls + '"><div class="body">' + body + '</div><div class="ctl">' +
        '<button type="button" class="pen ok" data-act="done' + at + esc(t('complete')) + '" title="' + esc(t('complete')) + '">✓</button>' +
        '<button type="button" class="pen" data-act="edit' + at + esc(t('edit')) + '" title="' + esc(t('edit')) + '">✎</button></div></li>';
    }
    if (!ord) return '<li class="item' + cls + '">' + body + '</li>';
    // reorder mode: ord = { s: section index, i: index in the section, group: 'p' | 'n' }
    return '<li class="item ord' + cls + '" data-s="' + ord.s + '" data-i="' + ord.i + '" data-group="' + ord.group + '">' +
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
        if (!ord) return itemHtml(it, isLog, null, !isLog && canEdit());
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
  /** A Log entry added on this phone and not sent yet: its waiting logAdd op (null once it is being sent). */
  function logAddOp(it) { var op = it && it._op; return op && op.action === 'logAdd' && !it.row && !box.sending(op) ? op : null; }
  /** Adding, editing and reordering need the script to say this person can edit the sheet. */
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
        main.innerHTML = '<p class="msg">' + esc(S.state === 'error' ? t('error') + ': ' + box.lastError : t('loading')) + '</p>';
      }
      return;
    }

    var V = view();
    if (S.reorder && (!canEdit() || S.tab !== 'current')) S.reorder = false;
    $('#search').disabled = S.reorder;
    var html = '', chips = '', nCur = 0;
    V.current.forEach(function (sec, i) {
      var items = shownItems(sec).filter(matches);
      if (!items.length) return;
      nCur += items.length;
      var id = 'sec-' + i;
      html += sectionHtml(id, sec.title, sectionIcon(sec.title), items, false, '', i);
      chips += '<a href="#' + id + '" class="chip">' + sectionIcon(sec.title) + ' ' + esc(sectionName(sec.title)) + '</a>';
    });
    var log = V.log.filter(matches).map(function (it, i) { return { it: it, i: i, d: parseDate(it.done) }; });
    log.sort(function (a, b) {               // newest first; undated keep sheet order at the end
      if (a.d && b.d) return b.d - a.d || a.i - b.i;
      if (a.d) return -1; if (b.d) return 1; return a.i - b.i;
    });
    log = log.map(function (x) { return x.it; });
    $('#tabs').innerHTML = tabHtml('current', t('tabCurrent'), nCur) + tabHtml('log', t('tabLog'), log.length);
    if (S.tab === 'log') {
      html = log.length ? '<div class="section log" id="log"><ul>' +
        log.map(function (it) { return itemHtml(it, true, null, canEdit() && (it.row > 0 || logAddOp(it))); }).join('') + '</ul></div>' : '';
      chips = '';
    }
    if (!(S.tab === 'log' ? log.length : nCur)) html = '<p class="msg">' + esc(t('nothing')) + '</p>';
    if (S.tab === 'log' && canEdit()) {
      html = '<div class="tools"><button type="button" class="btn small" data-act="logadd">+ ' + esc(t('logAdd')) + '</button></div>' + html;
    }
    if (S.tab === 'current' && canEdit()) {
      html = '<div class="tools' + (S.reorder ? ' on' : '') + '">' +
        (S.reorder ? '<span class="hint">' + esc(t('reorderHint')) + '</span>'
          : '<button type="button" class="btn small" data-act="add">+ ' + esc(t('add')) + '</button>') +
        (nCur ? '<button type="button" class="btn small' + (S.reorder ? ' primary' : '') + '" data-act="reorder">' +
          esc(S.reorder ? t('reorderDone') : '↕ ' + t('reorder')) + '</button>' : '') + '</div>' + html;
    }
    var nRev = box.review().length;
    if (nRev) html = '<div class="banner warn"><span>' + esc(tn('rvBanner', nRev)) + '</span><button type="button" class="btn small primary" data-act="review">' +
      esc(t('rvOpen')) + '</button></div>' + html;
    if (S.state === 'signin') html = '<div class="banner"><span>' + esc(t('stale') + ' ' + fmtTime(box.lastSync)) + '</span><div id="gbtn"></div></div>' + html;
    main.innerHTML = html;
    jump.innerHTML = chips;
    jump.hidden = !chips;
    if (S.state === 'signin') renderButton();
  }

  function renderSync() {
    var b = $('#syncBtn'), txt, cls = 'pill', n = box.ops().length;
    if (box.syncing) { txt = n ? t('saving') : t('updating'); cls += ' busy'; }
    else if (!S.data) { txt = ''; }
    else if (n) { txt = (!online() ? t('offline').split(' · ')[0] + ' · ' : box.lastError ? t('couldNotSave') + ' · ' : '') + n + ' ' + t('waiting'); cls += ' warn'; }
    else if (!online()) { txt = t('offline') + ' ' + fmtTime(box.lastSync); cls += ' warn'; }
    else if (S.state === 'error') { txt = t('error') + ' · ' + ago(box.lastSync); cls += ' warn'; }
    else txt = t('updated') + ' ' + ago(box.lastSync);
    b.textContent = txt; b.className = cls; b.hidden = !txt;
  }

  function renderAccount() {
    var who = sheet.email(), n = box.ops().length;
    var d = S.data || {};
    $('#acct').innerHTML = '<form method="dialog" class="sheet">' +
      (who ? '<p class="meta">' + esc(t('signedInAs')) + '</p><p><strong>' + esc(who) + '</strong></p>' : '') +
      (n ? '<p class="meta">' + esc(tn('pendingN', n)) + (box.lastError ? ' · ' + esc(box.lastError) : '') + '</p>' : '') +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-act="refresh">' + esc(t(n ? 'saveRefresh' : 'refresh')) + '</button>' +
      (d.sheetUrl ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(d.sheetUrl) + '">' + esc(t('openSheet')) + '</a>' : '') +
      (who ? '<button type="button" class="btn" data-act="signout">' + esc(t('signOut')) + '</button>' : '') +
      '<button type="button" class="btn" data-act="close">' + esc(t('close')) + '</button></div>' +
      '<p class="meta">' + esc(t('updated')) + ': ' + esc(box.lastSync ? fmtTime(box.lastSync) : t('never')) + ' · ' + esc(t('version')) + ' ' + VERSION + '</p></form>';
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

  // ---------- the outbox: changes saved here first, sent to the sheet when there is signal ----------
  var box = OfflineSync.create({
    sheet: sheet, prefix: 'ma.',
    canWrite: function () { return !S.data || S.data.canEdit !== false; },
    take: function (res) {
      S.data = { current: res.current || [], log: res.log || [], translations: res.translations || (S.data && S.data.translations) || [],
        sheetUrl: res.sheetUrl || (S.data && S.data.sheetUrl) || '', canEdit: res.canEdit === undefined ? canEdit() : !!res.canEdit };
      S.state = 'idle';
      store('data', S.data); buildTr(); changed();
    },
    onAccess: function (code, res) {
      if (code === 'signin') { S.state = 'signin'; sheet.signIn(); }
      else if (code === 'not_shared') {          // access removed: drop the copy
        S.state = 'not_shared'; S.blockedEmail = res.email || '';
        S.data = null; store('data', null);
      } else if (code === 'not_editor') {
        if (S.data) { S.data.canEdit = false; store('data', S.data); }
        toast(t('notEditor'));
      }
      changed();
    },
    onStatus: function () { changed(); renderSync(); },
    onError: function (msg, manual) { if (!S.data || manual) S.state = 'error'; if (manual) toast(t('error') + ': ' + msg); },
    onDone: function (manual) {
      if (S.state === 'error' && !box.lastError) S.state = 'idle';
      var before = review.count; review.count = box.review().length;
      if (review.count > before) toast(t('rvToast'));
      else if (manual && !box.lastError && S.state === 'idle') toast(t('updated'));
      changed();
      if (!drag) render();                     // never redraw under a finger that is dragging
      review.dlg.redraw();
    },
    texts: { offline: function () { return t('offline').split(' · ')[0]; }, outdated: function () { return t('outdated'); } },
    refreshEvery: 5 * 60000, visibleAfter: 5 * 60000
  });
  function refresh(manual) {
    if (!CFG.scriptUrl) return Promise.resolve();
    if (!signedIn()) { S.state = 'signin'; render(); sheet.signIn(); return Promise.resolve(); }
    return box.sync(manual);
  }
  function savedToast(k) { toast(t(k) + (online() ? '' : t('onPhone'))); }

  /** Queues a change of item it (op without row/was), merged into its waiting add or edit when it has one. */
  function queueItemOp(it, op) {
    var mine = it._op, ops = box.ops().slice(), i = mine ? ops.indexOf(mine) : -1;
    // merge only into the last op waiting: a later one (e.g. a reorder) names the item by the text it has then
    var waiting = i >= 0 && i === ops.length - 1 && !box.sending(mine);
    if (op.action === 'edit' && waiting && mine.action === 'add') { ops[i] = Object.assign({}, mine, { item: op.item }); box.set(ops); return; }
    if (op.action === 'edit' && waiting && mine.action === 'edit') {   // one edit from the sheet's values
      ops[i] = Object.assign({}, mine, { item: op.item, id: OfflineSync.uid(), ts: Date.now() }); box.set(ops); return;
    }
    op.row = it._add ? 0 : it.row; op.was = itemOf(it);
    if (it._add) op.added = it._add;
    box.add(op);
  }

  // ---------- reordering ----------
  // Each move is shown at once and queued: one 'reorder' op per section, the latest order replacing the one waiting.
  // The script moves the real rows in the Current tab.
  function moveItem(si, from, to) {
    var sec = view().current[si]; if (!sec || from === to) return;
    var list = shownItems(sec);
    var it = list.splice(from, 1)[0]; list.splice(to, 0, it);
    var ops = box.ops().filter(function (o) { return !(o.action === 'reorder' && o.title === sec.title && o.titleRow === (sec.row || 0) && !box.sending(o)); });
    ops.push({ action: 'reorder', title: sec.title, titleRow: sec.row || 0, id: OfflineSync.uid(), ts: Date.now(),
      order: list.map(function (x) { var o = { row: x._add ? 0 : x.row, eng: x.eng || '', spa: x.spa || '' }; if (x._add) o.added = x._add; return o; }) });
    box.set(ops);
    render();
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
  var E = null;   // open form: { mode: 'edit' | 'done', uid }   (uid '' = a new item)
  var dlg = document.createElement('dialog'); dlg.id = 'edit'; document.body.appendChild(dlg);

  function suggestions(f) {       // values already used in the sheet, for the System/Component/Location/People boxes
    var seen = {}, out = [], V = view();
    (V.current.reduce(function (a, s) { return a.concat(s.items); }, [])).concat(V.log).forEach(function (it) {
      var v = it[f]; if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = 1; out.push(v); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b); });
  }
  function field(name, label, val, list) {
    return '<label>' + esc(label) + '<input name="' + name + '" value="' + esc(val) + '" autocomplete="off"' +
      (list ? ' list="dl-' + name + '"' : '') + '></label>';
  }
  function openEditor(uid) {
    var it = {}, secs = view().current, si = 0;
    if (uid) { var x = byUid(uid); if (!x) return; it = x.it; }
    else {   // a new item goes to the section used last time, else "Current Items", else the first
      var last = load('addSec', 'Current Items'), pick = -1;
      secs.forEach(function (s, i) { if (pick < 0 && s.title === last) pick = i; });
      if (pick < 0) secs.forEach(function (s, i) { if (pick < 0 && /^current items$/i.test(s.title)) pick = i; });
      si = Math.max(0, pick);
    }
    E = { mode: 'edit', uid: uid || '' };
    var opts = secs.map(function (s, i) {
      return '<option value="' + i + '"' + (i === si ? ' selected' : '') + '>' + esc(sectionName(s.title)) + '</option>'; }).join('');
    var lists = ['system', 'component', 'loc', 'people'].map(function (f) {
      return '<datalist id="dl-' + f + '">' + suggestions(f).map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
    }).join('');
    dlg.innerHTML = '<form class="sheet editf" novalidate>' +
      '<h2>' + esc(t(uid ? 'editTitle' : 'addTitle')) + '</h2>' +
      (uid ? '' : '<label>' + esc(t('fSection')) + '<select name="sec">' + opts + '</select></label>') +
      '<label>' + esc(t('fEng')) + '<textarea name="eng" rows="2">' + esc(it.eng || '') + '</textarea></label>' +
      '<label>' + esc(t('fSpa')) + '<textarea name="spa" rows="2">' + esc(it.spa || '') + '</textarea></label>' +
      '<div class="two">' + field('system', t('fSystem'), it.system || '', 1) + field('component', t('fComponent'), it.component || '', 1) + '</div>' +
      '<div class="two">' + field('loc', t('fLoc'), it.loc || '', 1) + field('people', t('fPeople'), it.people || '', 1) + '</div>' +
      '<label class="chk"><input type="checkbox" name="parts"' + (it.parts ? ' checked' : '') + '> ' + esc(t('fParts')) + '</label>' +
      (uid ? '<button type="button" class="btn danger del" data-act="item-delete">🗑 ' + esc(t('del')) + '</button>' : '') +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary">' + esc(t('save')) + '</button></div>' + lists + '</form>';
    dlg.showModal();
    if (!uid) dlg.querySelector(S.lang === 'es' ? '[name=spa]' : '[name=eng]').focus();   // either one is enough
  }
  /** The add-item form again, for work that was never on the Current list: it goes straight into the Log.
   *  No section and no "needs parts"; People is who did it; the day is today unless another one is picked.
   *  opId: a new entry still waiting on this phone, opened again to fix it. */
  function openLogAdd(opId) {
    var op = opId ? box.ops().filter(function (o) { return o.id === opId && o.action === 'logAdd'; })[0] : null;
    if (opId && (!op || box.sending(op))) return;
    var it = op ? op.item : {}, today = isoDay(new Date());
    E = { mode: 'logadd', opId: opId || '' };
    var lists = ['system', 'component', 'loc', 'people'].map(function (f) {
      return '<datalist id="dl-' + f + '">' + suggestions(f).map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
    }).join('');
    dlg.innerHTML = '<form class="sheet editf logaddf" novalidate>' +
      '<h2>' + esc(t('logAddTitle')) + '</h2>' +
      '<p class="hint">' + esc(t('logAddHint')) + '</p>' +
      '<label>' + esc(t('fEng')) + '<textarea name="eng" rows="2">' + esc(it.eng || '') + '</textarea></label>' +
      '<label>' + esc(t('fSpa')) + '<textarea name="spa" rows="2">' + esc(it.spa || '') + '</textarea></label>' +
      '<div class="two">' + field('system', t('fSystem'), it.system || '', 1) + field('component', t('fComponent'), it.component || '', 1) + '</div>' +
      '<div class="two">' + field('loc', t('fLoc'), it.loc || '', 1) + field('people', t('doneBy'), it.people || '', 1) + '</div>' +
      '<label>' + esc(t('doneOn')) + '<input type="date" name="date" value="' + (op ? op.date : today) + '" max="' + today + '" required></label>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary">' + esc(t('save')) + '</button></div>' + lists + '</form>';
    dlg.showModal();
    if (!op) dlg.querySelector(S.lang === 'es' ? '[name=spa]' : '[name=eng]').focus();   // either one is enough
  }
  /** The form for a Log entry: its descriptions and details, and the completed day (no future days). */
  function openLogEditor(row) {
    var it = findLog(view().log, row, null) || view().log.filter(function (x) { return x.row === row; })[0];
    if (!it) return;
    var d = parseDate(it.done), day = d ? isoDay(d) : '', today = isoDay(new Date());
    E = { mode: 'log', row: row, day: day };
    var lists = ['system', 'component', 'loc', 'people'].map(function (f) {
      return '<datalist id="dl-' + f + '">' + suggestions(f).map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
    }).join('');
    dlg.innerHTML = '<form class="sheet editf" novalidate>' +
      '<h2>' + esc(t('logEditTitle')) + '</h2>' +
      '<label>' + esc(t('fEng')) + '<textarea name="eng" rows="2">' + esc(it.eng || '') + '</textarea></label>' +
      '<label>' + esc(t('fSpa')) + '<textarea name="spa" rows="2">' + esc(it.spa || '') + '</textarea></label>' +
      '<div class="two">' + field('system', t('fSystem'), it.system || '', 1) + field('component', t('fComponent'), it.component || '', 1) + '</div>' +
      '<div class="two">' + field('loc', t('fLoc'), it.loc || '', 1) + field('people', t('fPeople'), it.people || '', 1) + '</div>' +
      '<label>' + esc(t('fDone')) + '<input type="date" name="date" value="' + day + '" max="' + today + '"></label>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary">' + esc(t('save')) + '</button></div>' + lists + '</form>';
    dlg.showModal();
  }
  /** Deletes the item open in the form, after asking. A new item not sent yet is just taken off the queue. */
  function deleteOpen() {
    if (!E || !E.uid) return;
    var x = byUid(E.uid); if (!x) { formError(t('itemGoneForm')); return; }
    if (!window.confirm(t('delConfirm'))) return;
    var mine = x.it._op;
    if (x.it._add && mine && mine.action === 'add' && !box.sending(mine)) {
      box.set(box.ops().filter(function (o) { return o !== mine && !(o.added === x.it._add && !box.sending(o)); }));
    } else queueItemOp(x.it, { action: 'delete' });
    closeEditor(); savedToast('itemDeleted'); render();
  }
  /** The ✓ form: Completed (the item moves to the Log) or Progress made (it stays, an entry goes to the Log).
   *  The day is today unless another one is picked. */
  function openDone(uid) {
    var x = byUid(uid); if (!x) return;
    var today = isoDay(new Date()), desc = descOf(x.it);
    E = { mode: 'done', uid: uid };
    dlg.innerHTML = '<form class="sheet editf donef" novalidate>' +
      '<h2></h2>' +
      '<p class="what">' + esc(desc) + '</p>' +
      '<div class="seg" role="radiogroup">' +
      '<label><input type="radio" name="kind" value="done" checked> ' + esc(t('optDone')) + '</label>' +
      '<label><input type="radio" name="kind" value="progress"> ' + esc(t('optProgress')) + '</label></div>' +
      '<label><span class="dayl"></span><input type="date" name="date" value="' + today + '" max="' + today + '" required></label>' +
      '<p class="hint">' + esc(t('doneHint')) + '</p>' +
      field('people', t('doneBy'), x.it.people || '', 1) +
      '<p class="hint">' + esc(t('doneByHint')) + '</p>' +
      '<label class="pnote" hidden>' + esc(t('progressNote')) + '<textarea name="note" rows="2" maxlength="500"></textarea></label>' +
      '<p class="hint phint" hidden>' + esc(t('progressHint')) + '</p>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary"></button></div>' +
      '<datalist id="dl-people">' + suggestions('people').map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist></form>';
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
    if (e.target.name === 'date') formError(okDay(e.target.value) || (E && E.mode === 'log' && !e.target.value) ? '' : t('doneBad'));
  });
  dlg.addEventListener('change', function (e) { if (e.target.name === 'kind') { doneKind(); formError(''); } });
  function okDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= isoDay(new Date()); }

  dlg.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!E) return;
    var f = e.target;
    if (E.mode === 'done') {
      var date = f.date.value;
      if (!okDay(date)) { formError(t('doneBad')); f.date.focus(); return; }
      var x = byUid(E.uid); if (!x) { formError(t('itemGoneForm')); return; }
      var prog = f.kind.value === 'progress';
      var dop = prog ? { action: 'progress', date: date, note: f.note.value.trim() } : { action: 'complete', date: date };
      var by = f.people.value.trim().replace(/\s+/g, ' ');
      if (by !== (x.it.people || '')) dop.people = by;   // someone other than the item's people did it (empty: nobody named)
      queueItemOp(x.it, dop);
      closeEditor(); savedToast(prog ? 'itemProgress' : 'itemDone'); render();
      return;
    }
    if (E.mode === 'logadd') {
      var ni = {};
      FIELDS.forEach(function (k) { ni[k] = f[k].value.trim(); });
      ni.people = ni.people.replace(/\s+/g, ' ');
      if (!ni.eng && !ni.spa) { formError(t('needEng')); f.eng.focus(); return; }   // either language is enough
      if (!okDay(f.date.value)) { formError(t('doneBad')); f.date.focus(); return; }
      if (E.opId) {                                   // fixing an entry still waiting on this phone
        var all = box.ops().slice(), w = -1;
        all.forEach(function (o, i) { if (o.id === E.opId) w = i; });
        if (w < 0 || box.sending(all[w])) { formError(t('itemGoneForm')); return; }
        all[w] = Object.assign({}, all[w], { item: ni, date: f.date.value }); box.set(all);
        closeEditor(); savedToast('itemSaved'); render();
        return;
      }
      box.add({ action: 'logAdd', item: ni, date: f.date.value });
      closeEditor(); savedToast('itemLogged'); render();
      return;
    }
    if (E.mode === 'log') {
      var li = {};
      FIELDS.forEach(function (k) { li[k] = f[k].value.trim(); });
      if (!li.eng && !li.spa) { formError(t('needEng')); f.eng.focus(); return; }
      var day = f.date.value;
      if (day && !okDay(day)) { formError(t('doneBad')); f.date.focus(); return; }
      if (day && day !== E.day) li.date = day;      // only a changed day is sent; an emptied one keeps the sheet's
      var le = findLog(view().log, E.row, null) || view().log.filter(function (x) { return x.row === E.row; })[0];
      if (!le) { formError(t('itemGoneForm')); return; }
      var ops = box.ops().slice(), k = le._op ? ops.indexOf(le._op) : -1;
      if (k >= 0 && k === ops.length - 1 && le._op.action === 'logEdit' && !box.sending(le._op)) {   // one edit from the sheet's values
        var prev = le._op.item;
        if (!li.date && prev.date) li.date = prev.date;
        ops[k] = Object.assign({}, le._op, { item: li, id: OfflineSync.uid(), ts: Date.now() }); box.set(ops);
      } else box.add({ action: 'logEdit', logRow: le.row, was: logOf(le), item: li });
      closeEditor(); savedToast('itemSaved'); render();
      return;
    }
    var item = { parts: f.parts.checked };
    FIELDS.forEach(function (k) { item[k] = f[k].value.trim(); });
    if (!item.eng && !item.spa) { formError(t('needEng')); f.eng.focus(); return; }   // either language is enough
    if (E.uid) {
      var y = byUid(E.uid); if (!y) { formError(t('itemGoneForm')); return; }
      queueItemOp(y.it, { action: 'edit', item: item });
      closeEditor(); savedToast('itemSaved'); render();
      return;
    }
    var sec = view().current[Number(f.sec.value)];
    store('addSec', sec.title);
    box.add({ action: 'add', title: sec.title, titleRow: sec.row || 0, item: item });
    closeEditor(); savedToast('itemAdded'); render();
  });

  function signOut() {
    var n = box.ops().length + box.review().length;
    if (n && !window.confirm(tn('signOutLose', n))) return false;
    sheet.signOut();
    box.clear(); box.forget();
    S.data = null; S.state = 'signin';
    store('data', null);
    changed(); render();
    return true;
  }

  // ---------- changes the sheet refused: the user decides ----------
  var review = { count: box.review().length };
  function itemText(it) { return it ? [descOf(it), trWord(it.system), trWord(it.loc), it.people].filter(Boolean).join(' · ') + (it.parts ? ' · ' + t('parts') : '') : ''; }
  /** Each field the user changed keeps their value; the others take the sheet's new one. */
  function mergeInto(now, was, mine) {
    var out = itemOf(now), w = itemOf(was), m = itemOf(mine);
    FIELDS.concat('parts').forEach(function (f) { if (m[f] !== w[f]) out[f] = m[f]; });
    return out;
  }
  review.dlg = OfflineSync.reviewDialog(box, {
    title: function () { return t('rvTitle'); }, hint: function () { return t('rvHint'); }, close: function () { return t('close'); },
    describe: function (r) {
      var op = r.op, a = op.action;
      var what = a === 'add' ? t('rvAdd') : a === 'edit' ? t('rvEdit') : a === 'delete' ? t('rvDelete') : a === 'logEdit' ? t('rvLogEdit') : a === 'logAdd' ? t('rvLogAdd') + ' ' + op.date : a === 'complete' ? t('rvDone') + ' ' + op.date + (typeof op.people === 'string' ? ' · 👤 ' + op.people : '') :
        a === 'progress' ? t('rvProgress') + ' ' + op.date + (op.note ? ' · ' + op.note : '') + (typeof op.people === 'string' ? ' · 👤 ' + op.people : '') : t('rvReorder') + ' ' + sectionName(op.title);
      var mine = a === 'add' || a === 'logAdd' ? itemText(op.item) : a === 'edit' || a === 'logEdit' ? t('rvWas') + ' ' + itemText(op.was) + '\n' + t('rvYours') + ' ' + itemText(op.item)
        : a === 'reorder' ? '' : itemText(op.was);
      var reason = r.code !== 'changed' ? r.error : a === 'reorder' || a === 'add' ? t('rvSecChanged') : r.now ? t('rvChanged') : t('rvGone');
      return { what: what, mine: mine, reason: reason, now: r.now ? t('rvNow') + ' ' + itemText(r.now) : '' };
    },
    choices: function (r) {
      var op = r.op, now = r.now;
      if (op.action === 'add') return [{ label: t('rvRetry'), primary: true, op: { action: 'add', title: op.title, titleRow: op.titleRow, item: op.item } }, { label: t('rvDrop') }];
      if (op.action === 'logAdd') return [{ label: t('rvRetry'), primary: true, op: { action: 'logAdd', item: op.item, date: op.date } }, { label: t('rvDrop') }];
      if (op.action === 'reorder' || !now) return [{ label: t('rvDrop'), primary: true }];
      if (op.action === 'logEdit') {   // fields the user changed keep their value, the others take the sheet's
        var w = logOf(op.was), mine = op.item, li = logOf(now);
        FIELDS.forEach(function (f) { if ((mine[f] || '') !== w[f]) li[f] = mine[f] || ''; });
        delete li.done; if (mine.date) li.date = mine.date;
        return [{ label: t('rvApply'), primary: true, op: { action: 'logEdit', logRow: now.row, was: logOf(now), item: li } }, { label: t('rvKeep') }];
      }
      var again = { action: op.action, row: now.row, was: itemOf(now) };
      if (op.action === 'delete') return [{ label: t('rvAnyway'), primary: true, op: again }, { label: t('rvKeep') }];
      if (op.action === 'edit') again.item = mergeInto(now, op.was, op.item);
      else { again.date = op.date; if (op.action === 'progress') again.note = op.note; if (typeof op.people === 'string') again.people = op.people; }
      return [{ label: t(op.action === 'edit' ? 'rvApply' : 'rvAnyway'), primary: true, op: again }, { label: t('rvKeep') }];
    },
    onChange: function () { review.count = box.review().length; changed(); render(); }
  });

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-lang]');
    if (b) { S.lang = b.dataset.lang; store('lang', S.lang); render(); review.dlg.redraw(); return; }
    var tb = e.target.closest('[data-tab]');
    if (tb) { S.tab = tb.dataset.tab; store('tab', S.tab); render(); window.scrollTo(0, 0); return; }
    var a = e.target.closest('[data-act]'); if (!a || a.closest('dialog.review')) return;
    var act = a.dataset.act;
    if (act === 'reorder') {
      S.reorder = !S.reorder;
      if (S.reorder) { S.query = ''; $('#search').value = ''; }
      else if (box.ops().some(function (o) { return o.action === 'reorder'; })) toast(t('saved') + (online() ? '' : t('onPhone')));
      render(); return;
    }
    if (act === 'add') { openEditor(''); return; }
    if (act === 'edit') { openEditor(a.dataset.uid); return; }
    if (act === 'done') { openDone(a.dataset.uid); return; }
    if (act === 'edit-cancel') { closeEditor(); return; }
    if (act === 'item-delete') { deleteOpen(); return; }
    if (act === 'logedit') { openLogEditor(Number(a.dataset.row)); return; }
    if (act === 'logadd') { openLogAdd(''); return; }
    if (act === 'logaddedit') { openLogAdd(a.dataset.id); return; }
    if (act === 'review') { review.dlg.open(); return; }
    if (act === 'switch') { if (signOut()) sheet.signIn(); }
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
  window.addEventListener('offline', render);   // coming back online, the outbox syncs by itself
  setInterval(renderSync, 30000);

  OfflineSync.registerWorker();
  if (OfflineSync.checkVersion(VERSION, 'ma-')) return;

  // ---------- start ----------
  buildTr();
  render();
  if (signedIn()) refresh();

  window.__ma = { refresh: refresh, state: function () { return S; }, view: view, box: box, version: VERSION,
    saving: function () { return box.syncing || box.ops().length > 0; } };
})();

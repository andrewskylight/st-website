/* SuperValue — offline shopping list sorted by aisle, synced to a Google Sheet. */
(function () {
  'use strict';

  var VERSION = '2.2.0';

  // ---------- text ----------
  var T = {
    en: {
      shop: 'Isle list', compile: 'Compile list', all: 'All items', checkedHdr: 'Checked', checkAll: 'Check all', uncheckGroup: 'Uncheck all', addItem: 'Add item', add: 'Add', del: 'Delete item', delConfirm: 'Delete "{n}" from the list and the sheet? This cannot be undone.', deleted: 'Deleted', engName: 'English name', spaName: 'Spanish name', boatLoc: 'Boat location', unit: 'Unit', daily: 'Daily value', optional: 'optional', needName: 'Enter the English name', exists: 'Already in the list:', added: 'Added', needUpdate: 'The sheet script needs updating to add items', pickOrType: 'Pick or type a new one', noLoc: 'No boat location', onList: 'on list', needs: 'Needs isle', aisle: 'Isle',
      search: 'Search items…', notOnList: 'not on list', hideDone: 'Hide checked',
      showDone: 'Show checked', clearChecks: 'Uncheck all', clearConfirm: 'Uncheck every item?', remove: 'Remove from list', removed: 'Removed', undo: 'Undo', collapse: 'Hide isle', expand: 'Show isle',
      setUp: 'Set up', syncing: 'Syncing…', waiting: 'waiting', offline: 'Offline',
      synced: 'Synced', never: 'not yet', save: 'Save', cancel: 'Cancel', qty: 'Quantity',
      area: 'Section', side: 'Side', pos: 'Along the isle', level: 'Shelf', none: '—',
      other: 'Other…', settings: 'Settings', syncNow: 'Sync now',
      signIn: 'Sign in', signInHint: 'Sign in with the Google account the Super Value sheet is shared with.',
      signedInAs: 'Signed in as', signOut: 'Sign out', openSheet: 'Open the sheet',
      notShared: 'The Super Value sheet is not shared with {e}. Ask the owner to share it with you, or sign in with another account.',
      viewOnly: 'View only: {e} can see the list but not change it. Ask the owner for edit access.', viewOnlyShort: 'View only', reset: 'Clear data on this phone',
      resetConfirm: 'Delete the list on this phone? Unsynced changes will be lost.',
      saved: 'Saved', welcome: 'Sign in with Google once while you have internet. After that the list works offline.',
      lastSync: 'Last sync', pending: 'Changes waiting to sync', boat: 'Boat', done: 'done',
      emptyShop: 'Nothing on the list. Add quantities in “All items”.', close: 'Close',
      syncError: 'Sync failed',
      newList: 'New list', tripTitle: 'New shopping list', oneDay: '1 day', twoDays: '2 days',
      tripHint: '{n} items with a daily value are set to daily value × days (rounded up). Other quantities stay as they are. Check-marks are cleared.',
      tripDone: 'List set for {d}: {c} quantities changed', lastTrip: 'Last list',
      missing: 'Items missing an isle', missingHint: 'Tap an item to set its isle. It leaves this list once saved and syncs to the sheet.',
      missingNone: 'Every item has an isle.', missingOnList: 'On the list now', missingRest: 'Not on the list'
    },
    es: {
      shop: 'Lista de pasillos', compile: 'Preparar lista', all: 'Todos', checkedHdr: 'Marcados', checkAll: 'Marcar todo', uncheckGroup: 'Desmarcar todo', addItem: 'Agregar artículo', add: 'Agregar', del: 'Eliminar artículo', delConfirm: '¿Eliminar "{n}" de la lista y de la hoja? No se puede deshacer.', deleted: 'Eliminado', engName: 'Nombre en inglés', spaName: 'Nombre en español', boatLoc: 'Ubicación en el barco', unit: 'Unidad', daily: 'Valor diario', optional: 'opcional', needName: 'Escriba el nombre en inglés', exists: 'Ya está en la lista:', added: 'Agregado', needUpdate: 'Hay que actualizar el script de la hoja para agregar artículos', pickOrType: 'Elija o escriba una nueva', noLoc: 'Sin ubicación', onList: 'en la lista', needs: 'Falta pasillo', aisle: 'Pasillo',
      search: 'Buscar…', notOnList: 'no está en la lista', hideDone: 'Ocultar marcados',
      showDone: 'Mostrar marcados', clearChecks: 'Desmarcar todo', clearConfirm: '¿Desmarcar todos los artículos?', remove: 'Quitar de la lista', removed: 'Quitado', undo: 'Deshacer', collapse: 'Ocultar pasillo', expand: 'Mostrar pasillo',
      setUp: 'Configurar', syncing: 'Sincronizando…', waiting: 'pendientes', offline: 'Sin conexión',
      synced: 'Sincronizado', never: 'todavía no', save: 'Guardar', cancel: 'Cancelar', qty: 'Cantidad',
      area: 'Sección', side: 'Lado', pos: 'En el pasillo', level: 'Estante', none: '—',
      other: 'Otro…', settings: 'Ajustes', syncNow: 'Sincronizar',
      signIn: 'Iniciar sesión', signInHint: 'Inicie sesión con la cuenta de Google con la que se compartió la hoja Super Value.',
      signedInAs: 'Sesión iniciada como', signOut: 'Cerrar sesión', openSheet: 'Abrir la hoja',
      notShared: 'La hoja Super Value no está compartida con {e}. Pida al dueño que se la comparta, o inicie sesión con otra cuenta.',
      viewOnly: 'Solo lectura: {e} puede ver la lista pero no cambiarla. Pida permiso de edición al dueño.', viewOnlyShort: 'Solo lectura', reset: 'Borrar datos de este teléfono',
      resetConfirm: '¿Borrar la lista de este teléfono? Se perderán los cambios no sincronizados.',
      saved: 'Guardado', welcome: 'Inicie sesión con Google una vez con internet. Después la lista funciona sin conexión.',
      lastSync: 'Última sincronización', pending: 'Cambios por sincronizar', boat: 'Barco', done: 'listos',
      emptyShop: 'La lista está vacía. Agregue cantidades en “Todos”.', close: 'Cerrar',
      syncError: 'Error al sincronizar',
      newList: 'Nueva lista', tripTitle: 'Nueva lista de compras', oneDay: '1 día', twoDays: '2 días',
      tripHint: '{n} artículos con valor diario se ajustan a valor diario × días (redondeado hacia arriba). Las demás cantidades no cambian. Se borran las marcas.',
      tripDone: 'Lista para {d}: {c} cantidades cambiadas', lastTrip: 'Última lista',
      missing: 'Artículos sin pasillo', missingHint: 'Toque un artículo para poner su pasillo. Sale de esta lista al guardar y se sincroniza con la hoja.',
      missingNone: 'Todos los artículos tienen pasillo.', missingOnList: 'En la lista ahora', missingRest: 'No están en la lista'
    }
  };
  // Translations for values stored in the sheet (sheet keeps the English value)
  var VAL = {
    area:  { 'Meat': ['Meat', 'Carnes'], 'Frozen Food': ['Frozen food', 'Congelados'],
             'Stock Room': ['Stock room', 'Almacén'], 'Liquor Store': ['Liquor store', 'Licorería'] },
    side:  { 'L': ['Left', 'Izquierda'], 'R': ['Right', 'Derecha'] },
    pos:   { 'Meat': ['Meat end', 'Lado carnes'], 'Mid': ['Middle', 'Centro'], 'Cash': ['Cash end', 'Lado cajas'] },
    level: { 'Top': ['Top shelf', 'Arriba'], 'Mid': ['Middle shelf', 'Medio'], 'Middle': ['Middle shelf', 'Medio'],
             'Bot': ['Bottom shelf', 'Abajo'] }
  };
  var PRESETS = {
    area: ['Meat', 'Frozen Food', 'Stock Room', 'Liquor Store'],
    side: ['L', 'R'],
    pos: ['Meat', 'Mid', 'Cash'],
    level: ['Top', 'Mid', 'Bot']
  };
  var POS_ORDER = { 'Meat': 0, 'Mid': 1, 'Cash': 2 };

  // ---------- storage ----------
  function load(k, d) { try { var v = localStorage.getItem('sva.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem('sva.' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }

  var S = {
    items: load('items', []),
    outbox: load('outbox', []),
    checked: load('checked', {}),
    lang: load('lang', (navigator.language || 'en').slice(0, 2) === 'es' ? 'es' : 'en'),
    tab: load('tab', 'shop'),
    hideDone: load('hideDone', false),
    collapsed: load('collapsed', {}),   // isle groups folded on this phone (not synced)
    lastSync: load('lastSync', 0),
    trip: load('trip', null),
    canEdit: load('canEdit', true),     // false: the sheet is shared with this account as viewer
    email: load('email', ''),
    sheetUrl: load('sheetUrl', ''),
    auth: '',                          // '' | 'signin' (needs Google sign-in) | 'not_shared'
    syncing: false, lastError: null, query: ''
  };
  function persist() {
    store('items', S.items); store('outbox', S.outbox); store('checked', S.checked);
    store('lang', S.lang); store('tab', S.tab); store('hideDone', S.hideDone); store('collapsed', S.collapsed); store('lastSync', S.lastSync); store('trip', S.trip);
    store('canEdit', S.canEdit); store('email', S.email); store('sheetUrl', S.sheetUrl);
  }
  try { localStorage.removeItem('sva.cfg'); } catch (e) { }   // 1.x: script URL + app key, no longer used

  // ---------- Google sign-in + the sheet (shared code: google-sheet.js) ----------
  var CFG = window.APP_CONFIG || {};
  var sheet = window.GoogleSheet.connect({
    clientId: CFG.clientId, scriptUrl: CFG.scriptUrl, storagePrefix: 'sva.gs.',
    onSignIn: function () { S.auth = ''; render(); sync(true); },
    onReady: function () { render(); if (!sheet.signedIn()) sheet.signIn(); }
  });
  function signedIn() { return sheet.signedIn() && S.auth !== 'not_shared'; }
  /** False (with a message) when this account may only look at the list. */
  function mayEdit() {
    if (S.canEdit !== false) return true;
    toast(t('viewOnly').replace('{e}', S.email || sheet.email()));
    return false;
  }

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function t(k) { return T[S.lang][k] || T.en[k] || k; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function val(field, v) { var m = VAL[field] && VAL[field][v]; return m ? m[S.lang === 'es' ? 1 : 0] : v; }
  function name(it) { return (S.lang === 'es' ? (it.spa || it.eng) : (it.eng || it.spa)); }
  function otherName(it) { return S.lang === 'es' ? it.eng : it.spa; }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function fmtQty(q) { return (Math.round(num(q) * 100) / 100).toString(); }
  function ago(ts) {
    if (!ts) return t('never');
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return S.lang === 'es' ? 'ahora' : 'just now';
    var m = Math.round(s / 60); if (m < 60) return m + ' min';
    var h = Math.round(m / 60); if (h < 48) return h + ' h';
    return Math.round(h / 24) + (S.lang === 'es' ? ' días' : ' days');
  }
  function toast(msg, action) {   // action: { label, act, id } adds a button (e.g. Undo) and keeps the toast up longer
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    if (action) el.insertAdjacentHTML('beforeend', ' <button type="button" class="toastbtn" data-act="' + esc(action.act) +
      '" data-id="' + esc(action.id) + '">' + esc(action.label) + '</button>');
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, action ? 5000 : 2200);
  }

  /** Items as the server sent them, with this phone's unsynced edits applied on top. */
  function view() {
    var pend = {}, known = {}, extra = [], gone = {};
    S.items.forEach(function (it) { known[it.id] = 1; });
    S.outbox.forEach(function (c) {
      if (c.field === '_delete') { gone[c.id] = 1; return; }
      if (c.field === '_new') { if (!known[c.id]) { var n = { id: c.id }; for (var k in c.value) n[k] = c.value[k]; extra.push(n); } return; }
      (pend[c.id] = pend[c.id] || {})[c.field] = c.value;
    });
    return S.items.concat(extra).filter(function (it) { return !gone[it.id]; }).map(function (it) {
      var p = pend[it.id]; if (!p) return it;
      var o = {}; for (var k in it) o[k] = it[k];
      for (var f in p) o[f] = p[f];
      o._pending = true;
      return o;
    });
  }

  function queue(id, field, value) {
    if (!mayEdit()) { render(); return; }
    S.outbox = S.outbox.filter(function (c) { return !(c.id === id && c.field === field); });
    S.outbox.push({ id: id, field: field, value: value, ts: Date.now() });
    persist(); render(); scheduleSync();
  }

  // ---------- new list (trip length) ----------
  function dailyItems() { return view().filter(function (it) { return num(it.daily) > 0; }); }
  function tripQty(it, days) { return Math.ceil(num(it.daily) * days - 1e-9); }   // round up: no half bottles
  function applyTrip(days) {
    var ts = Date.now(), changed = 0;
    dailyItems().forEach(function (it) {
      var q = tripQty(it, days);
      if (String(it.qty) === String(q)) return;
      S.outbox = S.outbox.filter(function (c) { return !(c.id === it.id && c.field === 'qty'); });
      S.outbox.push({ id: it.id, field: 'qty', value: q, ts: ts });
      changed++;
    });
    S.checked = {};
    S.trip = { days: days, at: ts };
    S.tab = 'shop';
    persist(); $('#main').innerHTML = ''; render(); scheduleSync();
    toast(t('tripDone').replace('{d}', days === 1 ? t('oneDay') : t('twoDays')).replace('{c}', changed));
  }
  function openTrip() {
    var last = S.trip ? (S.trip.days === 1 ? t('oneDay') : t('twoDays')) + ' · ' +
      new Date(S.trip.at).toLocaleDateString(S.lang === 'es' ? 'es' : 'en', { month: 'short', day: 'numeric' }) : '';
    $('#trip').innerHTML = '<form method="dialog" class="sheet">' +
      '<header><h3>' + esc(t('tripTitle')) + '</h3></header>' +
      '<p class="meta">' + esc(t('tripHint').replace('{n}', dailyItems().length)) + '</p>' +
      '<div class="actions trip"><button type="button" class="primary" data-days="1">' + esc(t('oneDay')) + '</button>' +
      '<button type="button" class="primary" data-days="2">' + esc(t('twoDays')) + '</button></div>' +
      '<div class="actions"><button type="button" data-act="close">' + esc(t('cancel')) + '</button></div>' +
      (last ? '<p class="meta">' + esc(t('lastTrip')) + ': ' + esc(last) + '</p>' : '') + '</form>';
    $('#trip').showModal();
  }
  $('#trip').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.days) { $('#trip').close(); applyTrip(Number(b.dataset.days)); }
    else if (b.dataset.act === 'close') $('#trip').close();
  });

  // ---------- grouping ----------
  function groupKey(it) { return it.aisle ? it.aisle + '|' + (it.area || '') : ''; }
  function groupLabel(key) {
    if (!key) return t('needs');
    var p = key.split('|');
    return t('aisle') + ' ' + p[0] + (p[1] ? ' · ' + val('area', p[1]) : '');
  }
  function cmpGroups(a, b) {
    if (!a) return -1; if (!b) return 1;   // "needs aisle" first
    var pa = a.split('|'), pb = b.split('|');
    var na = parseFloat(pa[0]), nb = parseFloat(pb[0]);
    if (isNaN(na) !== isNaN(nb)) return isNaN(na) ? 1 : -1;
    if (na !== nb && !isNaN(na)) return na - nb;
    if (pa[0] !== pb[0]) return pa[0].localeCompare(pb[0]);
    return (pa[1] || '').localeCompare(pb[1] || '');
  }
  function byName(a, b) { return name(a).localeCompare(name(b)); }
  function cmpItems(a, b) {
    var pa = a.pos in POS_ORDER ? POS_ORDER[a.pos] : 1.5, pb = b.pos in POS_ORDER ? POS_ORDER[b.pos] : 1.5;
    if (pa !== pb) return pa - pb;
    return name(a).localeCompare(name(b));
  }

  // ---------- rendering ----------
  function render() {
    document.documentElement.lang = S.lang;
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === S.lang); });
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === S.tab); b.textContent = t(b.dataset.tab);
    });
    renderSync();
    drawMissing();
    var main = $('#main');
    var fab0 = $('#addFab'); if (fab0) fab0.hidden = true;
    if (S.auth === 'not_shared' || (!S.items.length && !signedIn())) {
      main.innerHTML = '<section class="card welcome"><p>' +
        esc(S.auth === 'not_shared' ? t('notShared').replace('{e}', S.email) : t('welcome')) + '</p>' +
        '<div class="gbtn" id="gbtnMain"></div></section>';
      sheet.renderButton($('#gbtnMain'), { lang: S.lang });
      return;
    }
    if (!S.items.length) {
      main.innerHTML = '<section class="card welcome"><p>' + esc(S.syncing ? t('syncing') : (S.lastError ? t('syncError') + ': ' + S.lastError : t('syncing'))) + '</p></section>';
      return;
    }
    var fab = $('#addFab');
    if (fab) { fab.hidden = !(S.tab === 'all' || S.tab === 'compile'); fab.textContent = '＋ ' + t('addItem'); }
    document.body.classList.toggle('has-fab', S.tab === 'all' || S.tab === 'compile');
    if (S.tab === 'all' || S.tab === 'compile') renderAll(main); else renderShop(main);
  }

  function renderSync() {
    var b = $('#syncBtn'), n = S.outbox.length, txt, cls = '';
    if (!signedIn()) { txt = t('signIn'); cls = 'warn'; }
    else if (S.syncing) { txt = t('syncing'); }
    else if (S.lastError && n) { txt = t('offline') + ' · ' + n + ' ' + t('waiting'); cls = 'warn'; }
    else if (n) { txt = n + ' ' + t('waiting'); cls = 'warn'; }
    else if (S.lastError) { txt = t('offline'); cls = 'muted'; }
    else { txt = '✓ ' + ago(S.lastSync); cls = 'ok'; }
    if (S.canEdit === false && signedIn() && cls === 'ok') { txt = t('viewOnlyShort'); }   // the list is up to date; just say it can't be changed
    b.textContent = txt; b.className = 'pill ' + cls;
  }

  function chips(it) {
    var c = [];
    if (it.side) c.push(val('side', it.side));
    if (it.pos) c.push(val('pos', it.pos));
    if (it.level) c.push(val('level', it.level));
    return c.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('');
  }

  function renderShop(main) {
    var list = view().filter(function (it) { return num(it.qty) > 0; });   // view() keeps the sheet's row order
    var newBtn = '<button type="button" class="newlist" data-act="new-list">＋ ' + esc(t('newList')) + '</button>';
    if (!list.length) { main.innerHTML = '<div class="bar">' + newBtn + '</div><p class="empty">' + esc(t('emptyShop')) + '</p>'; return; }
    var doneCount = list.filter(function (it) { return S.checked[it.id]; }).length;
    var groups = {};
    list.forEach(function (it) { (groups[groupKey(it)] = groups[groupKey(it)] || []).push(it); });
    var keys = Object.keys(groups).sort(cmpGroups);

    var h = '<div class="bar">' + newBtn + '<span class="progress"><b>' + doneCount + '</b> / ' + list.length + ' ' + esc(t('done')) + '</span>' +
      '<button type="button" class="link" data-act="toggle-done">' + esc(S.hideDone ? t('showDone') : t('hideDone')) + '</button></div>';
    keys.forEach(function (k) {
      // to buy: the sheet's row order (the sheet follows the walk through the store); checked: A-Z
      var items = groups[k];
      var open = items.filter(function (it) { return !S.checked[it.id]; });
      var got = items.filter(function (it) { return S.checked[it.id]; }).sort(byName);
      var visible = S.hideDone ? open : open.concat(got);
      if (!visible.length) return;
      var left = items.filter(function (it) { return !S.checked[it.id]; }).length;
      var folded = !!S.collapsed[k];
      h += '<section class="group' + (k ? '' : ' needs') + (folded ? ' folded' : '') + '"><h2>' + esc(groupLabel(k)) +
        '<span class="h2r"><span class="count">' + left + '</span>' +
        '<button type="button" class="checkall" data-act="check-all" data-group="' + esc(k) + '">' +
        esc(left ? t('checkAll') : t('uncheckGroup')) + '</button>' +
        '<button type="button" class="checkall add" data-act="add-item" data-group="' + esc(k) + '" aria-label="' + esc(t('addItem')) + '">＋</button>' +
        '<button type="button" class="fold" data-act="fold" data-group="' + esc(k) + '" aria-expanded="' + !folded + '" aria-label="' +
        esc(folded ? t('expand') : t('collapse')) + '" title="' + esc(folded ? t('expand') : t('collapse')) + '">' + (folded ? '▸' : '▾') + '</button></span></h2>';
      if (folded) { h += '</section>'; return; }
      h += '<ul>';
      visible.forEach(function (it, i) {
        var done = !!S.checked[it.id];
        if (done && i === open.length) h += '<li class="subhead">' + esc(t('checkedHdr')) + ' · ' + got.length + '</li>';
        h += '<li class="item' + (done ? ' done' : '') + '" data-id="' + esc(it.id) + '">' +
          '<button type="button" class="check" data-act="check" aria-pressed="' + done + '" aria-label="✓"></button>' +
          '<button type="button" class="body" data-act="edit">' +
          '<span class="name">' + esc(name(it)) + (it._pending ? ' <i class="dot" title="not synced"></i>' : '') + '</span>' +
          '<span class="sub">' + chips(it) + (k ? '' : '<span class="chip add">+ ' + esc(t('aisle')) + '</span>') + '</span>' +
          '</button>' +
          '<span class="stepper mini"><button type="button" data-act="minus" aria-label="−">−</button>' +
          '<b class="qty">' + esc(fmtQty(it.qty)) + (it.unit ? '<small>' + esc(it.unit) + '</small>' : '') + '</b>' +
          '<button type="button" data-act="plus" aria-label="+">+</button></span>' +
          '<button type="button" class="remove" data-act="remove" aria-label="' + esc(t('remove')) + '" title="' + esc(t('remove')) + '">×</button>' +
          '</li>';
      });
      h += '</ul></section>';
    });
    h += '<div class="foot"><button type="button" class="link danger" data-act="clear-checks">' + esc(t('clearChecks')) + '</button></div>';
    main.innerHTML = h;
  }

  function renderAll(main) {
    if (!$('#search', main)) {
      main.innerHTML = '<div class="searchbox"><input id="search" type="search" autocomplete="off" placeholder="' +
        esc(t('search')) + '"><button type="button" class="newlist" data-act="new-list">＋ ' + esc(t('newList')) +
        '</button></div><div id="allList"></div>';
      var s = $('#search'); s.value = S.query;
      s.addEventListener('input', function () { S.query = s.value; renderAllList(); });
    } else {
      $('#search').placeholder = t('search');
    }
    renderAllList();
  }

  function allRow(it) {
    var on = num(it.qty) > 0;
    return '<li class="item' + (on ? '' : ' off') + '" data-id="' + esc(it.id) + '">' +
      '<button type="button" class="body" data-act="edit">' +
      '<span class="name">' + esc(name(it)) + (it._pending ? ' <i class="dot"></i>' : '') + '</span>' +
      '<span class="sub"><span class="chip ' + (it.aisle ? 'aisle' : 'add') + '">' +
      esc(it.aisle ? groupLabel(groupKey(it)) : t('needs')) + '</span>' +
      (on ? '' : '<span class="chip muted">' + esc(t('notOnList')) + '</span>') + '</span></button>' +
      '<span class="stepper"><button type="button" data-act="minus" aria-label="−">−</button>' +
      '<b>' + esc(fmtQty(it.qty)) + '</b>' +
      '<button type="button" data-act="plus" aria-label="+">+</button></span></li>';
  }

  function renderAllList() {
    var box = $('#allList'); if (!box) return;
    var q = S.query.trim().toLowerCase();
    var list = view().filter(function (it) {
      return !q || (it.eng + ' ' + it.spa + ' ' + it.loc).toLowerCase().indexOf(q) >= 0;
    }).sort(byName);
    if (S.tab !== 'compile') { box.innerHTML = '<ul class="all">' + list.map(allRow).join('') + '</ul>'; return; }
    // Compile list: sections by boat location, every item, A-Z inside each section
    var groups = {};
    list.forEach(function (it) { (groups[it.loc || ''] = groups[it.loc || ''] || []).push(it); });
    var keys = Object.keys(groups).sort(function (a, b) { if (!a) return 1; if (!b) return -1; return a.localeCompare(b); });
    box.innerHTML = keys.map(function (k) {
      var onList = groups[k].filter(function (it) { return num(it.qty) > 0; }).length;
      return '<section class="group loc"><h2>' + esc(k || t('noLoc')) + '<span class="h2r"><span class="count">' + onList + ' ' + esc(t('onList')) +
        '</span><button type="button" class="checkall" data-act="add-item" data-loc="' + esc(k) + '">＋ ' + esc(t('add')) + '</button></span></h2><ul>' + groups[k].map(allRow).join('') + '</ul></section>';
    }).join('');
  }

  // ---------- item editor ----------
  var draft = null;
  function openEditor(id) {
    var it = view().filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    draft = { id: id, orig: it, qty: it.qty, aisle: it.aisle, area: it.area, side: it.side, pos: it.pos, level: it.level };
    drawEditor();
    $('#editor').showModal();
  }
  function openAdd(loc, group) {
    var g = (group || '').split('|');   // isle group key "aisle|area" -> pre-fill the isle, leave boat location blank
    draft = { isNew: true, id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), orig: {},
      eng: '', spa: '', loc: loc || '', qty: 1, unit: '', daily: '', aisle: g[0] || '', area: g[1] || '', side: '', pos: '', level: '', err: '' };
    drawEditor();
    $('#editor').showModal();
    var f = $('#editor [data-f=eng]'); if (f) f.focus();
  }
  function distinct(field) {
    var seen = {}, out = [];
    (PRESETS[field] || []).concat(S.items.map(function (i) { return i[field]; })).forEach(function (v) {
      if (v && !seen[v] && !(field === 'level' && v === 'Middle')) { seen[v] = 1; out.push(v); }
    });
    return out;
  }
  function choiceRow(field, options, labeler, allowOther) {
    var cur = draft[field] || '';
    var h = '<div class="choices" data-field="' + field + '">';
    h += '<button type="button" class="opt' + (cur === '' ? ' on' : '') + '" data-v="">' + esc(t('none')) + '</button>';
    var found = cur === '';
    options.forEach(function (o) {
      var on = String(o) === String(cur) || (field === 'level' && cur === 'Middle' && o === 'Mid');
      if (on) found = true;
      h += '<button type="button" class="opt' + (on ? ' on' : '') + '" data-v="' + esc(o) + '">' + esc(labeler(o)) + '</button>';
    });
    if (!found) h += '<button type="button" class="opt on" data-v="' + esc(cur) + '">' + esc(labeler(cur)) + '</button>';
    if (allowOther) h += '<button type="button" class="opt other" data-other="1">' + esc(t('other')) + '</button>';
    return h + '</div>';
  }
  function textField(f, label, extra) {
    return '<label class="lbl" for="nf-' + f + '">' + esc(label) + '</label><input id="nf-' + f + '" data-f="' + f + '" type="text" autocomplete="off" value="' +
      esc(draft[f]) + '"' + (extra || '') + '>';
  }
  function datalist(id, field) {
    return '<datalist id="' + id + '">' + distinct(field).map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
  }
  function drawEditor() {
    var it = draft.orig;
    var maxAisle = 16;
    S.items.forEach(function (i) { var n = parseInt(i.aisle, 10); if (n > maxAisle && n < 60) maxAisle = n; });
    var aisles = []; for (var a = 1; a <= maxAisle; a++) aisles.push(String(a));
    if (draft.isNew) {
      var opt = ' (' + t('optional') + ')';
      $('#editor').innerHTML = '<form method="dialog" class="sheet">' +
        '<header><h3>' + esc(t('addItem')) + '</h3></header>' +
        (draft.err ? '<p class="err">' + esc(draft.err) + '</p>' : '') +
        textField('eng', t('engName')) + textField('spa', t('spaName') + opt) +
        textField('loc', t('boatLoc'), ' list="dl-loc" placeholder="' + esc(t('pickOrType')) + '"') + datalist('dl-loc', 'loc') +
        '<label class="lbl">' + esc(t('qty')) + '</label>' +
        '<div class="stepper big" data-field="qty"><button type="button" data-step="-1">−</button><b>' +
        esc(fmtQty(draft.qty)) + '</b><button type="button" data-step="1">+</button></div>' +
        '<div class="two">' + '<div>' + textField('unit', t('unit') + opt, ' list="dl-unit"') + datalist('dl-unit', 'unit') + '</div>' +
        '<div>' + textField('daily', t('daily') + opt, ' inputmode="decimal"') + '</div></div>' +
        '<label class="lbl">' + esc(t('aisle')) + opt + '</label>' +
        choiceRow('aisle', aisles, function (v) { return v; }, true).replace('class="choices"', 'class="choices grid"') +
        '<label class="lbl">' + esc(t('area')) + '</label>' + choiceRow('area', distinct('area'), function (v) { return val('area', v); }, true) +
        '<label class="lbl">' + esc(t('side')) + '</label>' + choiceRow('side', PRESETS.side, function (v) { return val('side', v); }, false) +
        '<label class="lbl">' + esc(t('pos')) + '</label>' + choiceRow('pos', distinct('pos'), function (v) { return val('pos', v); }, true) +
        '<label class="lbl">' + esc(t('level')) + '</label>' + choiceRow('level', distinct('level'), function (v) { return val('level', v); }, false) +
        '<div class="actions"><button type="button" data-act="cancel">' + esc(t('cancel')) + '</button>' +
        '<button type="button" class="primary" data-act="save">' + esc(t('add')) + '</button></div></form>';
      return;
    }
    var h = '<form method="dialog" class="sheet">' +
      '<header><h3>' + esc(name(it)) + '</h3><p class="alt">' + esc(otherName(it)) +
      (it.loc ? ' · ' + esc(t('boat')) + ': ' + esc(it.loc) : '') + '</p></header>' +
      '<label class="lbl">' + esc(t('qty')) + '</label>' +
      '<div class="stepper big" data-field="qty"><button type="button" data-step="-1">−</button><b>' +
      esc(fmtQty(draft.qty)) + '</b><button type="button" data-step="1">+</button>' +
      (it.unit ? '<small>' + esc(it.unit) + '</small>' : '') + '</div>' +
      '<label class="lbl">' + esc(t('aisle')) + '</label>' +
      choiceRow('aisle', aisles, function (v) { return v; }, true).replace('class="choices"', 'class="choices grid"') +
      '<label class="lbl">' + esc(t('area')) + '</label>' + choiceRow('area', distinct('area'), function (v) { return val('area', v); }, true) +
      '<label class="lbl">' + esc(t('side')) + '</label>' + choiceRow('side', PRESETS.side, function (v) { return val('side', v); }, false) +
      '<label class="lbl">' + esc(t('pos')) + '</label>' + choiceRow('pos', distinct('pos'), function (v) { return val('pos', v); }, true) +
      '<label class="lbl">' + esc(t('level')) + '</label>' + choiceRow('level', distinct('level'), function (v) { return val('level', v); }, false) +
      '<div class="actions"><button type="button" data-act="cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="button" class="primary" data-act="save">' + esc(t('save')) + '</button></div>' +
      '<div class="actions"><button type="button" class="link danger" data-act="delete">' + esc(t('del')) + '</button></div></form>';
    $('#editor').innerHTML = h;
  }
  $('#editor').addEventListener('input', function (e) {
    var f = e.target.dataset && e.target.dataset.f;
    if (f && draft) draft[f] = e.target.value;
  });
  $('#editor').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var dlg = $('#editor');
    if (b.dataset.act === 'cancel') { dlg.close(); return; }
    if (b.dataset.act === 'delete') {
      var nm = name(draft.orig);
      if (!window.confirm(t('delConfirm').replace('{n}', nm))) return;
      var id = draft.id;
      var unsent = S.outbox.some(function (c) { return c.id === id && c.field === '_new'; });
      S.outbox = S.outbox.filter(function (c) { return c.id !== id; });       // drop pending edits for it
      if (!unsent) S.outbox.push({ id: id, field: '_delete', value: '', ts: Date.now() });   // never reached the sheet: nothing to send
      delete S.checked[id];
      persist(); dlg.close(); render(); scheduleSync(); toast(t('deleted') + ': ' + nm); return;
    }
    if (b.dataset.act === 'save' && draft.isNew) {
      var clean = function (v) { return String(v == null ? '' : v).trim(); };
      var eng = clean(draft.eng);
      if (!eng) { draft.err = t('needName'); drawEditor(); return; }
      var dup = view().filter(function (x) { return clean(x.eng).toLowerCase() === eng.toLowerCase(); })[0];
      if (dup) { draft.err = t('exists') + ' ' + dup.eng + (dup.loc ? ' (' + dup.loc + ')' : ''); drawEditor(); return; }
      var dv = clean(draft.daily).replace(',', '.');
      var item = { eng: eng, spa: clean(draft.spa), loc: clean(draft.loc), qty: num(draft.qty), unit: clean(draft.unit),
        daily: dv === '' || isNaN(parseFloat(dv)) ? '' : parseFloat(dv),
        aisle: clean(draft.aisle), area: clean(draft.area), side: clean(draft.side), pos: clean(draft.pos), level: clean(draft.level) };
      S.outbox.push({ id: draft.id, field: '_new', value: item, ts: Date.now() });
      persist(); render(); scheduleSync();
      dlg.close(); toast(t('added') + ': ' + (S.lang === 'es' && item.spa ? item.spa : eng)); return;
    }
    if (b.dataset.act === 'save') {
      ['qty', 'aisle', 'area', 'side', 'pos', 'level'].forEach(function (f) {
        var a = draft[f], o = draft.orig[f];
        if (String(a == null ? '' : a) !== String(o == null ? '' : o)) queue(draft.id, f, a);
      });
      dlg.close(); toast(t('saved')); return;
    }
    if (b.dataset.step) {
      var q = Math.max(0, num(draft.qty) + Number(b.dataset.step));
      draft.qty = q === 0 ? 0 : q; drawEditor(); return;
    }
    var row = b.closest('.choices'); if (!row) return;
    var field = row.dataset.field;
    if (b.dataset.other) {
      var v = window.prompt(t('other'), draft[field] || '');
      if (v !== null) { draft[field] = v.trim(); drawEditor(); }
      return;
    }
    draft[field] = b.dataset.v; drawEditor();
  });

  // ---------- items missing an isle (from Settings; fill them in at the store) ----------
  function missingItems() { return view().filter(function (it) { return !String(it.aisle == null ? '' : it.aisle).trim(); }); }
  var missingDlg = document.createElement('dialog');
  missingDlg.id = 'missing'; document.body.appendChild(missingDlg);
  function drawMissing() {
    if (!missingDlg.open) return;
    var all = missingItems().sort(byName);
    var on = all.filter(function (it) { return num(it.qty) > 0; }), rest = all.filter(function (it) { return !(num(it.qty) > 0); });
    var row = function (it) {
      return '<li class="item' + (num(it.qty) > 0 ? '' : ' off') + '" data-id="' + esc(it.id) + '">' +
        '<button type="button" class="body" data-act="edit">' +
        '<span class="name">' + esc(name(it)) + (it._pending ? ' <i class="dot"></i>' : '') + '</span>' +
        '<span class="sub">' + (it.loc ? '<span class="chip">' + esc(t('boat')) + ': ' + esc(it.loc) + '</span>' : '') +
        (it.area ? '<span class="chip">' + esc(val('area', it.area)) + '</span>' : '') +
        '<span class="chip add">+ ' + esc(t('aisle')) + '</span></span></button>' +
        (num(it.qty) > 0 ? '<span class="qty">' + esc(fmtQty(it.qty)) + (it.unit ? '<small>' + esc(it.unit) + '</small>' : '') + '</span>' : '') +
        '</li>';
    };
    var sec = function (title, list) {
      return list.length ? '<section class="group needs"><h2>' + esc(title) + '<span class="h2r"><span class="count">' + list.length +
        '</span></span></h2><ul>' + list.map(row).join('') + '</ul></section>' : '';
    };
    var y = (missingDlg.querySelector('.missing-list') || {}).scrollTop || 0;
    missingDlg.innerHTML = '<form method="dialog" class="sheet missing">' +
      '<header><h3>' + esc(t('missing')) + ' <span class="count">(' + all.length + ')</span></h3>' +
      '<p class="meta">' + esc(all.length ? t('missingHint') : t('missingNone')) + '</p></header>' +
      '<div class="missing-list">' + sec(t('missingOnList'), on) + sec(t('missingRest'), rest) + '</div>' +
      '<div class="actions"><button type="button" data-act="close">' + esc(t('close')) + '</button></div></form>';
    var box = missingDlg.querySelector('.missing-list'); if (box) box.scrollTop = y;
  }
  function openMissing() { missingDlg.showModal(); drawMissing(); }
  missingDlg.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'close') { missingDlg.close(); return; }
    var li = b.closest('[data-id]');
    if (b.dataset.act === 'edit' && li && mayEdit()) openEditor(li.dataset.id);   // the editor opens on top; saving re-renders this list
  });

  // ---------- settings ----------
  function openSettings() {
    var who = signedIn() ? (S.email || sheet.email()) : '';
    var h = '<form method="dialog" class="sheet">' +
      '<header><h3>' + esc(t('settings')) + '</h3></header>' +
      (who ? '<p>' + esc(t('signedInAs')) + ' <b>' + esc(who) + '</b>' +
        (S.canEdit === false ? '<br><span class="meta">' + esc(t('viewOnly').replace('{e}', who)) + '</span>' : '') + '</p>'
        : '<p>' + esc(S.auth === 'not_shared' ? t('notShared').replace('{e}', S.email) : t('signInHint')) + '</p><div class="gbtn" id="gbtnSettings"></div>') +
      '<p class="meta">' + esc(t('lastSync')) + ': ' + esc(ago(S.lastSync)) + ' · ' + esc(t('pending')) + ': ' + S.outbox.length +
      (S.lastError ? '<br><span class="err">' + esc(t('syncError')) + ': ' + esc(S.lastError) + '</span>' : '') + '</p>' +
      '<div class="actions col">' +
      (who ? '<button type="button" class="primary" data-act="sync-now">' + esc(t('syncNow')) + '</button>' : '') +
      (S.items.length ? '<button type="button" data-act="missing">' + esc(t('missing')) + ' (' + missingItems().length + ')</button>' : '') +
      (who && S.sheetUrl ? '<a class="button" href="' + esc(S.sheetUrl) + '" target="_blank" rel="noopener">' + esc(t('openSheet')) + '</a>' : '') +
      (who ? '<button type="button" data-act="sign-out">' + esc(t('signOut')) + '</button>' : '') +
      '<button type="button" data-act="close">' + esc(t('close')) + '</button>' +
      '<button type="button" class="link danger" data-act="reset">' + esc(t('reset')) + '</button></div>' +
      '<p class="meta">v' + VERSION + '</p></form>';
    $('#settings').innerHTML = h;
    if (!who) sheet.renderButton($('#gbtnSettings'), { lang: S.lang });
    $('#settings').showModal();
  }
  $('#settings').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var dlg = $('#settings'), act = b.dataset.act;
    if (act === 'close') dlg.close();
    if (act === 'missing') { dlg.close(); openMissing(); }
    if (act === 'sync-now') { dlg.close(); sync(true); }
    if (act === 'sign-out') {
      sheet.signOut(); S.auth = 'signin'; S.email = ''; S.canEdit = true; persist(); dlg.close(); render();
    }
    if (act === 'reset' && window.confirm(t('resetConfirm'))) {
      S.items = []; S.outbox = []; S.checked = {}; S.lastSync = 0; persist(); dlg.close(); render(); sync(true);
    }
  });
  // Google sign-in finished while the settings were open
  function closeSettingsIfSignedIn() { var d = $('#settings'); if (d.open && signedIn()) d.close(); }

  // ---------- sync ----------
  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error('Timed out')); }, ms);
      p.then(function (v) { clearTimeout(timer); resolve(v); }, function (e) { clearTimeout(timer); reject(e); });
    });
  }

  var syncTimer = null, syncP = Promise.resolve();
  function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 1500); }

  function sync(manual) {
    if (!sheet.signedIn()) { if (S.auth !== 'not_shared') S.auth = 'signin'; renderSync(); return Promise.resolve(); }
    if (S.syncing) return syncP.then(function () { return S.outbox.length ? sync(manual) : null; });   // wait, then send what's left
    S.syncing = true; renderSync();
    // editors send their queued changes (the answer has the fresh list); viewers and empty outboxes just read
    var batch = S.canEdit === false ? [] : S.outbox.slice();
    var again = false;
    var req = batch.length ? sheet.write({ action: 'sync', changes: batch }) : sheet.read();
    return (syncP = withTimeout(req, 25000).then(function (data) {
      if (!data) throw new Error('Bad response');
      if (!data.ok) {
        if (data.code === 'signin') { S.auth = 'signin'; S.lastError = null; return; }
        if (data.code === 'not_shared') {          // access removed (or never given): drop this phone's copy
          S.auth = 'not_shared'; S.email = data.email || S.email;
          S.items = []; S.outbox = []; S.checked = {}; S.lastSync = 0; S.lastError = null; S.canEdit = true;
          return;
        }
        if (data.code === 'not_editor') {          // can look, not change: these changes can never be saved
          S.canEdit = false; S.email = data.email || S.email; S.outbox = []; again = true;
          toast(t('viewOnly').replace('{e}', S.email));
          return;
        }
        throw new Error(data.error || 'Bad response');
      }
      S.auth = '';
      if (data.user && data.user.email) S.email = data.user.email;
      if (data.sheetUrl) S.sheetUrl = data.sheetUrl;
      if (typeof data.canEdit === 'boolean') S.canEdit = data.canEdit; else if (batch.length) S.canEdit = true;
      S.items = data.items || [];
      var ids = {}; S.items.forEach(function (i) { ids[i.id] = 1; });
      // a new item the sheet did not create (old script) stays queued, with its edits
      var notMade = {}; batch.forEach(function (c) {
        if ((c.field === '_new' && !ids[c.id]) || (c.field === '_delete' && ids[c.id])) notMade[c.id] = 1; });
      S.outbox = S.outbox.filter(function (c) { return batch.indexOf(c) < 0 || notMade[c.id]; });
      if (Object.keys(notMade).length) throw new Error(t('needUpdate'));
      // forget checkmarks for items that no longer exist
      Object.keys(S.checked).forEach(function (id) { if (!ids[id]) delete S.checked[id]; });
      S.lastSync = Date.now(); S.lastError = null;
    }).catch(function (err) {
      S.lastError = (navigator.onLine === false) ? t('offline') : String(err && err.message || err);
      if (manual === true && navigator.onLine !== false) toast(t('syncError') + ': ' + S.lastError);
    }).then(function () {
      S.syncing = false; persist();
      closeSettingsIfSignedIn();
      var active = document.activeElement;
      if (!(active && active.id === 'search')) render(); else { renderSync(); renderAllList(); }
      if (again) return sync(manual);
    }));
  }

  // ---------- events ----------
  var removedQty = {};   // id -> quantity before a one-tap remove (for Undo)
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.closest('dialog')) return;
    if (b.dataset.lang) { S.lang = b.dataset.lang; persist(); $('#main').innerHTML = ''; render(); return; }
    if (b.dataset.tab) { S.tab = b.dataset.tab; persist(); $('#main').innerHTML = ''; render(); window.scrollTo(0, 0); return; }
    if (b.id === 'syncBtn') { if (!signedIn()) openSettings(); else sync(true); return; }
    if (b.id === 'settingsBtn' || b.dataset.act === 'open-settings') { openSettings(); return; }
    var act = b.dataset.act, li = b.closest('[data-id]'), id = li && li.dataset.id;
    if (act === 'check') {
      if (S.checked[id]) delete S.checked[id]; else S.checked[id] = true;
      persist(); render(); return;
    }
    if (act === 'edit') { if (mayEdit()) openEditor(id); return; }
    if (act === 'plus' || act === 'minus') {
      var it = view().filter(function (x) { return x.id === id; })[0];
      var q = Math.max(0, num(it.qty) + (act === 'plus' ? 1 : -1));
      queue(id, 'qty', q); return;
    }
    if (act === 'remove') {   // take it off the list: qty 0 in the sheet, with Undo
      var rit = view().filter(function (x) { return x.id === id; })[0]; if (!rit || !mayEdit()) return;
      removedQty[id] = rit.qty;
      queue(id, 'qty', 0);
      toast(t('removed') + ': ' + name(rit), { label: t('undo'), act: 'undo-remove', id: id }); return;
    }
    if (act === 'undo-remove') {
      if (id in removedQty) { queue(id, 'qty', removedQty[id]); delete removedQty[id]; }
      $('#toast').hidden = true; return;
    }
    if (act === 'fold') {
      var fk = b.dataset.group;
      if (S.collapsed[fk]) delete S.collapsed[fk]; else S.collapsed[fk] = true;
      persist(); render(); return;
    }
    if (act === 'new-list') { if (mayEdit()) openTrip(); return; }
    if (act === 'add-item') { if (mayEdit()) openAdd(b.dataset.loc || '', b.dataset.group || ''); return; }
    if (act === 'check-all') {
      var gk = b.dataset.group;
      var inGroup = view().filter(function (it) { return num(it.qty) > 0 && groupKey(it) === gk; });
      var allDone = inGroup.every(function (it) { return S.checked[it.id]; });
      inGroup.forEach(function (it) { if (allDone) delete S.checked[it.id]; else S.checked[it.id] = true; });
      persist(); render(); return;
    }
    if (act === 'toggle-done') { S.hideDone = !S.hideDone; persist(); render(); return; }
    if (act === 'clear-checks' && window.confirm(t('clearConfirm'))) { S.checked = {}; persist(); render(); }
  });

  window.addEventListener('online', function () { sync(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  setInterval(function () { if (!document.hidden) { if (S.outbox.length) sync(); else renderSync(); } }, 60000);
  setInterval(function () { if (!document.hidden) sync(); }, 5 * 60000);

  // 1.x setup links (#setup=…) are no longer needed: just tidy the address bar
  if (/setup=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* app still works online */ });
  }

  // Self-check: page and script must be the same version. If an update left them mixed, clear the cache and reload once.
  var pageVer = document.querySelector('meta[name="app-version"]');
  pageVer = pageVer && pageVer.content;
  if (pageVer !== VERSION) {
    var tried = false; try { tried = sessionStorage.getItem('sva.fix') === pageVer + '>' + VERSION; } catch (e) { }
    if (!tried && window.caches) {
      try { sessionStorage.setItem('sva.fix', pageVer + '>' + VERSION); } catch (e) { }
      caches.keys().then(function (ks) {   // only SuperValue's caches: the Phoenix and Maintenance apps share this site
        return Promise.all(ks.filter(function (k) { return k.indexOf('sva-') === 0; }).map(function (k) { return caches.delete(k); }));
      })
        .then(function () { location.reload(); });
      return;
    }
  }
  if (!T.en[S.tab]) S.tab = 'shop';

  render();
  sync();
  window.__sva = { S: S, sync: sync, version: VERSION };
})();

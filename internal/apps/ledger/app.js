/* Ledger — a phone-friendly view of the cash books kept in Google Sheets. Each book is one sheet with its own
 * Apps Script (config.js lists them): "Andrew" is the Andrew-Cash tab of the Andrew-Cash sheet; "PHX" is the
 * PHX-Cash sheet, with its ledger tab plus Pig Lovers (PigL-Calcs), Cash count (Cash Calcs) and the Crew tips check.
 * A book whose sheet has a Cash Calcs tab (both do) gets the Cash count screen.
 * One Google sign-in reaches every book; a book whose sheet isn't shared with that account is simply not shown.
 *
 * Ledger: editors add entries, tick Done, edit and delete, with or without internet. Each change is saved on the
 * phone first (the shared outbox, ../google-sheet/offline-sync.js, one per book) and made in the sheet when there
 * is signal, the same way the sheet's own script does it (gas/LedgerApp.gs). A change the sheet refuses waits in a
 * review list. The last copy of each book is kept in localStorage for offline viewing.
 * Pig Lovers, Cash count and Crew tips work the same way: saved on the phone, sent in the same queue, in order. The
 * sheet's own formulas and Stripe then do the rest (gas/phx/PhxApp.gs); their totals show once the sheet has the change.
 * Menus and labels are in English or Spanish; what is written in the sheet is shown as it is. */
(function () {
  'use strict';

  var VERSION = '1.6.1';
  var CFG = window.APP_CONFIG || {};
  var FIRST_ROW = 3;   // a new entry goes to this sheet row (row 2 is the sheet's blank entry row)
  var BOOK_DEFS = (CFG.books || [{ id: 'andrew', name: 'Andrew', scriptUrl: CFG.scriptUrl }]).map(function (d) {
    var p = d.id === 'andrew' ? 'lg.' : 'lg' + d.id + '.';   // Andrew keeps the storage it always had
    return { id: d.id, name: d.name || d.id, scriptUrl: d.scriptUrl || '', prefix: p, gsPrefix: p + 'gs.' };
  });

  // ---------- app-wide storage (each book keeps its own under its prefix) ----------
  var G = 'lg.';
  function load(k, d, p) { try { var v = localStorage.getItem((p || G) + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v, p) { try { if (v === null) localStorage.removeItem((p || G) + k); else localStorage.setItem((p || G) + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

  var urlLang = (new URLSearchParams(location.search).get('lang') || '').toLowerCase();
  var U = {
    lang: urlLang === 'es' || urlLang === 'en' ? urlLang : load('lang', (navigator.language || 'en').slice(0, 2) === 'es' ? 'es' : 'en'),
    book: load('book', BOOK_DEFS[0] && BOOK_DEFS[0].id),
    tab: load('tab', 'all'),             // ledger list: all | pending | accounts
    account: '', query: '', shown: 150
  };
  store('lang', U.lang);
  if (['all', 'pending', 'accounts'].indexOf(U.tab) < 0) U.tab = 'all';

  // ---------- words (menus and labels only; entries are shown as written) ----------
  var T = {
    en: {
      title: 'Ledger', balance: 'Balance', pending: 'pending', nPending: '{n} pending', all: 'All', pendingTab: 'Pending', accounts: 'Accounts',
      search: 'Search account or notes…', allAccounts: 'All accounts', sections_ledger: 'Ledger', sections_pig: 'Pig Lovers', sections_cash: 'Cash count',
      notSetUp: 'The app is not set up yet. See SETUP.md in internal/apps/ledger.',
      notShared: 'No book is shared with {email}.', notSharedHint: 'Sign in with the account the sheets are shared with.', otherAccount: 'Use another account',
      signInTitle: 'Sign in to see the ledger', signInHint: 'Use the Google account the sheets are shared with.',
      noNet: 'No internet and no saved copy yet. Open the app once with internet.', loading: 'Loading…', couldNotLoad: 'Could not load: {e}',
      signInToUpdate: 'Sign in to update · copy from {t}', review: 'Review',
      nNotMade1: '1 change was not made: the sheet was changed meanwhile.', nNotMade: '{n} changes were not made: the sheet was changed meanwhile.',
      draft: 'Row 2 of the sheet has an unfinished entry ({what}). New entries can be added once it is finished or cleared.', noAccount: 'no account', open: 'Open',
      notInSheet: 'Not in the sheet yet', tapDone: 'Pending. Tap to mark done', tapPending: 'Done. Tap to mark pending', doneW: 'Done',
      noMatch: 'No entries match.', noEntries: 'No entries yet.', entry1: '1 entry', entries: '{n} entries', inW: 'In', outW: 'Out', net: 'Net',
      showMore: 'Show more ({n} left)', acctHint: 'Net of Done entries per account (In − Out). Tap one to see its entries.', noAcct: 'No accounts match.', last: 'last',
      saving: 'Saving…', updating: 'Updating…', offline: 'Offline', couldNotSave: 'Could not save', waiting: '{n} waiting', couldNotUpdate: 'Could not update',
      updated: 'Updated {t}', viewOnly: 'view only', justNow: 'just now', minAgo: '{n} min ago', notYet: 'not yet',
      signedInAs: 'Signed in as', waitingSave: '{n} change(s) waiting to be saved to the sheet', saveRefresh: 'Save and refresh now', refreshNow: 'Refresh now',
      openSheet: 'Open the sheet', signOut: 'Sign out', close: 'Close', checkAccess: 'Look for more books', language: 'Language',
      tabW: 'Tab', updatedW: 'Updated', versionW: 'Version', books: 'Books',
      noView: 'You can view the sheet but not edit it. Changes not saved were dropped.', needReview1: 'A change needs your review', needReview: '{n} changes need your review',
      couldNotReach: 'Could not reach the sheet: {e}', outdated: 'The sheet script needs updating (deploy gas/ again)',
      lost: '{n} change(s) are not in the sheet yet and will be lost. Sign out anyway?',
      markedDone: 'Marked done', markedPending: 'Marked pending',
      unfinished: 'Unfinished entry (row 2)', editEntry: 'Edit entry', newEntry: 'New entry', direction: 'Direction', outDr: 'Out ↑ (Dr)', inCr: 'In ↓ (Cr)',
      amount: 'Amount', date: 'Date', account: 'Account', notes: 'Notes', doneCounts: 'Done (counts in the balance)', cancel: 'Cancel', save: 'Save', add: 'Add',
      clearRow2: 'Clear row 2', deleteEntry: 'Delete entry', errAmount: 'Write the amount as a number, like 120 or 45.50.', errDate: 'Pick a date.', errAccount: 'Write the account.',
      errGone: 'This entry is no longer in the list. Close this and open it again.', saved: 'Saved', added: 'Added', onPhone: ' · saved on this phone until there is internet',
      confirmClear: 'Clear the unfinished entry in row 2?', confirmDelete: 'Delete this entry from the sheet?', row2Cleared: 'Row 2 cleared', deleted: 'Deleted', noDate: 'No date',
      rvTitle: 'Changes to review', rvHint: 'The sheet was changed while these were waiting on this phone, so they were not made. Choose what to do with each.',
      rvNew: 'New entry', rvEdit: 'Edit', rvDelete: 'Delete', rvWas: 'Was: ', rvYours: 'Yours: ', rvChanged: 'Someone changed this entry in the sheet meanwhile.',
      rvGone: 'This entry is no longer in the sheet.', rvNow: 'The sheet has now: ', tryAgain: 'Try again', discard: 'Discard', applyMine: 'Apply my change to it',
      keepSheets: 'Keep the sheet\'s', deleteAnyway: 'Delete it anyway', keepIt: 'Keep it',
      queuedW: 'Waiting…', phxWaiting: 'Waiting to be saved to the sheet. The totals update once it is.',
      tipsLastW: 'Last check: {t}', tipsLastBy: '{t} by {who}',
      pigDay: 'Day', pigPpl: 'No of people', pigCard: 'Card payments (gross)', pigStripe: 'Get from Stripe', pigTotal: 'Total sales', pigCardNet: 'Card payments',
      pigPplCard: 'People by card', pigCash: 'Cash payments', pigTips: 'Crew tips', pigToPhx: 'To PHX-Cash', pigOpen: 'Opening balance', pigClose: 'Closing balance',
      pigStripeList: 'Stripe payments', pigNoStripe: 'No Stripe payments in the sheet for this day.', pigPers: 'pers.', pigLog: 'Log it',
      pigLogged: 'Logged in PigL-Log and PHX-Cash.', pigNotLogged: 'Not logged yet.', pigConfirmLog: 'Log the day {d}?\nWrites PigL-Log, the WhatsApp messages and the Pig Lovers entry in PHX-Cash.',
      pigConfirmNew: 'Start a new day on {d}?\nThe Stripe list and messages of {old} are cleared (they stay in PigL-Log if the day was logged).',
      pigMsgs: 'WhatsApp messages', copy: 'Copy', copied: 'Copied', whatsapp: 'WhatsApp', whatsappBiz: 'WhatsApp Business', share: 'Share', shareAdded: 'Added. Share it?', pendingCap: 'Pending', pigSaved: 'Saved in the sheet', pigStripeDone: '{n} Stripe payment(s) for the day',
      pigLoggedToast: 'Logged', pigUnsaved: 'Not saved yet', pigNeedPpl: 'Write the number of people.', pigPrevDay: 'Previous day', pigNextDay: 'Next day',
      cashTotal: 'Total', cashRow: 'Count {n}', cashClear: 'Clear all', cashConfirmClear: 'Clear every count?', cashSaved: 'Count saved',
      tips: 'Check crew tips', tipsTitle: 'Crew tips (Stripe, last 3 days)', tipsStripe: 'Stripe', tipsSheet: 'PHX-Cash', tipsAdded: 'Added',
      tipsNone: 'PHX-Cash matches Stripe. Nothing added.', tipsSome: '{n} pending entry(ies) added to PHX-Cash. Tick Done once the tips are paid out.'
    },
    es: {
      title: 'Libro', balance: 'Saldo', pending: 'pendiente', nPending: '{n} pendientes', all: 'Todo', pendingTab: 'Pendientes', accounts: 'Cuentas',
      search: 'Buscar cuenta o notas…', allAccounts: 'Todas las cuentas', sections_ledger: 'Libro', sections_pig: 'Pig Lovers', sections_cash: 'Conteo',
      notSetUp: 'La app aún no está configurada. Ver SETUP.md en internal/apps/ledger.',
      notShared: 'Ningún libro está compartido con {email}.', notSharedHint: 'Entra con la cuenta con la que se comparten las hojas.', otherAccount: 'Usar otra cuenta',
      signInTitle: 'Entra para ver el libro', signInHint: 'Usa la cuenta de Google con la que se comparten las hojas.',
      noNet: 'Sin internet y sin copia guardada. Abre la app una vez con internet.', loading: 'Cargando…', couldNotLoad: 'No se pudo cargar: {e}',
      signInToUpdate: 'Entra para actualizar · copia de {t}', review: 'Revisar',
      nNotMade1: '1 cambio no se hizo: la hoja cambió mientras tanto.', nNotMade: '{n} cambios no se hicieron: la hoja cambió mientras tanto.',
      draft: 'La fila 2 de la hoja tiene una entrada sin terminar ({what}). Se podrán añadir entradas cuando se termine o se borre.', noAccount: 'sin cuenta', open: 'Abrir',
      notInSheet: 'Aún no está en la hoja', tapDone: 'Pendiente. Toca para marcar hecho', tapPending: 'Hecho. Toca para marcar pendiente', doneW: 'Hecho',
      noMatch: 'Ninguna entrada coincide.', noEntries: 'Aún no hay entradas.', entry1: '1 entrada', entries: '{n} entradas', inW: 'Entra', outW: 'Sale', net: 'Neto',
      showMore: 'Ver más (quedan {n})', acctHint: 'Neto de las entradas hechas por cuenta (Entra − Sale). Toca una para ver sus entradas.', noAcct: 'Ninguna cuenta coincide.', last: 'última',
      saving: 'Guardando…', updating: 'Actualizando…', offline: 'Sin conexión', couldNotSave: 'No se pudo guardar', waiting: '{n} en espera', couldNotUpdate: 'No se pudo actualizar',
      updated: 'Actualizado {t}', viewOnly: 'solo lectura', justNow: 'ahora', minAgo: 'hace {n} min', notYet: 'aún no',
      signedInAs: 'Has entrado como', waitingSave: '{n} cambio(s) esperando a guardarse en la hoja', saveRefresh: 'Guardar y actualizar', refreshNow: 'Actualizar ahora',
      openSheet: 'Abrir la hoja', signOut: 'Salir', close: 'Cerrar', checkAccess: 'Buscar más libros', language: 'Idioma',
      tabW: 'Pestaña', updatedW: 'Actualizado', versionW: 'Versión', books: 'Libros',
      noView: 'Puedes ver la hoja pero no editarla. Los cambios sin guardar se descartaron.', needReview1: 'Un cambio necesita tu revisión', needReview: '{n} cambios necesitan tu revisión',
      couldNotReach: 'No se pudo llegar a la hoja: {e}', outdated: 'Hay que actualizar el script de la hoja (desplegar gas/ otra vez)',
      lost: '{n} cambio(s) aún no están en la hoja y se perderán. ¿Salir de todos modos?',
      markedDone: 'Marcado hecho', markedPending: 'Marcado pendiente',
      unfinished: 'Entrada sin terminar (fila 2)', editEntry: 'Editar entrada', newEntry: 'Nueva entrada', direction: 'Dirección', outDr: 'Sale ↑ (Dr)', inCr: 'Entra ↓ (Cr)',
      amount: 'Importe', date: 'Fecha', account: 'Cuenta', notes: 'Notas', doneCounts: 'Hecho (cuenta en el saldo)', cancel: 'Cancelar', save: 'Guardar', add: 'Añadir',
      clearRow2: 'Borrar fila 2', deleteEntry: 'Eliminar entrada', errAmount: 'Escribe el importe como número, p. ej. 120 o 45.50.', errDate: 'Elige una fecha.', errAccount: 'Escribe la cuenta.',
      errGone: 'Esta entrada ya no está en la lista. Cierra y ábrela otra vez.', saved: 'Guardado', added: 'Añadido', onPhone: ' · guardado en este teléfono hasta que haya internet',
      confirmClear: '¿Borrar la entrada sin terminar de la fila 2?', confirmDelete: '¿Eliminar esta entrada de la hoja?', row2Cleared: 'Fila 2 borrada', deleted: 'Eliminado', noDate: 'Sin fecha',
      rvTitle: 'Cambios por revisar', rvHint: 'La hoja cambió mientras estos cambios esperaban en el teléfono, así que no se hicieron. Elige qué hacer con cada uno.',
      rvNew: 'Nueva entrada', rvEdit: 'Edición', rvDelete: 'Eliminación', rvWas: 'Antes: ', rvYours: 'Tuyo: ', rvChanged: 'Alguien cambió esta entrada en la hoja mientras tanto.',
      rvGone: 'Esta entrada ya no está en la hoja.', rvNow: 'La hoja tiene ahora: ', tryAgain: 'Intentar otra vez', discard: 'Descartar', applyMine: 'Aplicar mi cambio',
      keepSheets: 'Dejar la de la hoja', deleteAnyway: 'Eliminar igualmente', keepIt: 'Dejarla',
      queuedW: 'En espera…', phxWaiting: 'Esperando para guardarse en la hoja. Los totales se actualizan después.',
      tipsLastW: 'Última revisión: {t}', tipsLastBy: '{t} por {who}',
      pigDay: 'Día', pigPpl: 'n.º pers.', pigCard: 'P. bruto de tarjeta', pigStripe: 'Traer de Stripe', pigTotal: 'Ventas totales', pigCardNet: 'P. de tarjeta',
      pigPplCard: 'n.º pers. tarjeta', pigCash: 'Pagos en efectivo', pigTips: 'Propinas tripulación', pigToPhx: 'A PHX-Cash', pigOpen: 'Saldo inicial', pigClose: 'Saldo final',
      pigStripeList: 'Pagos de Stripe', pigNoStripe: 'No hay pagos de Stripe en la hoja para este día.', pigPers: 'pers.', pigLog: 'Registrar',
      pigLogged: 'Registrado en PigL-Log y PHX-Cash.', pigNotLogged: 'Aún no registrado.', pigConfirmLog: '¿Registrar el día {d}?\nEscribe PigL-Log, los mensajes de WhatsApp y la entrada Pig Lovers en PHX-Cash.',
      pigConfirmNew: '¿Empezar un día nuevo el {d}?\nSe borran la lista de Stripe y los mensajes del {old} (quedan en PigL-Log si el día se registró).',
      pigMsgs: 'Mensajes de WhatsApp', copy: 'Copiar', copied: 'Copiado', whatsapp: 'WhatsApp', whatsappBiz: 'WhatsApp Business', share: 'Compartir', shareAdded: 'Añadido. ¿Compartirlo?', pendingCap: 'Pendiente', pigSaved: 'Guardado en la hoja', pigStripeDone: '{n} pago(s) de Stripe del día',
      pigLoggedToast: 'Registrado', pigUnsaved: 'Sin guardar', pigNeedPpl: 'Escribe el número de personas.', pigPrevDay: 'Día anterior', pigNextDay: 'Día siguiente',
      cashTotal: 'Total', cashRow: 'Conteo {n}', cashClear: 'Borrar todo', cashConfirmClear: '¿Borrar todos los conteos?', cashSaved: 'Conteo guardado',
      tips: 'Revisar propinas', tipsTitle: 'Propinas (Stripe, últimos 3 días)', tipsStripe: 'Stripe', tipsSheet: 'PHX-Cash', tipsAdded: 'Añadido',
      tipsNone: 'PHX-Cash coincide con Stripe. No se añadió nada.', tipsSome: '{n} entrada(s) pendiente(s) añadida(s) a PHX-Cash. Marca Hecho cuando se paguen las propinas.'
    }
  };
  function t(k, v) {
    var s = (T[U.lang] && T[U.lang][k]) || T.en[k] || k;
    if (v) Object.keys(v).forEach(function (x) { s = s.split('{' + x + '}').join(v[x]); });
    return s;
  }

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function online() { return navigator.onLine !== false; }
  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 3200);
  }
  function num(v) { return v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v); }
  /** $1,234 (cents only when there are some), with a sign when asked */
  function money(v, sign) {
    var n = Math.round(num(v) * 100) / 100, a = Math.abs(n);
    var s = a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (n < 0 ? '−' : sign && n > 0 ? '+' : '') + '$' + s;
  }
  function amountOf(e) { return num(e['in']) - num(e.out); }      // + in, − out
  function counted(e) { return e && e.done ? amountOf(e) : 0; }   // what it adds to the balance
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  var D = window.LedgerDates;   // dates.js: dd-Mon-yy, the sheet's dd-mmm-yy
  function addDays(s, n) { var d = D.parseYmd(s) || new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtDay(s) { return D.day(s, U.lang) || s || t('noDate'); }       // Tue 09-Dec-26
  function fmtTime(ts) { return D.time(ts, U.lang); }                       // 09-Dec-26 3:45 PM
  /** A native date picker (value yyyy-mm-dd) that shows its date as dd-Mon-yy: the field's own text is hidden
   *  and a span on top shows it (dfieldSync keeps it current). Tapping still opens the phone's picker. */
  function dateField(name, value, ro) {
    return '<span class="dfield"><input name="' + name + '" type="date" value="' + esc(value) + '"' + (ro || '') + '>' +
      '<span class="dshow" aria-hidden="true">' + esc(D.date(value, U.lang) || 'dd-mmm-yy') + '</span></span>';
  }
  function dfieldSync(el) {
    var s = el && el.parentNode && el.parentNode.classList.contains('dfield') && el.nextElementSibling;
    if (s) s.textContent = D.date(el.value, U.lang) || 'dd-mmm-yy';
  }
  function ago(ts) {
    if (!ts) return t('notYet');
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return t('justNow');
    var m = Math.round(s / 60); if (m < 60) return t('minAgo', { n: m });
    return fmtTime(ts);
  }
  function wasOf(e) { return { date: e.date, account: e.account, notes: e.notes, out: e.out, 'in': e['in'], done: !!e.done }; }
  /** The values that name an entry (as the script's lgKey_). */
  function keyOf(e) {
    var n = function (v) { return v === '' || v == null ? '' : Math.round(num(v) * 100) / 100; };
    return JSON.stringify([String(e.date || ''), String(e.account || '').trim(), String(e.notes || '').trim(), n(e.out), n(e['in']), !!e.done]);
  }
  function summary(e) { return e ? [fmtDay(e.date), e.account || '—', money(amountOf(e), true) + (e.done ? '' : ' (' + t('pending') + ')'), e.notes].filter(Boolean).join(' · ') : ''; }

  // ---------- books ----------
  var books = [], B = null;   // B: the book on screen
  var LEDGER_OPS = ['add', 'edit', 'delete'];
  function bookById(id) { return books.filter(function (b) { return b.id === id; })[0]; }
  /** Books this account can open (not refused by their sheet), in config order. */
  function visible() { return books.filter(function (b) { return b.def.scriptUrl && !b.blocked; }); }
  function isPhx(b) { return !!(b && b.S.data && b.S.data.pig); }
  /** The screens of book b: the ledger, plus Pig Lovers (PHX) and Cash count (any sheet with a Cash Calcs tab). */
  function sectionsOf(b) {
    var d = b && b.S.data, out = ['ledger'];
    if (d && d.pig) out.push('pig');
    if (d && d.cash) out.push('cash');
    return out;
  }

  function makeBook(def) {
    var b = { id: def.id, def: def, P: def.prefix, view: null, pigDraft: null, cashDraft: null };
    b.S = { data: load('data', null, def.prefix), state: 'idle', section: load('section', 'ledger', def.prefix) };
    b.blocked = load('blocked', '', def.prefix);   // the account this sheet refused ('' = none)
    b.sheet = GoogleSheet.connect({
      clientId: CFG.clientId, scriptUrl: def.scriptUrl, storagePrefix: def.gsPrefix,
      onSignIn: function (email) {
        if (b.blocked && b.blocked !== email) setBlocked(b, '');
        if (b.S.state === 'signin' || b.S.state === 'not_shared') b.S.state = 'idle';
        refresh(b);
      },
      onReady: function () { onGoogleReady(); }
    });
    b.box = OfflineSync.create({
      sheet: b.sheet, prefix: def.prefix,
      canWrite: function () { return !b.S.data || b.S.data.canEdit !== false; },
      take: function (res, sent) { take(b, res); done(b, res, sent || []); },
      onAccess: function (code, res) {
        if (code === 'signin') { b.S.state = 'signin'; if (!b.blocked) b.sheet.signIn(); }
        else if (code === 'not_shared') refused(b, res.email || '');
        else if (code === 'not_editor') {
          if (b.S.data) { b.S.data.canEdit = false; store('data', b.S.data, b.P); }
          if (b === B) toast(t('noView'));
        }
        changed(b);
      },
      onStatus: function () { changed(b); if (b === B) renderSync(); },
      onError: function (msg, manual) { if (!b.S.data || manual) b.S.state = 'error'; if (manual && b === B) toast(t('couldNotReach', { e: msg })); },
      onDone: function (manual) {
        if (b.S.state === 'error' && !b.box.lastError) b.S.state = 'idle';
        var before = b.reviewCount; b.reviewCount = b.box.review().length;
        if (b === B) {
          if (b.reviewCount > before) toast(b.reviewCount - before === 1 ? t('needReview1') : t('needReview', { n: b.reviewCount - before }));
          else if (manual && !b.box.lastError && b.S.state === 'idle') toast(t('updated', { t: t('justNow') }));
        }
        changed(b); render(); b.rv.redraw();
      },
      texts: { offline: function () { return t('offline'); }, outdated: function () { return t('outdated'); } },
      refreshEvery: 5 * 60000, visibleAfter: 60000
    });
    b.reviewCount = b.box.review().length;
    b.rv = reviewDialog(b);
    return b;
  }

  /** A good answer from the sheet: keep it. Answers to single actions carry only what they changed. */
  function take(b, res) {
    var old = b.S.data || {};
    var d = {
      entries: res.entries || old.entries || [],
      canEdit: res.canEdit === undefined ? !!old.canEdit : !!res.canEdit,   // write answers don't repeat canEdit
      sheetUrl: res.sheetUrl || old.sheetUrl || '', tab: res.tab || old.tab || ''
    };
    if (res.pig || old.pig) d.pig = res.pig || old.pig;
    if (res.cash || old.cash) d.cash = res.cash || old.cash;
    if (res.tipsLast !== undefined || old.tipsLast) d.tipsLast = res.tipsLast !== undefined ? res.tipsLast : old.tipsLast;
    b.S.data = d; b.S.state = 'idle';
    if (b.pigDraft && !pigDirty(b)) b.pigDraft = null;     // typing that is now the same as the sheet: nothing left to save
    if (b.cashDraft && !cashDirty(b)) b.cashDraft = null;
    store('data', d, b.P); changed(b);
  }
  function setBlocked(b, email) { b.blocked = email; store('blocked', email || null, b.P); }
  /** The sheet is not shared with this account: hide the book, drop its copy (money: don't leave one behind). */
  function refused(b, email) {
    setBlocked(b, email || b.sheet.email() || '?');
    b.S.state = 'not_shared'; b.S.data = null; store('data', null, b.P);
    b.box.clear(); b.box.forget();
    pickBook();
  }
  /** The book on screen: the chosen one if this account can open it, else the first one it can. */
  function pickBook() {
    var vis = visible();
    var b = bookById(U.book);
    if (!b || vis.indexOf(b) < 0) b = vis[0] || books[0] || null;
    if (b !== B) { B = b; U.account = ''; U.query = ''; U.shown = 150; var s = $('#search'); if (s) s.value = ''; }
  }
  function switchBook(id) {
    U.book = id; store('book', id); pickBook();
    render(); window.scrollTo(0, 0);
    if (B && Date.now() - B.box.lastSync > 60000) refresh(B);
  }

  // ---------- the list: the sheet's copy with this phone's unsent changes on top ----------
  function findIn(list, row, was) {
    var key = keyOf(was), hit = null;
    list.forEach(function (e) { if (!hit && e.row === row && !e._add && keyOf(e) === key) hit = e; });
    if (!hit) {
      var same = list.filter(function (e) { return !e._add && keyOf(e) === key; });
      if (same.length === 1) hit = same[0];
    }
    return hit;
  }
  /** Every entry of book b, newest first, as it will be once the queued changes are made. Each has `shown` (its
   *  running balance with those changes); changed ones have _op (the op that changed them last) and _was. */
  function entries(b) {
    b = b || B;
    if (!b) return [];
    if (b.view) return b.view;
    var list = ((b.S.data && b.S.data.entries) || []).map(function (e) { return Object.assign({}, e); });
    b.box.ops().forEach(function (op) {
      if (LEDGER_OPS.indexOf(op.action) < 0) return;   // a PHX change (Pig Lovers, Cash count, Crew tips)
      if (op.action === 'add') {
        var at = list.length && list[0].draft ? 1 : 0;   // under the unfinished row 2, if any
        list.splice(at, 0, Object.assign({ row: 'n' + op.id, balance: '', _add: op.id, _op: op }, op.entry));
        return;
      }
      var e = (op.added && list.filter(function (x) { return x._add === op.added; })[0]) || findIn(list, op.row, op.was);
      if (!e) return;
      if (!e._was) e._was = wasOf(e);
      e._op = op;
      if (op.action === 'edit') Object.assign(e, op.entry);
      else e._gone = true;
    });
    var delta = 0, below = null;
    for (var i = list.length - 1; i >= 0; i--) {
      var x = list[i];
      if (x.draft) continue;
      if (x._add) { delta += counted(x); x.shown = (below === null ? 0 : below) + counted(x); }
      else {
        if (x._was) delta += (x._gone ? 0 : counted(x)) - counted(x._was);
        x.shown = num(x.balance) + delta;
      }
      if (!x._gone) below = x.shown;
    }
    b.view = list.filter(function (e) { return !e._gone; });
    return b.view;
  }
  function changed(b) { if (b) b.view = null; else books.forEach(function (x) { x.view = null; }); }
  function canEdit() { return !!(B && B.S.data && B.S.data.canEdit); }

  /** Accounts in use, most used first: [{ name, n, net, pendingNet, last }] */
  function accounts() {
    var by = {};
    entries().forEach(function (e) {
      if (!e.account) return;
      var k = e.account.toLowerCase(), a = by[k];
      if (!a) a = by[k] = { name: e.account, n: 0, net: 0, pendingNet: 0, pending: 0, last: e.date };
      a.n++;
      if (e.done) a.net += amountOf(e); else { a.pendingNet += amountOf(e); a.pending++; }
      if (e.date > a.last) a.last = e.date;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
  }

  function matches(e) {
    if (U.account && (e.account || '').toLowerCase() !== U.account.toLowerCase()) return false;
    if (U.tab === 'pending' && e.done) return false;
    if (!U.query) return true;
    var q = U.query.toLowerCase();
    return [e.account, e.notes, e.date, fmtDay(e.date), money(e.out), money(e['in'])]
      .some(function (v) { return v && String(v).toLowerCase().indexOf(q) >= 0; });
  }

  // ---------- rendering ----------
  function section() {
    var s = B && B.S.section;
    return sectionsOf(B).indexOf(s) >= 0 ? s : 'ledger';
  }

  function renderChrome() {
    document.documentElement.lang = U.lang;
    document.title = t('title');
    var vis = visible();
    $('#title').textContent = B && B.S.data ? B.def.name : t('title');
    $('#title').hidden = vis.length > 1;
    var bk = $('#books');
    bk.hidden = vis.length < 2;
    bk.innerHTML = vis.map(function (b) {
      var on = b === B;
      return '<button type="button" data-book="' + esc(b.id) + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + esc(b.def.name) + '</button>';
    }).join('');
    $('#search').placeholder = t('search');
    document.querySelectorAll('#tabs [data-tab]').forEach(function (x) {
      x.textContent = t({ all: 'all', pending: 'pendingTab', accounts: 'accounts' }[x.dataset.tab]);
      var on = x.dataset.tab === U.tab; x.classList.toggle('on', on); x.setAttribute('aria-selected', on);
    });
    var sec = $('#sections'), secs = sectionsOf(B);
    sec.hidden = secs.length < 2;
    sec.innerHTML = secs.length < 2 ? '' : secs.map(function (s) {
      var on = s === section();
      return '<button type="button" data-section="' + s + '" class="' + (on ? 'on' : '') + '" aria-selected="' + on + '">' + esc(t('sections_' + s)) + '</button>';
    }).join('');
  }

  function render() {
    pickBook();
    renderChrome();
    renderSync();
    var main = $('#main');
    var ready = !!(B && B.S.data);
    var led = ready && section() === 'ledger';
    $('#summary').hidden = $('#filters').hidden = $('#tabs').hidden = !led;
    $('#addFab').hidden = !(led && canEdit());

    if (!CFG.clientId || !BOOK_DEFS.some(function (d) { return d.scriptUrl; })) { main.innerHTML = '<p class="msg">' + esc(t('notSetUp')) + '</p>'; return; }
    if (!visible().length) {
      var who = (books.filter(function (b) { return b.blocked; })[0] || {}).blocked || '';
      main.innerHTML = '<div class="msg card"><p><strong>' + esc(t('notShared', { email: who })) + '</strong></p>' +
        '<p>' + esc(t('notSharedHint')) + '</p><div id="gbtn"></div>' +
        '<p><button type="button" class="btn" data-act="switch">' + esc(t('otherAccount')) + '</button></p></div>';
      renderButton(); return;
    }
    if (!ready) {
      if (B.S.state === 'signin' || !B.sheet.signedIn()) {
        main.innerHTML = '<div class="msg card"><p><strong>' + esc(t('signInTitle')) + '</strong></p>' +
          '<p>' + esc(t('signInHint')) + '</p><div id="gbtn"></div></div>';
        renderButton();
      } else if (!online()) main.innerHTML = '<p class="msg">' + esc(t('noNet')) + '</p>';
      else main.innerHTML = '<p class="msg">' + esc(B.S.state === 'error' ? t('couldNotLoad', { e: B.box.lastError }) : t('loading')) + '</p>';
      return;
    }

    var html = '';
    if (B.S.state === 'signin') html += '<div class="banner"><span>' + esc(t('signInToUpdate', { t: fmtTime(B.box.lastSync) })) + '</span><div id="gbtn"></div></div>';
    if (section() === 'pig') html += pigHtml();
    else if (section() === 'cash') html += cashHtml();
    else html += ledgerHtml();
    main.innerHTML = html;
    if (B.S.state === 'signin') renderButton();
  }

  function ledgerHtml() {
    renderSummary();
    renderFilters();
    var html = '';
    var nRev = B.box.review().length;
    if (nRev) html += '<div class="banner warn"><span>' + esc(nRev === 1 ? t('nNotMade1') : t('nNotMade', { n: nRev })) +
      '</span><button type="button" class="btn small primary" data-act="review">' + esc(t('review')) + '</button></div>';
    var draft = entries().filter(function (e) { return e.draft; })[0];
    if (draft) html += '<div class="banner warn"><span>' + esc(t('draft', { what: [draft.account, draft.notes].filter(Boolean).join(' · ') || t('noAccount') })) +
      '</span>' + (canEdit() ? '<button type="button" class="btn small" data-act="open" data-row="2">' + esc(t('open')) + '</button>' : '') + '</div>';
    if (isPhx(B) && U.tab !== 'accounts') {
      var tl = B.S.data.tipsLast, tq = queued(B, 'crewTips');
      if (canEdit() || tl) html += '<div class="tools">' + (canEdit() ? '<button type="button" class="btn small" data-act="tips"' + (tq ? ' disabled' : '') + '>' +
        esc(tq ? t('queuedW') : t('tips')) + '</button>' : '') +
        (tl ? '<button type="button" class="linkish" data-act="tips-last">' + esc(t('tipsLastW', { t: fmtTime(tl.at) })) + '</button>' : '') + '</div>';
    }
    html += U.tab === 'accounts' ? accountsHtml() : listHtml();
    return html;
  }

  function renderSummary() {
    var es = entries().filter(function (e) { return !e.draft; });
    var top = es[0], bal = top ? top.shown : 0;
    var pend = es.filter(function (e) { return !e.done; });
    var pendNet = pend.reduce(function (s, e) { return s + amountOf(e); }, 0);
    var h = '<div class="bal"><span class="lbl">' + esc(t('balance')) + '</span><span class="big">' + esc(money(bal)) + '</span></div>';
    if (pend.length) h += '<button type="button" class="pend" data-tab="pending"><span class="lbl">' + esc(t('nPending', { n: pend.length })) + '</span>' +
      '<span>' + esc(money(pendNet, true)) + '</span><span class="lbl">→ ' + esc(money(bal + pendNet)) + '</span></button>';
    $('#summary').innerHTML = h;
  }

  function renderFilters() {
    var sel = $('#accountSel'), list = accounts();
    if (U.account && !list.some(function (a) { return a.name.toLowerCase() === U.account.toLowerCase(); })) U.account = '';
    sel.innerHTML = '<option value="">' + esc(t('allAccounts')) + '</option>' + list.map(function (a) {
      return '<option value="' + esc(a.name) + '"' + (a.name.toLowerCase() === U.account.toLowerCase() ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('');
    sel.classList.toggle('on', !!U.account);
  }

  function entryHtml(e) {
    var amt = amountOf(e), cls = amt > 0 ? 'in' : amt < 0 ? 'out' : 'zero';
    var ed = canEdit();
    var unsent = e._op ? ' <i class="dot" title="' + esc(t('notInSheet')) + '"></i>' : '';
    return '<li class="entry' + (e.done ? '' : ' pending') + (e.draft ? ' draft' : '') + (e._op ? ' unsent' : '') + '" data-row="' + esc(e.row) + '">' +
      (ed && !e.draft ? '<button type="button" class="done' + (e.done ? ' on' : '') + '" data-act="done" data-row="' + esc(e.row) + '" aria-label="' +
        esc(e.done ? t('tapPending') : t('tapDone')) + '" aria-pressed="' + e.done + '">' + '</button>'
        : '<span class="done ro' + (e.done ? ' on' : '') + '" aria-label="' + esc(e.done ? t('doneW') : t('pending')) + '">' + '</span>') +
      '<div class="body"' + (ed ? ' data-act="open" data-row="' + esc(e.row) + '" role="button" tabindex="0"' : '') + '>' +
        '<div class="l1"><span class="acc">' + esc(e.account || '—') + unsent + '</span><span class="amt ' + cls + '">' + (amt ? esc(money(amt, true)) : '$0') + '</span></div>' +
        '<div class="l2"><span class="notes">' + esc(e.notes) + (e.done ? '' : (e.notes ? ' · ' : '') + '<em>' + esc(t('pending')) + '</em>') + '</span>' +
        (!e.draft && (e._op || e.balance !== '') ? '<span class="run">' + esc(money(e.shown)) + '</span>' : '') + '</div>' +
      '</div></li>';
  }

  function listHtml() {
    var list = entries().filter(function (e) { return !e.draft && matches(e); });
    if (!list.length) return '<p class="msg">' + esc(entries().length ? t('noMatch') : t('noEntries')) + '</p>';
    var more = list.length > U.shown, html = '', day = null, open = false;
    if (U.account || U.query || U.tab === 'pending') {
      var tIn = 0, tOut = 0;
      list.forEach(function (e) { tIn += num(e['in']); tOut += num(e.out); });
      html += '<div class="totals"><span>' + esc(list.length === 1 ? t('entry1') : t('entries', { n: list.length })) + '</span>' +
        '<span class="in">' + esc(t('inW')) + ' ' + esc(money(tIn)) + '</span><span class="out">' + esc(t('outW')) + ' ' + esc(money(tOut)) + '</span>' +
        '<span>' + esc(t('net')) + ' <strong>' + esc(money(tIn - tOut, true)) + '</strong></span></div>';
    }
    list.slice(0, U.shown).forEach(function (e) {
      if (e.date !== day) {
        if (open) html += '</ul></section>';
        day = e.date; open = true;
        html += '<section class="day"><h2>' + esc(fmtDay(e.date)) + '</h2><ul>';
      }
      html += entryHtml(e);
    });
    if (open) html += '</ul></section>';
    if (more) html += '<p class="more"><button type="button" class="btn" data-act="more">' + esc(t('showMore', { n: list.length - U.shown })) + '</button></p>';
    return html;
  }

  function accountsHtml() {
    var list = accounts().filter(function (a) { return !U.query || a.name.toLowerCase().indexOf(U.query.toLowerCase()) >= 0; });
    if (!list.length) return '<p class="msg">' + esc(t('noAcct')) + '</p>';
    return '<p class="hint">' + esc(t('acctHint')) + '</p><ul class="accts">' + list.map(function (a) {
      return '<li><button type="button" data-act="pick" data-acc="' + esc(a.name) + '"><span class="acc">' + esc(a.name) + '</span>' +
        '<span class="n">' + a.n + ' · ' + esc(t('last')) + ' ' + esc(fmtDay(a.last)) + (a.pending ? ' · ' + esc(t('nPending', { n: a.pending })) : '') + '</span>' +
        '<span class="amt ' + (a.net > 0 ? 'in' : a.net < 0 ? 'out' : 'zero') + '">' + esc(money(a.net, true)) + '</span></button></li>';
    }).join('') + '</ul>';
  }

  function renderSync() {
    var el = $('#syncBtn');
    if (!B) { el.hidden = true; return; }
    var txt = '', cls = 'pill', box = B.box, n = box.ops().length;
    if (box.syncing) { txt = n ? t('saving') : t('updating'); cls += ' busy'; }
    else if (!B.S.data) txt = '';
    else if (n) { txt = (!online() ? t('offline') + ' · ' : box.lastError ? t('couldNotSave') + ' · ' : '') + t('waiting', { n: n }); cls += ' warn'; }
    else if (!online()) { txt = t('offline') + ' · ' + fmtTime(box.lastSync); cls += ' warn'; }
    else if (B.S.state === 'error') { txt = t('couldNotUpdate') + ' · ' + ago(box.lastSync); cls += ' warn'; }
    else txt = t('updated', { t: ago(box.lastSync) });
    if (B.S.data && !canEdit() && txt && !box.syncing) txt += ' · ' + t('viewOnly');
    el.textContent = txt; el.className = cls; el.hidden = !txt;
  }

  function renderAccount() {
    var who = B ? B.sheet.email() : '', d = (B && B.S.data) || {}, n = B ? B.box.ops().length : 0;
    $('#acct').innerHTML = '<form method="dialog" class="sheet">' +
      (who ? '<p class="meta">' + esc(t('signedInAs')) + '</p><p><strong>' + esc(who) + '</strong>' + (B.S.data && !canEdit() ? ' (' + esc(t('viewOnly')) + ')' : '') + '</p>' : '') +
      (n ? '<p class="meta">' + esc(t('waitingSave', { n: n })) + (B.box.lastError ? ' · ' + esc(B.box.lastError) : '') + '</p>' : '') +
      '<p class="meta">' + esc(t('language')) + '</p><div class="langs">' +
        ['en', 'es'].map(function (l) { return '<button type="button" data-lang="' + l + '" class="btn small' + (U.lang === l ? ' primary' : '') + '">' + (l === 'en' ? 'English' : 'Español') + '</button>'; }).join('') + '</div>' +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-act="refresh">' + esc(n ? t('saveRefresh') : t('refreshNow')) + '</button>' +
      (d.sheetUrl ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(d.sheetUrl) + '">' + esc(t('openSheet')) + '</a>' : '') +
      (books.some(function (b) { return b.def.scriptUrl && b.blocked; }) ? '<button type="button" class="btn" data-act="recheck">' + esc(t('checkAccess')) + '</button>' : '') +
      (who ? '<button type="button" class="btn" data-act="signout">' + esc(t('signOut')) + '</button>' : '') +
      '<button type="button" class="btn" data-act="close">' + esc(t('close')) + '</button></div>' +
      '<p class="meta">' + esc(t('books')) + ': ' + esc(visible().map(function (b) { return b.def.name; }).join(', ') || '—') +
      ' · ' + esc(t('tabW')) + ': ' + esc(d.tab || '—') + ' · ' + esc(t('updatedW')) + ': ' + esc(B && B.box.lastSync ? fmtTime(B.box.lastSync) : t('notYet')) +
      ' · ' + esc(t('versionW')) + ' ' + VERSION + '</p></form>';
  }

  // ---------- PHX: changes queued in the book's outbox (sent with the ledger's, in order) ----------
  function queued(b, action) { return b.box.ops().filter(function (op) { return op.action === action; }).length; }
  function lastQueued(b, action) {
    var ops = b.box.ops();
    for (var i = ops.length - 1; i >= 0; i--) if (ops[i].action === action) return ops[i];
    return null;
  }
  /** Queues a PHX change. replace: an unsent change of the same kind at the end of the queue is replaced by it. */
  function queue(b, op, replace) {
    var ops = b.box.ops(), last = ops[ops.length - 1];
    if (replace && last && last.action === op.action && !b.box.sending(last)) {
      op.id = OfflineSync.uid(); op.ts = Date.now();
      b.box.set(ops.slice(0, -1).concat([op]));
    } else b.box.add(op);
    changed(b); render();
  }
  /** A batch answer: tell what the PHX changes in it did (the refused ones go to the review list). */
  function done(b, res, sent) {
    var okIds = {};
    (res.results || []).forEach(function (r) { if (r.ok) okIds[r.id] = 1; });
    var made = sent.filter(function (op) { return okIds[op.id]; }).map(function (op) { return op.action; });
    if (b !== B || !made.length) return;
    if (made.indexOf('crewTips') >= 0 && b.S.data && b.S.data.tipsLast) { showTips(b.S.data.tipsLast); return; }
    if (made.indexOf('pigLog') >= 0) toast(t('pigLoggedToast'));
    else if (made.indexOf('pigStripe') >= 0) toast(t('pigStripeDone', { n: ((b.S.data.pig || {}).breakdown || []).length }));
  }

  // ---------- PHX: Pig Lovers ----------
  /** The day's inputs as they will be once the queued saves are made (else the sheet's). */
  function pigBase(b) {
    var q = lastQueued(b, 'pigSave'), p = (b.S.data && b.S.data.pig) || {};
    return q ? { date: q.date, ppl: q.ppl, cardGross: q.cardGross } : { date: p.date, ppl: p.ppl, cardGross: p.cardGross };
  }
  function pigNow() {   // the inputs as typed (not saved yet), else the base
    var p = pigBase(B);
    return B.pigDraft || { date: p.date || today(), ppl: p.ppl, cardGross: p.cardGross };
  }
  /** On opening the app (and on coming back to it on a later day) Pig Lovers goes to today: a day that is not the
   *  sheet's starts with 0 people and no card payments. It is only typed in (not saved) until Save, like a date
   *  picked by hand. Once a day per book, so a day picked with the arrows stays; `auto` drafts follow the sheet
   *  until touched (the copy kept on the phone may be older than the sheet, which may already be on today). */
  function pigToToday(b) {
    if (!b.S.data || !b.S.data.pig || !b.S.data.canEdit) return;
    var now = today(), d = b.pigDraft;
    if (b.pigTodayChecked === now && !(d && d.auto)) return;
    b.pigTodayChecked = now;
    var p = pigBase(b);
    if (p.date === now) { if (d && (d.auto || d.date !== now)) b.pigDraft = null; }
    else if (!d || d.auto || d.date !== now) b.pigDraft = { date: now, ppl: 0, cardGross: '', auto: true };
  }
  /** Another day picked (arrows or the date box): the sheet's day shows the sheet's inputs; leaving it starts at 0. */
  function pigSetDate(ymd) {
    var cur = pigNow(), p = pigBase(B);   // the draft has the typing but not the new date (date: on change only)
    var d = ymd === p.date ? { date: ymd, ppl: p.ppl, cardGross: p.cardGross }
      : cur.date === p.date ? { date: ymd, ppl: 0, cardGross: '' }
      : { date: ymd, ppl: cur.ppl, cardGross: cur.cardGross };
    B.pigDraft = d;
    if (!pigDirty()) B.pigDraft = null;
    render();
  }
  function pigDirty(b) {
    b = b || B;
    var p = pigBase(b), d = b.pigDraft;
    return !!d && (d.date !== p.date || String(d.ppl) !== String(p.ppl) || String(d.cardGross) !== String(p.cardGross));
  }
  function pigPending(b) { return queued(b, 'pigSave') + queued(b, 'pigStripe') + queued(b, 'pigLog'); }
  function kv(label, value, cls) { return '<div class="kv' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>'; }
  function pigHtml() {
    pigToToday(B);
    var p = B.S.data.pig || {}, d = pigNow(), ed = canEdit();
    var dis = function (x) { return (!ed || x) ? ' disabled' : ''; };
    var ro = ed ? '' : ' readonly';
    var qs = queued(B, 'pigStripe'), ql = queued(B, 'pigLog');
    var h = pigPending(B) ? '<div class="banner"><span>' + esc(t('phxWaiting')) + '</span></div>' : '';
    h += '<form class="card pig" id="pigForm" novalidate><h2>' + esc(t('pigDay')) + '</h2>' +
      '<label for="pigDate">' + esc(t('date')) + '</label><div class="with pigday">' +
      (ed ? '<button type="button" class="btn arrow" data-act="pig-day" data-n="-1" aria-label="' + esc(t('pigPrevDay')) + '">‹</button>' : '') +
      dateField('date', d.date, ro).replace('<input ', '<input id="pigDate" ') +
      (ed ? '<button type="button" class="btn arrow" data-act="pig-day" data-n="1" aria-label="' + esc(t('pigNextDay')) + '">›</button>' : '') + '</div>' +
      '<label>' + esc(t('pigPpl')) + '<input name="ppl" type="text" inputmode="numeric" autocomplete="off" value="' + esc(d.ppl) + '"' + ro + '></label>' +
      '<label>' + esc(t('pigCard')) + '<span class="with"><input name="cardGross" type="text" inputmode="decimal" autocomplete="off" value="' + esc(d.cardGross) + '"' + ro + '>' +
      (ed ? '<button type="button" class="btn small" data-act="pig-stripe"' + dis(qs) + '>' + esc(qs ? t('queuedW') : t('pigStripe')) + '</button>' : '') + '</span></label>' +
      (ed ? '<div class="pigsave"><span class="unsaved"' + (pigDirty() ? '' : ' hidden') + '>' + esc(t('pigUnsaved')) + '</span>' +
        '<button type="submit" class="btn primary" data-act="pig-save"' + dis(!pigDirty()) + '>' + esc(t('save')) + '</button></div>' : '') +
      '</form>';
    h += '<div class="card kvs">' +
      kv(t('pigTotal'), money(p.totalSales)) + kv(t('pigCardNet'), money(p.cardActual)) + kv(t('pigPplCard'), p.pplByCard === '' || p.pplByCard == null ? '—' : p.pplByCard) +
      kv(t('pigCash'), money(p.cash)) + kv(t('pigTips'), money(p.crewTips)) + kv(t('pigToPhx'), money(p.toPhx), 'em') +
      kv(t('pigOpen'), money(p.opening)) + kv(t('pigClose'), money(p.closing), 'em') + '</div>';
    var bd = p.breakdown || [];
    h += '<div class="card"><h2>' + esc(t('pigStripeList')) + '</h2>' + (bd.length ? '<ul class="stripe">' + bd.map(function (x) {
      return '<li><span class="who">' + esc(x.customer || '—') + '</span><span class="n">' + esc(x.pers) + ' ' + esc(t('pigPers')) + '</span><strong>' + esc(money(x.amount)) + '</strong></li>';
    }).join('') + '</ul>' : '<p class="hint">' + esc(t('pigNoStripe')) + '</p>') + '</div>';
    h += '<div class="card"><p class="status' + (p.logged ? ' ok' : '') + '">' + esc(p.logged ? t('pigLogged') : t('pigNotLogged')) + '</p>' +
      (ed ? '<button type="button" class="btn primary wide" data-act="pig-log"' + dis(ql) + '>' + esc(ql ? t('queuedW') : t('pigLog')) + '</button>' : '') + '</div>';
    var msgs = (p.messages || []).filter(Boolean);
    if (msgs.length) h += '<div class="card"><h2>' + esc(t('pigMsgs')) + '</h2>' + msgs.map(function (m, i) {
      return '<pre class="wa">' + esc(m) + '</pre><div class="three"><button type="button" class="btn small" data-act="copy" data-i="' + i + '">' + esc(t('copy')) + '</button>' +
        '<a class="btn small"' + WA_TARGET + ' href="' + esc(waLink(m, false)) + '">' + esc(t('whatsapp')) + '</a>' +
        '<a class="btn small"' + WA_TARGET + ' href="' + esc(waLink(m, true)) + '" data-act="wa-biz" data-i="' + i + '">' + esc(t('whatsappBiz')) + '</a></div>';
    }).join('') + '</div>';
    return h;
  }
  /** A link that opens WhatsApp (business: WhatsApp Business) with the message typed in, to pick the chat.
   *  Android: an intent for that app's package, so the right one opens even when both are installed (the
   *  browser falls back to wa.me if it isn't). Elsewhere wa.me; iPhone has no link for WhatsApp Business, so
   *  that button opens the phone's share sheet instead (see the 'wa-biz' click). */
  var ANDROID = /Android/i.test(navigator.userAgent);
  var WA_TARGET = ANDROID ? '' : ' target="_blank" rel="noopener"';   // an Android intent opens the app, not a tab
  function waLink(m, business) {
    var web = 'https://wa.me/?text=' + encodeURIComponent(m);
    if (!ANDROID) return web;
    return 'intent://send/?text=' + encodeURIComponent(m) + '#Intent;scheme=whatsapp;package=' +
      (business ? 'com.whatsapp.w4b' : 'com.whatsapp') + ';S.browser_fallback_url=' + encodeURIComponent(web) + ';end';
  }
  /** The WhatsApp text for a ledger entry: book and day, direction and amount, account, notes, pending, balance. */
  function entryMsg(e) {
    var out = num(e.out) > 0;
    return [
      (B ? B.def.name + ' · ' : '') + fmtDay(e.date),
      t(out ? 'outW' : 'inW') + ': ' + money(out ? e.out : e['in']) + ' · ' + (e.account || '—'),
      e.notes ? t('notes') + ': ' + e.notes : '',
      e.done ? '' : t('pendingCap'),
      e.shown != null && !e.draft ? t('balance') + ': ' + money(e.shown) : ''
    ].filter(Boolean).join('\n');
  }
  /** WhatsApp, WhatsApp Business and Copy buttons for message m (the clicks read it from SHARE). */
  var SHARE = '';
  function shareButtons(m) {
    SHARE = m;
    return '<div class="three share"><a class="btn small wa-btn"' + WA_TARGET + ' href="' + esc(waLink(m, false)) + '">' + esc(t('whatsapp')) + '</a>' +
      '<a class="btn small wa-btn"' + WA_TARGET + ' href="' + esc(waLink(m, true)) + '" data-act="wa-biz" data-share="1">' + esc(t('whatsappBiz')) + '</a>' +
      '<button type="button" class="btn small" data-act="copy" data-share="1">' + esc(t('copy')) + '</button></div>';
  }
  /** After adding an entry: the entry's message with the share buttons. */
  function shareAdded(e) {
    var info = $('#info'), m = entryMsg(e);
    info.innerHTML = '<form method="dialog" class="sheet sharef"><h2>' + esc(t('shareAdded')) + '</h2><pre class="wa">' + esc(m) + '</pre>' +
      shareButtons(m) + '<div class="actions"><button type="button" class="btn primary" data-act="info-close">' + esc(t('close')) + '</button></div></form>';
    if (!info.open) info.showModal();
  }
  function pigRead(f) {
    var n = function (v) { v = String(v).replace(/[$,\s]/g, ''); return v === '' || isNaN(Number(v)) ? v : Number(v); };
    return { date: f.date.value, ppl: n(f.ppl.value), cardGross: n(f.cardGross.value) };
  }
  function pigCheck(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return t('errDate');
    if (d.ppl !== '' && (typeof d.ppl !== 'number' || d.ppl < 0)) return t('pigNeedPpl');
    if (d.cardGross !== '' && (typeof d.cardGross !== 'number' || d.cardGross < 0)) return t('errAmount');
    return '';
  }
  /** Queues the typed inputs first (when changed). Returns false if they can't be saved. */
  function pigSaveFirst() {
    if (!pigDirty()) return true;
    var b = B, d = b.pigDraft, p = pigBase(b), err = pigCheck(d);
    if (err) { toast(err); return false; }
    if (d.date !== p.date && p.date && !window.confirm(t('pigConfirmNew', { d: fmtDay(d.date), old: fmtDay(p.date) }))) return false;
    b.pigDraft = null;
    queue(b, { action: 'pigSave', date: d.date, ppl: d.ppl, cardGross: d.cardGross, from: p.date || '' }, true);
    return true;
  }

  // ---------- Cash count (any book whose sheet has a Cash Calcs tab: PHX, Andrew) ----------
  function cashBase(b) {
    var q = lastQueued(b, 'cashSave'), c = (b.S.data && b.S.data.cash) || { rows: [] };
    return (q ? q.counts : c.rows).map(function (r) { return r.slice(); });
  }
  function cashNow() { return B.cashDraft || cashBase(B); }
  function cashDirty(b) {
    var norm = function (rows) { return JSON.stringify(rows.map(function (r) { return r.map(function (n) { return num(n) || ''; }); })); };
    return !!b.cashDraft && norm(b.cashDraft) !== norm(cashBase(b));
  }
  function cashTotals(rows, denoms) {
    var totals = rows.map(function (r) { return r.reduce(function (s, n, j) { return s + num(n) * num(denoms[j]); }, 0); });
    return { rows: totals, all: totals.reduce(function (s, x) { return s + x; }, 0) };
  }
  function cashHtml() {
    var c = B.S.data.cash || { denoms: [], rows: [] }, rows = cashNow(), ed = canEdit();
    var tot = cashTotals(rows, c.denoms);
    var h = queued(B, 'cashSave') ? '<div class="banner"><span>' + esc(t('phxWaiting')) + '</span></div>' : '';
    h += '<div class="card cash"><div class="kv em big"><span>' + esc(t('cashTotal')) + '</span><strong id="cashAll">' + esc(money(tot.all)) + '</strong></div>' +
      '<div class="cgrid" style="--n:' + c.denoms.length + '"><span></span>' + c.denoms.map(function (d) { return '<span class="dh">' + esc(money(d)) + '</span>'; }).join('') + '<span></span>' +
      rows.map(function (r, i) {
        return '<span class="rl">' + (i + 1) + '</span>' + c.denoms.map(function (d, j) {
          return '<input type="text" inputmode="numeric" autocomplete="off" aria-label="' + esc(t('cashRow', { n: i + 1 }) + ' ' + money(d)) + '" data-ci="' + i + ':' + j + '" value="' + esc(r[j]) + '"' + (ed ? '' : ' readonly') + '>';
        }).join('') + '<span class="rt" data-rt="' + i + '">' + esc(tot.rows[i] ? money(tot.rows[i]) : '') + '</span>';
      }).join('') + '</div>' +
      (ed ? '<div class="two"><button type="button" class="btn" data-act="cash-clear">' + esc(t('cashClear')) + '</button>' +
        '<button type="button" class="btn primary" data-act="cash-save"' + (cashDirty(B) ? '' : ' disabled') + '>' + esc(t('save')) + '</button></div>' : '') +
      '</div>';
    return h;
  }
  function cashSave(rows) {
    var b = B;
    b.cashDraft = null;
    queue(b, { action: 'cashSave', counts: rows }, true);
    savedToast(t('cashSaved'));
  }

  // ---------- PHX: Crew tips ----------
  function crewTips() {
    if (queued(B, 'crewTips')) return;
    queue(B, { action: 'crewTips' });
    if (!online()) savedToast(t('saved'));
  }
  function showTips(last) {
    var tips = last.tips || [], n = tips.filter(function (x) { return Math.abs(x.diff) >= 0.01; }).length;
    var info = $('#info');
    info.innerHTML = '<form method="dialog" class="sheet"><h2>' + esc(t('tipsTitle')) + '</h2><p class="hint">' +
      esc(t('tipsLastBy', { t: fmtTime(last.at), who: last.by || '—' })) + '</p><table class="tips"><tr><th></th><th>' + esc(t('tipsStripe')) + '</th><th>' +
      esc(t('tipsSheet')) + '</th><th>' + esc(t('tipsAdded')) + '</th></tr>' + tips.map(function (x) {
        return '<tr><td>' + esc(fmtDay(x.date)) + '</td><td>' + esc(money(x.stripe)) + '</td><td>' + esc(money(x.sheet)) + '</td><td>' + (Math.abs(x.diff) >= 0.01 ? esc(money(x.diff, true)) : '—') + '</td></tr>';
      }).join('') + '</table><p class="hint">' + esc(n ? t('tipsSome', { n: n }) : t('tipsNone')) + '</p>' +
      '<div class="actions"><button type="button" class="btn primary" data-act="info-close">' + esc(t('close')) + '</button></div></form>';
    if (!info.open) info.showModal();
  }

  // ---------- Google sign-in (one for every book) ----------
  var prompted = false;
  function onGoogleReady() {
    if (prompted) return;
    prompted = true;
    var need = books.filter(function (b) { return b.def.scriptUrl && !b.blocked && !b.sheet.signedIn(); });
    if (need.length && online()) need[0].sheet.signIn();   // one prompt; its answer reaches every book
    render();
  }
  function renderButton() {
    var b = B || books[0];
    if (b) b.sheet.renderButton($('#gbtn'), { lang: U.lang });
  }

  function refresh(b, manual) {
    if (!b || !b.def.scriptUrl || b.blocked) { render(); return Promise.resolve(); }
    if (!b.sheet.signedIn()) { b.S.state = 'signin'; render(); b.sheet.signIn(); return Promise.resolve(); }
    return b.box.sync(manual);
  }
  function refreshAll(manual) { return Promise.all(books.map(function (b) { return refresh(b, manual && b === B); })); }

  function signOut() {
    var n = books.reduce(function (s, b) { return s + b.box.ops().length + b.box.review().length; }, 0);
    if (n && !window.confirm(t('lost', { n: n }))) return false;
    books.forEach(function (b) {
      b.sheet.signOut();
      b.box.clear(); b.box.forget();
      b.S.data = null; b.S.state = 'signin'; store('data', null, b.P);   // money: don't leave a copy behind
      setBlocked(b, '');
      b.pigDraft = b.cashDraft = null;
    });
    changed(); render();
    return true;
  }

  // ---------- making a ledger change ----------
  function findEntry(row) { return entries().filter(function (e) { return String(e.row) === String(row); })[0]; }
  function sameOp(a, b) { return a && b && a.id === b.id; }

  /** Queues an edit (entry = the new values) or a delete (entry = null) of e, merged with its unsent change if any. */
  function change(e, entry) {
    var box = B.box;
    var ops = box.ops().slice(), op = e._op, i = op ? ops.findIndex(function (x) { return sameOp(x, op); }) : -1;
    var waiting = i >= 0 && !box.sending(op);
    if (e._add) {                                   // a new entry not in the sheet yet
      if (waiting && op.action === 'add') {
        if (entry) ops[i] = Object.assign({}, op, { entry: entry }); else ops.splice(i, 1);
        box.set(ops); return;
      }
      if (waiting) {                                // its later change, still waiting: replace it
        ops[i] = Object.assign({}, op, { action: entry ? 'edit' : 'delete', entry: entry || undefined, id: OfflineSync.uid() });
        box.set(ops); return;
      }
      box.add({ action: entry ? 'edit' : 'delete', row: FIRST_ROW, added: e._add, was: wasOf(e), entry: entry || undefined });
      return;
    }
    if (waiting) {                                  // an unsent change of a sheet entry: one change from the sheet's values
      ops[i] = { action: entry ? 'edit' : 'delete', row: op.row, was: op.was, entry: entry || undefined, id: OfflineSync.uid(), ts: Date.now() };
      box.set(ops); return;
    }
    box.add({ action: entry ? 'edit' : 'delete', row: e.row, was: wasOf(e), entry: entry || undefined });
  }

  function toggleDone(row) {
    var e = findEntry(row); if (!e || !canEdit()) return;
    var entry = Object.assign(wasOf(e), { done: !e.done });
    change(e, entry);
    render();
    toast(entry.done ? t('markedDone') : t('markedPending'));
  }

  // ---------- add / edit form ----------
  var dlg = $('#edit'), E = null;   // { row, book } — row 0 = new entry
  function openEditor(row) {
    if (!canEdit()) return;
    var e = row ? findEntry(row) : null;
    if (row && !e) return;
    var dir = e ? (num(e.out) > 0 ? 'out' : 'in') : load('dir', 'out', B.P);
    var amt = e ? (num(e.out) || num(e['in']) || '') : '';
    var done = e ? !!e.done : load('newDone', true, B.P);
    E = { row: row || 0, book: B };
    var recent = accounts().slice(0, 8);
    dlg.innerHTML = '<form class="sheet editf" novalidate>' +
      '<h2>' + esc(e ? (e.draft ? t('unfinished') : t('editEntry')) : t('newEntry')) + '</h2>' +
      '<div class="seg" role="radiogroup" aria-label="' + esc(t('direction')) + '">' +
        '<label class="o"><input type="radio" name="dir" value="out"' + (dir === 'out' ? ' checked' : '') + '><span>' + esc(t('outDr')) + '</span></label>' +
        '<label class="i"><input type="radio" name="dir" value="in"' + (dir === 'in' ? ' checked' : '') + '><span>' + esc(t('inCr')) + '</span></label></div>' +
      '<div class="two"><label>' + esc(t('amount')) + '<input name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amt) + '"></label>' +
      '<label>' + esc(t('date')) + dateField('date', e ? e.date : today()) + '</label></div>' +
      '<label>' + esc(t('account')) + ' *<input name="account" list="dl-acc" autocomplete="off" value="' + esc(e ? e.account : '') + '"></label>' +
      (e ? '' : '<div class="chips">' + recent.map(function (a) { return '<button type="button" class="chip" data-act="acc" data-acc="' + esc(a.name) + '">' + esc(a.name) + '</button>'; }).join('') + '</div>') +
      '<label>' + esc(t('notes')) + '<input name="notes" autocomplete="off" value="' + esc(e ? e.notes : '') + '"></label>' +
      '<label class="chk"><input type="checkbox" name="done"' + (done ? ' checked' : '') + '> ' + esc(t('doneCounts')) + '</label>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">' + esc(t('cancel')) + '</button>' +
      '<button type="submit" class="btn primary">' + esc(e && !e.draft ? t('save') : t('add')) + '</button></div>' +
      (e && !e.draft ? '<div class="sharerow"><span>' + esc(t('share')) + '</span>' + shareButtons(entryMsg(e)) + '</div>' : '') +
      (e ? '<p class="del"><button type="button" class="btn danger" data-act="delete">' + esc(e.draft ? t('clearRow2') : t('deleteEntry')) + '</button></p>' : '') +
      '<datalist id="dl-acc">' + accounts().map(function (a) { return '<option value="' + esc(a.name) + '">'; }).join('') + '</datalist></form>';
    if (e && e.draft) E.draftOnly = true;   // row 2 can only be cleared from here (or finished in the sheet)
    if (E.draftOnly) dlg.querySelector('[type=submit]').hidden = true;
    dlg.showModal();
    if (!e) dlg.querySelector('[name=amount]').focus();
  }
  function formError(msg) { var p = dlg.querySelector('.err'); if (p) { p.textContent = msg || ''; p.hidden = !msg; } }
  function savedToast(what) { toast(what + (online() ? '' : t('onPhone'))); }

  dlg.addEventListener('close', function () { E = null; });
  dlg.addEventListener('input', function () { formError(''); });
  dlg.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!E || E.draftOnly || E.book !== B) return;
    var f = ev.target;
    var raw = f.amount.value.replace(/[$,\s]/g, '');
    var amount = raw === '' ? 0 : Number(raw);
    if (isNaN(amount) || amount < 0) { formError(t('errAmount')); f.amount.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date.value)) { formError(t('errDate')); f.date.focus(); return; }
    var account = f.account.value.trim();
    if (!account) { formError(t('errAccount')); f.account.focus(); return; }
    var dir = f.dir.value;
    var entry = { date: f.date.value, account: account, notes: f.notes.value.trim(), out: dir === 'out' && amount ? amount : '',
      'in': dir === 'in' && amount ? amount : '', done: f.done.checked };
    if (E.row) {
      var e = findEntry(E.row);
      if (!e) { formError(t('errGone')); return; }
      change(e, entry);
      dlg.close(); savedToast(t('saved')); render();
      return;
    }
    store('dir', dir, B.P); store('newDone', entry.done, B.P);
    B.box.add({ action: 'add', entry: entry });
    dlg.close(); savedToast(t('added'));
    U.tab = U.tab === 'accounts' ? 'all' : U.tab; window.scrollTo(0, 0); render();
    var mine = entries().filter(function (x) { return x._add; })[0];   // the newest add is the first one (with its balance)
    shareAdded(mine && mine.account === entry.account ? mine : entry);
  });

  function deleteEntry() {
    if (!E || !E.row) return;
    var e = findEntry(E.row); if (!e) return;
    if (!window.confirm((E.draftOnly ? t('confirmClear') : t('confirmDelete')) + '\n' + summary(e))) return;
    var draftOnly = !!E.draftOnly;
    change(e, null);
    dlg.close(); savedToast(draftOnly ? t('row2Cleared') : t('deleted')); render();
  }

  // ---------- changes the sheet refused: the user decides ----------
  /** Each field the user changed keeps their value; the others take the sheet's new one. */
  function mergeInto(now, was, mine) {
    var out = wasOf(now);
    ['date', 'account', 'notes', 'out', 'in', 'done'].forEach(function (f) {
      if (String(mine[f] == null ? '' : mine[f]) !== String(was[f] == null ? '' : was[f])) out[f] = mine[f];
    });
    if (num(out.out) && num(out['in'])) { if (num(mine.out)) out['in'] = ''; else out.out = ''; }   // never both
    return out;
  }
  function phxWhat(op) {
    return { pigSave: t('sections_pig'), pigStripe: t('pigStripe'), pigLog: t('pigLog'), cashSave: t('sections_cash'), crewTips: t('tips') }[op.action] || op.action;
  }
  function phxMine(op) {
    if (op.action === 'pigSave') return fmtDay(op.date) + ' · ' + t('pigPpl') + ': ' + (op.ppl === '' ? '—' : op.ppl) + ' · ' + t('pigCard') + ': ' + (op.cardGross === '' ? '—' : money(op.cardGross));
    if (op.action === 'cashSave') return t('cashTotal') + ': ' + money(cashTotals(op.counts || [], ((B && B.S.data && B.S.data.cash) || {}).denoms || []).all);
    return op.date ? fmtDay(op.date) : '';
  }
  function reviewDialog(b) {
    return OfflineSync.reviewDialog(b.box, {
      title: function () { return t('rvTitle'); }, close: function () { return t('close'); }, hint: function () { return t('rvHint'); },
      describe: function (r) {
        var op = r.op;
        if (LEDGER_OPS.indexOf(op.action) < 0) return { what: phxWhat(op), mine: phxMine(op), reason: r.error };
        return {
          what: op.action === 'add' ? t('rvNew') : op.action === 'edit' ? t('rvEdit') : t('rvDelete'),
          mine: op.action === 'add' ? summary(op.entry) : op.action === 'edit' ? t('rvWas') + summary(op.was) + '\n' + t('rvYours') + summary(op.entry) : summary(op.was),
          reason: r.code === 'changed' ? (r.now ? t('rvChanged') : t('rvGone')) : r.error,
          now: r.now ? t('rvNow') + summary(r.now) : ''
        };
      },
      choices: function (r) {
        var op = r.op, now = r.now;
        if (LEDGER_OPS.indexOf(op.action) < 0) {
          var again = Object.assign({}, op); delete again.id; delete again.ts;
          return r.code === 'changed' ? [{ label: t('discard'), primary: true }] : [{ label: t('tryAgain'), primary: true, op: again }, { label: t('discard') }];
        }
        if (op.action === 'add') return [{ label: t('tryAgain'), primary: true, op: { action: 'add', entry: op.entry } }, { label: t('discard') }];
        if (!now) return [{ label: t('discard'), primary: true }];
        if (op.action === 'edit') return [
          { label: t('applyMine'), primary: true, op: { action: 'edit', row: now.row, was: wasOf(now), entry: mergeInto(now, op.was, op.entry) } },
          { label: t('keepSheets') }];
        return [{ label: t('deleteAnyway'), primary: true, op: { action: 'delete', row: now.row, was: wasOf(now) } }, { label: t('keepIt') }];
      },
      onChange: function () { b.reviewCount = b.box.review().length; changed(b); render(); }
    });
  }

  // ---------- events ----------
  document.addEventListener('click', function (ev) {
    var bk = ev.target.closest('[data-book]');
    if (bk) { switchBook(bk.dataset.book); return; }
    var sc = ev.target.closest('[data-section]');
    if (sc && B) { B.S.section = sc.dataset.section; store('section', B.S.section, B.P); render(); window.scrollTo(0, 0); return; }
    var lg = ev.target.closest('[data-lang]');
    if (lg) { U.lang = lg.dataset.lang; store('lang', U.lang); renderAccount(); render(); books.forEach(function (b) { b.rv.redraw(); }); return; }
    var tb = ev.target.closest('[data-tab]');
    if (tb && !tb.closest('dialog')) { U.tab = tb.dataset.tab; U.shown = 150; store('tab', U.tab); render(); window.scrollTo(0, 0); return; }
    var a = ev.target.closest('[data-act]'); if (!a) return;
    var what = a.dataset.act;
    if (what === 'done') toggleDone(a.dataset.row);
    else if (what === 'open') openEditor(a.dataset.row);
    else if (what === 'add') openEditor(0);
    else if (what === 'edit-cancel') dlg.close();
    else if (what === 'delete') deleteEntry();
    else if (what === 'review') B.rv.open();
    else if (what === 'acc') { dlg.querySelector('[name=account]').value = a.dataset.acc; dlg.querySelector('[name=notes]').focus(); }
    else if (what === 'pick') { U.account = a.dataset.acc; U.tab = 'all'; store('tab', U.tab); render(); window.scrollTo(0, 0); }
    else if (what === 'more') { U.shown += 300; render(); }
    else if (what === 'switch') { if (signOut() && books[0]) books[0].sheet.signIn(); }
    else if (what === 'refresh') { $('#acct').close(); refreshAll(true); }
    else if (what === 'recheck') {
      $('#acct').close();
      books.forEach(function (b) { if (b.blocked) setBlocked(b, ''); });
      render(); books[0].sheet.signIn();   // a fresh Google sign-in goes to every book
    }
    else if (what === 'signout') { $('#acct').close(); signOut(); }
    else if (what === 'close') $('#acct').close();
    else if (what === 'info-close') $('#info').close();
    else if (what === 'tips') crewTips();
    else if (what === 'tips-last') { if (B.S.data && B.S.data.tipsLast) showTips(B.S.data.tipsLast); }
    else if (what === 'pig-day') pigSetDate(addDays(pigNow().date, Number(a.dataset.n)));
    else if (what === 'pig-stripe') {
      if (pigSaveFirst()) { queue(B, { action: 'pigStripe', date: pigNow().date }); if (!online()) savedToast(t('saved')); }
    }
    else if (what === 'pig-log') {
      var d = pigNow();
      if (d.ppl === '' || d.ppl == null) { toast(t('pigNeedPpl')); return; }
      if (!window.confirm(t('pigConfirmLog', { d: fmtDay(d.date) }))) return;
      if (pigSaveFirst()) { queue(B, { action: 'pigLog', date: pigNow().date }); if (!online()) savedToast(t('saved')); }
    }
    else if (what === 'wa-biz') {
      if (ANDROID || !navigator.share) return;   // Android: the link opens WhatsApp Business itself
      ev.preventDefault();
      var wm = a.dataset.share ? SHARE : ((B.S.data.pig || {}).messages || []).filter(Boolean)[Number(a.dataset.i)] || '';
      navigator.share({ text: wm }).catch(function () { });
    }
    else if (what === 'copy') {
      var m = a.dataset.share ? SHARE : ((B.S.data.pig || {}).messages || []).filter(Boolean)[Number(a.dataset.i)] || '';
      (navigator.clipboard ? navigator.clipboard.writeText(m) : Promise.reject()).then(function () { toast(t('copied')); }, function () { });
    }
    else if (what === 'cash-save') { if (B.cashDraft) cashSave(B.cashDraft); }
    else if (what === 'cash-clear') {
      if (!window.confirm(t('cashConfirmClear'))) return;
      cashSave(cashNow().map(function (r) { return r.map(function () { return ''; }); }));
    }
  });
  document.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'pigForm') return;
    ev.preventDefault();
    if (pigSaveFirst()) savedToast(t('saved'));
  });
  document.addEventListener('change', function (ev) { if (ev.target.type === 'date') dfieldSync(ev.target); });
  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (el.type === 'date') dfieldSync(el);
    if (el.form && el.form.id === 'pigForm' && B) {
      if (el.name === 'date') return;   // on change (pigSetDate)
      B.pigDraft = pigRead(el.form);
      var dirty = pigDirty(), u = $('#pigForm .unsaved'), s = $('#pigForm [data-act=pig-save]');
      if (u) u.hidden = !dirty;
      if (s) s.disabled = !dirty;
      return;
    }
    if (el.dataset && el.dataset.ci && B && B.S.data && B.S.data.cash) {
      var c = B.S.data.cash, rows = B.cashDraft || cashNow();
      var ij = el.dataset.ci.split(':'), i = +ij[0], j = +ij[1];
      var v = el.value.replace(/[^\d]/g, '');
      if (v !== el.value) el.value = v;
      rows[i][j] = v === '' ? '' : Number(v);
      B.cashDraft = rows;
      if (!cashDirty(B)) B.cashDraft = null;
      var tot = cashTotals(rows, c.denoms);
      $('#cashAll').textContent = money(tot.all);
      var rt = $('[data-rt="' + i + '"]'); if (rt) rt.textContent = tot.rows[i] ? money(tot.rows[i]) : '';
      var sv = $('[data-act=cash-save]'); if (sv) sv.disabled = !B.cashDraft;
    }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.name === 'date' && el.form && el.form.id === 'pigForm' && B && /^\d{4}-\d{2}-\d{2}$/.test(el.value)) pigSetDate(el.value);
  });
  // back to the app on a later day: Pig Lovers goes to today (pigToToday)
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && B && section() === 'pig') render(); });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.body[data-act=open]')) { ev.preventDefault(); openEditor(ev.target.dataset.row); }
  });
  $('#acctBtn').addEventListener('click', function () { renderAccount(); $('#acct').showModal(); });
  $('#syncBtn').addEventListener('click', function () { refresh(B, true); });
  $('#search').addEventListener('input', function () { U.query = this.value.trim(); U.shown = 150; render(); });
  $('#accountSel').addEventListener('change', function () { U.account = this.value; U.shown = 150; if (U.tab === 'accounts') U.tab = 'all'; render(); });
  window.addEventListener('offline', render);
  window.addEventListener('online', render);   // the outboxes sync by themselves

  OfflineSync.registerWorker();
  if (OfflineSync.checkVersion(VERSION, 'lg-')) return;

  books = BOOK_DEFS.map(makeBook);
  pickBook();
  render();
  books.forEach(function (b) { if (b.def.scriptUrl && !b.blocked && (b.S.data || b.sheet.signedIn())) refresh(b); });
  window.__lg = {
    books: books, version: VERSION, entries: function () { return entries(); },
    refresh: function (m) { return refresh(B, m); }, refreshAll: refreshAll,
    get book() { return B; }, get box() { return B.box; }, get S() { return B.S; }
  };
})();

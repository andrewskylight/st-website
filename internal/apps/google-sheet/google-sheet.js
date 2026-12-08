/* GoogleSheet — the shared browser half of a web app that reads and writes one Google Sheet.
 * The Apps Script half is SheetAccess.gs. Each project only says which script (and so which sheet) to use:
 *
 *   var sheet = GoogleSheet.connect({
 *     clientId:  '...apps.googleusercontent.com',            // Google sign-in client ID
 *     scriptUrl: 'https://script.google.com/macros/s/.../exec', // the sheet's Apps Script web app
 *     storagePrefix: 'myapp.',                               // localStorage key prefix (one per app)
 *     onSignIn: function (email) { ... },                    // someone just signed in with Google
 *     onReady: function () { ... }                           // Google sign-in has loaded
 *   });
 *
 *   sheet.read(params)  -> Promise of the script's answer: { ok: true, ... } or { ok: false, code, error }
 *   sheet.write(body)   -> the same, for a write: body = { action: '...', ... }
 *   sheet.signedIn()  sheet.email()  sheet.signIn()  sheet.signOut()  sheet.renderButton(el, { lang })
 *
 * It takes care of: loading Google sign-in, keeping the script's 30-day session (renewed on every answer),
 * sending the sign-in with each call, retrying once with the other credential when one has expired, and
 * forgetting everything when the script says the sheet is not shared with this account.
 * Answers with code 'signin' mean: show a sign-in button (renderButton) or call signIn().
 * Answers with code 'not_shared' carry the refused account in `email`.
 * A network failure rejects the promise.
 *
 * One page can connect to several scripts (one per sheet, each with its own storagePrefix): one Google sign-in
 * then reaches all of them (each script still checks its own sheet's Share list and keeps its own session).
 * Use the same clientId for all; onSignIn is called on each.
 */
(function (root) {
  'use strict';

  var GIS_SRC = 'https://accounts.google.com/gsi/client';

  function decodeJwt(tok) {
    try {
      var p = tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (p.length % 4) p += '=';
      return JSON.parse(decodeURIComponent(atob(p).split('').map(function (c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2); }).join('')));
    } catch (e) { return null; }
  }
  function lower(s) { return String(s || '').toLowerCase(); }

  // Google sign-in is set up once per page; its answer goes to every connected script.
  var gisInit = false, listeners = [];
  function gis() { return root.google && root.google.accounts && root.google.accounts.id; }
  function initGis_(clientId) {
    if (gisInit || !gis() || !clientId) return gisInit;
    root.google.accounts.id.initialize({
      client_id: clientId, callback: function (resp) { listeners.slice().forEach(function (f) { f(resp); }); }, auto_select: true,
      cancel_on_tap_outside: false, use_fedcm_for_prompt: true, itp_support: true
    });
    gisInit = true;
    return true;
  }

  function connect(opts) {
    var o = opts || {};
    var prefix = o.storagePrefix || 'gs.';
    function load(k) { try { var v = localStorage.getItem(prefix + k); return v === null ? null : JSON.parse(v); } catch (e) { return null; } }
    function store(k, v) { try { if (v === null) localStorage.removeItem(prefix + k); else localStorage.setItem(prefix + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

    var token = load('token');       // Google sign-in, lasts 1 hour: { t, exp, email }
    var session = load('session');   // the script's own sign-in, lasts weeks: { t, exp, email }

    // ---------- Google sign-in ----------
    function initGis() { return initGis_(o.clientId); }
    listeners.push(onCredential);
    function onCredential(resp) {
      var p = decodeJwt(resp && resp.credential);
      if (!p) return;
      token = { t: resp.credential, exp: p.exp, email: lower(p.email) };
      store('token', token);
      if (o.onSignIn) o.onSignIn(token.email);
    }
    function loadGis() {
      function ready() { initGis(); if (o.onReady) o.onReady(); }
      if (gis()) { setTimeout(ready, 0); return; }
      if (typeof document === 'undefined') return;
      var s = document.querySelector('script[src="' + GIS_SRC + '"]');
      if (!s) { s = document.createElement('script'); s.src = GIS_SRC; s.async = true; document.head.appendChild(s); }
      s.addEventListener('load', ready);
    }

    function tokenValid() { return !!token && token.exp * 1000 - 60000 > Date.now(); }
    function sessionValid() { return !!session && session.exp * 1000 - 60000 > Date.now(); }
    function signedIn() { return tokenValid() || sessionValid(); }
    function dropToken() { token = null; store('token', null); }
    function dropSession() { session = null; store('session', null); }
    function email() { return (session && session.email) || (token && token.email) || ''; }

    function keepSession(res) {
      if (res && res.session && res.session.t) {   // renewed on every answer, so phones in use stay signed in
        session = { t: res.session.t, exp: res.session.exp, email: lower(res.session.email) };
        store('session', session);
        dropToken();                                // no longer needed
      }
    }

    // ---------- calls ----------
    function call(method, data) {
      if (!o.scriptUrl) return Promise.reject(new Error('No scriptUrl'));
      if (!signedIn()) return Promise.resolve({ ok: false, code: 'signin', error: 'Sign in required' });
      // a fresh Google sign-in wins (it may be another account); otherwise use the long-lived session
      var useSession = !tokenValid();
      var cred = useSession ? { session: session.t } : { idToken: token.t };
      var who = email();
      var req;
      if (method === 'GET') {
        var q = [], all = Object.assign({}, data || {}, cred);
        Object.keys(all).forEach(function (k) { q.push(encodeURIComponent(k) + '=' + encodeURIComponent(all[k])); });
        req = fetch(o.scriptUrl + (o.scriptUrl.indexOf('?') >= 0 ? '&' : '?') + q.join('&'),
          { method: 'GET', redirect: 'follow', cache: 'no-store' });
      } else {
        // text/plain, so the browser sends it straight away (no CORS preflight, which Apps Script can't answer)
        req = fetch(o.scriptUrl, { method: 'POST', redirect: 'follow', cache: 'no-store',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, data || {}, cred)) });
      }
      return req.then(function (r) { return r.json(); }).then(function (res) {
        if (res.ok) { keepSession(res); return res; }
        if (res.code === 'not_shared') {             // access removed (or never given): forget this account
          if (!res.email) res.email = who;
          dropToken(); dropSession();
          if (gis()) root.google.accounts.id.disableAutoSelect();
          return res;
        }
        if (res.code === 'signin') {                 // that credential expired: try the other one once
          if (useSession) dropSession(); else dropToken();
          if (signedIn()) return call(method, data);
        }
        return res;
      });
    }

    var api = {
      read: function (params) { return call('GET', params); },
      write: function (body) { return call('POST', body); },
      signedIn: signedIn,
      email: email,
      /** Shows Google's one-tap / account chooser (or signs in silently when it can). */
      signIn: function () { if (initGis()) root.google.accounts.id.prompt(); },
      signOut: function () {
        if (gis()) root.google.accounts.id.disableAutoSelect();
        dropToken(); dropSession();
      },
      /** Draws Google's "Sign in with Google" button into el. */
      renderButton: function (el, b) {
        if (!el || !initGis()) return;
        root.google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with',
          locale: (b && b.lang) || 'en' });
      },
      googleReady: function () { return !!gis(); }
    };
    loadGis();
    return api;
  }

  root.GoogleSheet = { connect: connect, version: '1.1.0' };
})(typeof window !== 'undefined' ? window : this);

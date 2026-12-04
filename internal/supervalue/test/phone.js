// Fake "Sign in with Google" for the e2e tests. require('./phone') at the top of a test, before using playwright.
// Every new browser context gets a stand-in for https://accounts.google.com/gsi/client that signs in as
// ctx.googleAccount (default: the sheet owner). Like the real one: prompt() signs in silently until
// disableAutoSelect() (sign out); the rendered button always signs in.
// Set CHROME=/path/to/chrome to use an installed Chrome instead of Playwright's own download.
const pw = require('playwright');
const OWNER = 'andrew@sailtomorrow.com';

const stub = email => `(function () {
  var EMAIL = ${JSON.stringify(email)};
  function b64(o) { return btoa(JSON.stringify(o)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); }
  function jwt() { return b64({ alg: 'none' }) + '.' + b64({ email: EMAIL, email_verified: true, name: EMAIL.split('@')[0],
    aud: 'test-client.apps.googleusercontent.com', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.sig'; }
  var cb = null;
  function off() { try { return localStorage.getItem('test.gsi.off') === '1'; } catch (e) { return false; } }
  function give() { try { localStorage.removeItem('test.gsi.off'); } catch (e) { } window.__gsiPrompts = (window.__gsiPrompts || 0) + 1;
    cb && cb({ credential: jwt() }); }
  window.google = { accounts: { id: {
    initialize: function (c) { cb = c.callback; },
    prompt: function () { if (!off()) setTimeout(give, 30); },
    renderButton: function (el) { el.innerHTML = '<button type="button" class="test-gsi">Sign in with Google</button>';
      el.firstChild.addEventListener('click', give); },
    disableAutoSelect: function () { try { localStorage.setItem('test.gsi.off', '1'); } catch (e) { } }
  } } };
})();`;

const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async function (opts) {
  const browser = await launch(Object.assign({}, process.env.CHROME ? { executablePath: process.env.CHROME } : {}, opts));
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async function (o) {
    const ctx = await newContext(o);
    ctx.googleAccount = OWNER;
    await ctx.route('https://accounts.google.com/gsi/client', r =>
      r.fulfill({ status: 200, contentType: 'text/javascript', body: stub(ctx.googleAccount) }));
    return ctx;
  };
  return browser;
};
module.exports = { OWNER };

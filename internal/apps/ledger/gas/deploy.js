#!/usr/bin/env node
// Deploys the Ledger app's Apps Script (the shared SheetAccess.gs + LedgerApp.gs) to the Andrew-Cash sheet's
// script project ("Ledger", formerly "Pig_Calcs"), keeping the same web app URL. The sheet's own files there (Cash, PigLovers,
// CrewTips, OnEdit, Globals, Stripe, Shared, Test) and its handleEdit trigger are left as they are.
// The work is done by the shared internal/apps/google-sheet/deploy.js.
// Commands: node deploy.js help   (one-time setup: ../SETUP.md)
'use strict';
const path = require('path');
const shared = path.join(__dirname, '..', '..', 'google-sheet');

require(path.join(shared, 'deploy.js')).run({
  name: 'LedgerApp',
  files: [
    { name: 'SheetAccess', path: path.join(shared, 'SheetAccess.gs') },
    { name: 'LedgerApp', path: path.join(__dirname, 'LedgerApp.gs') }
  ],
  configJs: path.join(__dirname, '..', 'config.js'),
  deployJson: path.join(__dirname, 'deploy.json'),
  home: '~/.st-maintenance-deploy',     // the same deploy sign-in as Maintenance (the sheet is owned by the same account)
  setupFunction: 'lgSetup'
});

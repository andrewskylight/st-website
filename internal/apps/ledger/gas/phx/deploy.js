#!/usr/bin/env node
// Deploys the PHX book's Apps Script (the shared SheetAccess.gs + LedgerApp.gs + PhxApp.gs) to the PHX-Cash sheet's
// script project ("PHX-Cash"), keeping the same web app URL (the "phx" book in ../../config.js). The sheet's own files
// there (Cash, PigLovers, CrewTips, OnEdit, Globals, Stripe, Shared, ...) and its handleEdit trigger are left as they are.
// The work is done by the shared internal/apps/google-sheet/deploy.js.
// Commands: node deploy.js help   (one-time setup: ../../SETUP.md)
'use strict';
const fs = require('fs'), path = require('path');
const shared = path.join(__dirname, '..', '..', '..', 'google-sheet');
const configJs = path.join(__dirname, '..', '..', 'config.js');
const phx = (fs.readFileSync(configJs, 'utf8').match(/id:\s*'phx'[\s\S]*?scriptUrl:\s*'([^']+)'/) || [])[1];

require(path.join(shared, 'deploy.js')).run({
  name: 'PhxApp',
  files: [
    { name: 'SheetAccess', path: path.join(shared, 'SheetAccess.gs') },
    { name: 'LedgerApp', path: path.join(__dirname, '..', 'LedgerApp.gs') },
    { name: 'PhxApp', path: path.join(__dirname, 'PhxApp.gs') }
  ],
  configJs: configJs,
  scriptUrl: phx,
  deployJson: path.join(__dirname, 'deploy.json'),
  home: '~/.st-maintenance-deploy',     // the same deploy sign-in as Maintenance and the Andrew book
  setupFunction: 'phxSetup'
});

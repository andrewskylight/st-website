#!/usr/bin/env node
// Deploys the Maintenance app's Apps Script (the shared SheetAccess.gs + MaintenanceApp.gs) to the
// Maintenance sheet, keeping the same web app URL. The work is done by the shared
// internal/apps/google-sheet/deploy.js. Commands: node deploy.js help   (one-time setup: SETUP.md)
'use strict';
const path = require('path');
const shared = path.join(__dirname, '..', '..', 'google-sheet');

require(path.join(shared, 'deploy.js')).run({
  name: 'MaintenanceApp',
  files: [
    { name: 'SheetAccess', path: path.join(shared, 'SheetAccess.gs') },
    { name: 'MaintenanceApp', path: path.join(__dirname, 'MaintenanceApp.gs') }
  ],
  configJs: path.join(__dirname, '..', 'config.js'),
  deployJson: path.join(__dirname, 'deploy.json'),
  home: '~/.st-maintenance-deploy',     // where `node deploy.js login` saved your sign-in
  setupFunction: 'maSetup'
});

#!/usr/bin/env node
// Deploys the SuperValue app's Apps Script (the shared SheetAccess.gs + SuperValueApp.gs) to the
// Super Value sheet, keeping the same web app URL. Code.gs in that project is left as it is.
// The work is done by shared/deploy.js (copied from st-website, see shared/FROM.md).
// Commands: node deploy.js help   (one-time setup: SETUP.md)
'use strict';
const path = require('path');
const shared = path.join(__dirname, '..', 'shared');

require(path.join(shared, 'deploy.js')).run({
  name: 'SuperValueApp',
  files: [
    { name: 'SheetAccess', path: path.join(shared, 'SheetAccess.gs') },
    { name: 'SuperValueApp', path: path.join(__dirname, 'SuperValueApp.gs') }
  ],
  configJs: path.join(__dirname, '..', 'docs', 'config.js'),
  deployJson: path.join(__dirname, 'deploy.json'),
  home: '~/.st-maintenance-deploy',     // the same deploy sign-in as the Maintenance app (same Google account)
  setupFunction: 'svaSetup'
});

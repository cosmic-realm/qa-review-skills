// Cucumber loads formatters with import(), which can't read TypeScript. This file is the bridge to after-run.mts.
require('tsx/cjs');
module.exports = require('./after-run.mts');

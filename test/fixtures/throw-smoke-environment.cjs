'use strict';

const smokeProfile = require('../../scripts/smoke-profile.cjs');

smokeProfile.createIsolatedSmokeEnvironment = () => {
  throw new Error('intentional smoke setup failure');
};

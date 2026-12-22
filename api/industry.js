const { handle, getIndustries } = require('../lib/handler');
module.exports = handle(() => 'industry', () => getIndustries());

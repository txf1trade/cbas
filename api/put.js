const { handle, src } = require('../lib/handler');
module.exports = handle(() => 'put', () => src.getPutOptions());

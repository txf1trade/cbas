const { handle, getPrices } = require('../lib/handler');
module.exports = handle(() => 'prices', () => getPrices());

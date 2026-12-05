const { handle, getConversionPrices } = require('../lib/handler');
module.exports = handle(() => 'conv', () => getConversionPrices());
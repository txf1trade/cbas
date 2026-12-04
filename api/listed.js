const { handle, src } = require('../lib/handler');
module.exports = handle(() => 'listed', () => src.getNewListings());

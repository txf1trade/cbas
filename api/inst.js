const { handle, src } = require('../lib/handler');
module.exports = handle((q) => `inst:${q.type || 'Daily'}:${q.date || ''}`, (q) => src.getInstTrading(q.date || '', q.type || 'Daily'));

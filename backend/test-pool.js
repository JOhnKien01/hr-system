const pool = require('./config/db');
console.log('query type:', typeof pool.query);
console.log('execute type:', typeof pool.execute);
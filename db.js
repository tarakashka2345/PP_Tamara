const { Pool } = require('pg');

const pool = new Pool({
  user: 'postgres',
  password: 'Azxcvbnm8106', 
  host: 'localhost',
  port: 5432,
  database: 'starih_hinkalych'
});

module.exports = pool;
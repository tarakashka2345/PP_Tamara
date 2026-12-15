const { Pool } = require('pg');


const pool = new Pool(
  process.env.DATABASE_URL 
    ? { 
        connectionString: process.env.DATABASE_URL, 
        ssl: { rejectUnauthorized: false } 
      } 
    : {
        user: 'postgres',
        password: 'Azxcvbnm8106', // Твой локальный пароль
        host: 'localhost',
        port: 5432,
        database: 'starih_hinkalych'
      }
);

module.exports = pool;
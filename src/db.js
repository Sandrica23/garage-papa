const mysql = require('mysql2/promise');

module.exports = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  user: 'garage',
  password: process.env.DB_PASSWORD,
  database: 'garage',
  charset: 'utf8mb4',
});

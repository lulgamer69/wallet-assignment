const mysql = require('mysql2/promise');

const portSetting = process.env.DB_PORT || '3306';
const port = Number(portSetting);
if (!/^\d+$/.test(portSetting) || port < 1 || port > 65535) {
  const error = new RangeError('DB_PORT must be an integer from 1 to 65535.');
  error.code = 'DB_INVALID_PORT';
  throw error;
}

// Keep connection settings here so feature code can reuse one pool.
// Load the environment before importing this module in any entry point that uses it.
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // The schema stores UTC dates. Read them as UTC in Node as well.
  timezone: 'Z',
  // Use the public key we obtained from MySQL for local password authentication.
  // This lets the driver protect the password without fetching an unknown key.
  serverPublicKey: process.env.DB_SERVER_PUBLIC_KEY,
  ssl: process.env.DB_SSL === 'true'
    ? { rejectUnauthorized: true }
    : undefined,
  // Stop waiting after five seconds if MySQL does not accept a connection.
  connectTimeout: 5000,
  connectionLimit: 10,
  waitForConnections: true,
  // Reject overload before a long queue can build up in memory.
  queueLimit: 64,
});

// The pool opens connections when work arrives and reuses idle connections.
// If all ten are busy, new queries wait for one to become available.
// pool.query() and pool.execute() return their connections to the pool automatically.
module.exports = pool;

const path = require('node:path');
const dotenv = require('dotenv');

async function checkDatabase() {
  if (!process.env.DB_USER || !process.env.DB_NAME) {
    console.log('[Database] Failed (DB_CONFIG_MISSING): Set DB_USER and DB_NAME in backend/.env.');
    return;
  }

  try {
    // Creating a pool alone does not connect. Running a small query proves
    // that MySQL accepted the login and opened the configured database.
    const pool = require('./config/database');
    await pool.query('SELECT 1');
    console.log('[Database] Connected to MySQL. Startup query passed.');
  } catch (error) {
    // Explain common failures without printing a password or raw driver error.
    const reasons = {
      DB_INVALID_PORT: 'Set DB_PORT to an integer from 1 to 65535.',
      ECONNREFUSED: 'MySQL refused the connection. Check that it is running and check DB_HOST and DB_PORT.',
      ETIMEDOUT: 'MySQL did not respond in time. Check the server and the network connection.',
      ENOTFOUND: 'The database host could not be found. Check DB_HOST.',
      ER_ACCESS_DENIED_ERROR: 'MySQL rejected the login. Check DB_USER and DB_PASSWORD.',
      ER_BAD_DB_ERROR: 'The database does not exist. Check DB_NAME and apply the schema.',
      ER_DBACCESS_DENIED_ERROR: 'The account cannot access this database. Check its MySQL grants.',
      PROTOCOL_CONNECTION_LOST: 'MySQL closed the connection before the startup query finished.',
      PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED: 'Set DB_SERVER_PUBLIC_KEY to the trusted public key from your local MySQL server.',
    };
    const code = error.code || 'DB_CHECK_FAILED';
    const reason = reasons[code] || 'The startup query failed. Check the MySQL service logs for details.';
    console.log(`[Database] Failed (${code}): ${reason}`);
  }
}

function startServer() {
  // Use the same .env file regardless of the folder we start Node from.
  // Values already set in the shell take priority over values from the file.
  const envFile = path.join(__dirname, '..', '.env');
  const { error } = dotenv.config({ path: envFile, quiet: true });

  if (error && error.code !== 'ENOENT') {
    console.log('[Backend] Failed (ENV_READ_FAILED): Check that backend/.env is readable.');
    process.exitCode = 1;
    return;
  }

  const portSetting = process.env.PORT || '3000';
  const port = Number(portSetting);
  if (!/^\d+$/.test(portSetting) || port < 1 || port > 65535) {
    console.log('[Backend] Failed (INVALID_PORT): Set PORT to an integer from 1 to 65535.');
    process.exitCode = 1;
    return;
  }

  // app.js defines the HTTP behavior. This file opens the network listener.
  const app = require('./app');
  const host = '127.0.0.1';
  const server = app.listen(port, host);

  server.once('listening', () => {
    console.log(`[Backend] Listening on http://${host}:${port}`);
    // Check MySQL separately so /health still answers if the database is down.
    void checkDatabase();
  });

  server.on('error', (error) => {
    const reasons = {
      EADDRINUSE: 'The port is already in use. Stop the other process or change PORT.',
      EACCES: 'Permission was denied. Choose a port your account can use.',
    };
    const code = error.code || 'HTTP_LISTEN_FAILED';
    const reason = reasons[code] || 'The HTTP server could not open the port.';
    console.log(`[Backend] Failed (${code}) on port ${port}: ${reason}`);
    process.exitCode = 1;
  });
}

startServer();

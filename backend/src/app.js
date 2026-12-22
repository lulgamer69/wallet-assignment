const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');
const walletRouter = require('./routes/wallet.routes');

// This module assembles the app. server.js decides when and where it listens.
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  // Wallet balances and history can change between requests.
  res.set('Cache-Control', 'no-store');
  next();
});

// Middleware runs in registration order. Each function can respond or pass
// control to the next one. CORS tells browsers which origins can read responses.
// Support local development and the deployed frontend's exact origin.
const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const frontendOrigin = process.env.FRONTEND_ORIGIN?.trim();
app.use(cors({ origin: frontendOrigin ? [localOrigin, frontendOrigin] : localOrigin, maxAge: 600 }));

// Wallet routes read their own JSON bodies to preserve the exact money amounts.
app.use(walletRouter);

// This is a process health check. It can respond even if MySQL is unavailable.
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use((req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

// Register error middleware after the middleware and routes it handles.
app.use(errorHandler);

module.exports = app;

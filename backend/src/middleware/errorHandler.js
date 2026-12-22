const { STATUS_CODES } = require('node:http');

// Express recognizes error middleware by its four parameters.
// It reaches this handler after next(error), a synchronous throw, or a rejected
// promise returned by a route or middleware.
function errorHandler(error, req, res, next) {
  // Once a response has started, let Express close the connection.
  // Pass a safe error because Express can log what it receives.
  if (res.headersSent) {
    return next(new Error('Response failed after headers were sent'));
  }

  if (error.code === 'POOL_ENQUEUELIMIT') {
    return res.status(503).json({ error: 'The wallet service is busy. Wait a moment and try again.' });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request contains invalid JSON. Check its format and try again.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large. Shorten the description and try again.' });
  }

  const status = error.status ?? error.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ error: STATUS_CODES[status] || 'Request failed' });
  }

  // Use a fixed response so database details, stack traces, and request data
  // from the underlying error stay private.
  return res.status(500).json({ error: 'Internal Server Error' });
}

module.exports = errorHandler;

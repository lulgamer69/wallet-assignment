const express = require('express');
const {
  createWallet,
  recordTransaction,
  listTransactions,
  getWallet,
  getWalletSummary,
} = require('../services/wallet.service');

const router = express.Router();

const parseWalletBody = express.json({
  reviver(key, value, context) {
    // Keep the original digits of a JSON number. JavaScript's normal number
    // conversion can round large amounts before we get a chance to validate them.
    if ((key === 'balance' || key === 'amount') && typeof value === 'number') {
      return JSON.rawJSON(context.source);
    }
    return value;
  },
});

function sendBalance(res, result) {
  // Keep the exact stored decimal in the JSON response.
  return res.status(200).json({ ...result, balance: JSON.rawJSON(result.balance) });
}

function logDatabaseFailure(endpoint, error, fallbackCode) {
  const code = error.code || fallbackCode;
  const reason = code === 'ER_TABLEACCESS_DENIED_ERROR' || code === 'ER_COLUMNACCESS_DENIED_ERROR'
    ? 'MySQL denied a database operation. Check the backend account grants.'
    : 'The wallet request could not complete. Check the MySQL connection and schema.';
  console.log(`[Database] ${endpoint} failed (${code}): ${reason}`);
}

function isWalletId(value) {
  // Keep IDs as strings. BigInt only checks the range without rounding.
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)
    && BigInt(value) <= 18446744073709551615n;
}

function parsePageNumber(value) {
  // Query parameters arrive as text. Accept only one whole number per field.
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
}

router.post('/setup', parseWalletBody, async (req, res) => {
  const { name, balance = JSON.rawJSON('0') } = req.body ?? {};
  const walletName = typeof name === 'string' ? name.trim() : '';
  if (!walletName || [...walletName].length > 255) {
    return res.status(400).json({ error: 'Name must contain 1 to 255 characters.' });
  }

  // Omit balance to start at zero. The digit limits match MySQL DECIMAL(19, 4).
  const amount = JSON.isRawJSON(balance) ? balance.rawJSON : '';
  if (!/^\d{1,15}(?:\.\d{1,4})?$/.test(amount)) {
    return res.status(400).json({
      error: 'Balance must be a non-negative JSON number in decimal notation with up to 15 whole digits and 4 decimal places.',
    });
  }

  try {
    return sendBalance(res, await createWallet(walletName, amount));
  } catch (error) {
    logDatabaseFailure('POST /setup', error, 'SETUP_FAILED');
    // Express 5 sends a rejected route promise to the shared error handler.
    throw error;
  }
});

router.post('/transact/:walletId', parseWalletBody, async (req, res) => {
  const { walletId } = req.params;
  if (!isWalletId(walletId)) {
    return res.status(400).json({ error: 'Wallet ID must be a valid positive wallet ID.' });
  }

  const { amount, description } = req.body ?? {};
  const amountText = JSON.isRawJSON(amount) ? amount.rawJSON : '';
  // A credit or debit must change the balance. Reject zero and excess digits
  // before MySQL has an opportunity to round anything.
  if (!/^-?\d{1,15}(?:\.\d{1,4})?$/.test(amountText) || /^-?0(?:\.0+)?$/.test(amountText)) {
    return res.status(400).json({
      error: 'Amount must be a non-zero JSON number in decimal notation with up to 15 whole digits and 4 decimal places.',
    });
  }

  const note = typeof description === 'string' ? description.trim() : '';
  if (!note || Buffer.byteLength(note, 'utf8') > 65535) {
    return res.status(400).json({ error: 'Description is required and must fit in 65,535 UTF-8 bytes.' });
  }

  try {
    const result = await recordTransaction(walletId, amountText, note);
    if (result.error === 'WALLET_NOT_FOUND') {
      return res.status(404).json({ error: 'Wallet not found.' });
    }
    if (result.error === 'INSUFFICIENT_BALANCE') {
      return res.status(409).json({
        error: 'Insufficient balance. Enter a smaller amount or add money to your wallet.',
      });
    }
    if (result.error === 'BALANCE_OUT_OF_RANGE') {
      return res.status(400).json({ error: 'The new balance is outside the supported range.' });
    }
    return sendBalance(res, result);
  } catch (error) {
    logDatabaseFailure('POST /transact/:walletId', error, 'TRANSACTION_FAILED');
    throw error;
  }
});

router.get('/transactions', async (req, res) => {
  const { walletId, skip = '0', limit = '25' } = req.query;
  if (!isWalletId(walletId)) {
    return res.status(400).json({ error: 'Wallet ID must be a valid positive wallet ID.' });
  }

  const offset = parsePageNumber(skip);
  const pageSize = parsePageNumber(limit);
  if (!Number.isSafeInteger(offset)) {
    return res.status(400).json({ error: 'Skip must be a non-negative whole number in the supported range.' });
  }
  // Keep each history response bounded. The frontend reads more with skip.
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return res.status(400).json({ error: 'Limit must be a whole number from 1 to 100.' });
  }

  try {
    const transactions = await listTransactions(walletId, offset, pageSize);
    // MySQL sends exact decimals as text. Write those digits as JSON numbers
    // without converting them to JavaScript numbers first.
    return res.status(200).json(transactions.map(transaction => ({
      ...transaction,
      amount: JSON.rawJSON(transaction.amount),
      balance: JSON.rawJSON(transaction.balance),
    })));
  } catch (error) {
    logDatabaseFailure('GET /transactions', error, 'TRANSACTION_LIST_FAILED');
    throw error;
  }
});

router.get('/wallet/:id/summary', async (req, res) => {
  const { id } = req.params;
  if (!isWalletId(id)) {
    return res.status(400).json({ error: 'Wallet ID must be a valid positive wallet ID.' });
  }
  try {
    const summary = await getWalletSummary(id);
    if (!summary) return res.status(404).json({ error: 'Wallet not found.' });
    // Keep these totals as decimal strings, including totals larger than any one transaction.
    return res.json(summary);
  } catch (error) {
    logDatabaseFailure('GET /wallet/:id/summary', error, 'WALLET_SUMMARY_FAILED');
    throw error;
  }
});

router.get('/wallet/:id', async (req, res) => {
  // Express puts the part of the URL after /wallet/ in req.params.id.
  const { id } = req.params;
  if (!isWalletId(id)) {
    return res.status(400).json({ error: 'Wallet ID must be a valid positive wallet ID.' });
  }

  try {
    const wallet = await getWallet(id);
    if (!wallet) {
      return res.status(404).json({ error: 'Wallet not found.' });
    }
    return sendBalance(res, wallet);
  } catch (error) {
    logDatabaseFailure('GET /wallet/:id', error, 'WALLET_LOOKUP_FAILED');
    throw error;
  }
});

module.exports = router;

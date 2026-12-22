async function withWalletTransaction(work) {
  // Load the pool when a request needs it, so Express can run /health on its own.
  const pool = require('../config/database');

  // A MySQL transaction belongs to one connection. Borrow one for every step.
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    // Finish the transaction before the route sends a success response.
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // Close a connection whose rollback failed instead of reusing it.
      connection.destroy();
      console.log('[Database] Wallet rollback could not be confirmed. The connection was closed.');
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function createWallet(name, amount) {
  return withWalletTransaction(async (connection) => {
    // The placeholders keep user input separate from the SQL. Pass the amount
    // as decimal text so MySQL stores the exact digits in its DECIMAL column.
    await connection.execute(
      'INSERT INTO wallets (name, balance) VALUES (?, ?)',
      [name, amount],
    );

    // LAST_INSERT_ID() is specific to this connection. Copy the new wallet's
    // balance and date so the opening entry matches it, even for a zero balance.
    await connection.execute(`
      INSERT INTO transactions (wallet_id, amount, balance, description, type, created_at)
      SELECT id, balance, balance, 'Setup', 'CREDIT', created_at
      FROM wallets
      WHERE id = LAST_INSERT_ID()
    `);

    // The last generated ID now belongs to the transaction. Read both IDs and
    // the decimal as strings so large values keep every digit.
    const [rows] = await connection.execute(`
      SELECT CAST(wallet_id AS CHAR) AS id,
             CAST(balance AS CHAR) AS balance,
             CAST(id AS CHAR) AS transactionId,
             created_at AS date
      FROM transactions
      WHERE id = LAST_INSERT_ID()
    `);
    const { id, balance, transactionId, date } = rows[0];

    return { id, balance, transactionId, name, date };
  });
}

async function recordTransaction(walletId, amount, description) {
  return withWalletTransaction(async (connection) => {
    // Lock this wallet until commit or rollback so a second request waits for
    // the latest balance. Let MySQL add the exact decimal amounts.
    const [wallets] = await connection.execute(`
      SELECT balance + CAST(? AS DECIMAL(19, 4)) AS nextBalance
      FROM wallets
      WHERE id = CAST(? AS UNSIGNED)
      FOR UPDATE
    `, [amount, walletId]);
    if (wallets.length === 0) {
      return { error: 'WALLET_NOT_FOUND' };
    }

    // SQL returns the decimal as text. Reject results that would not fit in
    // the wallet column, even if the server is allowed to truncate values.
    const balance = wallets[0].nextBalance;
    // Check the exact result while this request still holds the wallet lock.
    // Return before either write if the debit would overdraw the wallet.
    if (amount.startsWith('-') && balance.startsWith('-')) {
      return { error: 'INSUFFICIENT_BALANCE' };
    }
    const wholeDigits = balance.split('.')[0].replace('-', '');
    if (wholeDigits.length > 15) {
      return { error: 'BALANCE_OUT_OF_RANGE' };
    }

    const type = amount.startsWith('-') ? 'DEBIT' : 'CREDIT';
    await connection.execute(
      'UPDATE wallets SET balance = ? WHERE id = CAST(? AS UNSIGNED)',
      [balance, walletId],
    );
    await connection.execute(`
      INSERT INTO transactions (wallet_id, amount, balance, description, type)
      VALUES (CAST(? AS UNSIGNED), ?, ?, ?, ?)
    `, [walletId, amount, balance, description, type]);

    // Read the generated ID as text to keep large IDs exact in the response.
    const [rows] = await connection.execute('SELECT CAST(LAST_INSERT_ID() AS CHAR) AS transactionId');
    return { balance, transactionId: rows[0].transactionId };
  });
}

async function listTransactions(walletId, skip, limit) {
  // A single read can use the pool directly. It does not need a write transaction.
  const pool = require('../config/database');

  // Filter by wallet before taking a page. Sort by the numeric ID when dates
  // tie so two transactions created in the same millisecond stay in order.
  // Pass the page numbers as digit strings for MySQL's integer LIMIT arguments.
  const [rows] = await pool.execute(`
    SELECT CAST(t.id AS CHAR) AS id,
           CAST(t.wallet_id AS CHAR) AS walletId,
           t.amount, t.balance, t.description, t.created_at AS date, t.type
    FROM transactions AS t
    WHERE t.wallet_id = CAST(? AS UNSIGNED)
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT ? OFFSET ?
  `, [walletId, String(limit), String(skip)]);
  return rows;
}

async function getWallet(id) {
  const pool = require('../config/database');

  // The primary key identifies one wallet. Bind the ID separately so it
  // stays a value, and return it as text so large IDs keep every digit.
  // The wallet row already holds the current balance and creation date.
  const [rows] = await pool.execute(`
    SELECT CAST(id AS CHAR) AS id, name, balance, created_at AS date
    FROM wallets
    WHERE id = CAST(? AS UNSIGNED)
  `, [id]);
  return rows[0];
}

async function getWalletSummary(id) {
  const pool = require('../config/database');
  // SUM works on exact MySQL decimals. The subquery uses the wallet/date index
  // to find the last balance before this month in UTC.
  const [rows] = await pool.execute(`
    SELECT COALESCE(SUM(CASE WHEN t.type = 'CREDIT' THEN t.amount END), 0.0000) AS credit,
           COALESCE(-SUM(CASE WHEN t.type = 'DEBIT' THEN t.amount END), 0.0000) AS debit,
           (
             SELECT earlier.balance
             FROM transactions AS earlier
             WHERE earlier.wallet_id = w.id
               AND earlier.created_at < CAST(DATE_FORMAT(UTC_DATE(), '%Y-%m-01') AS DATETIME)
             ORDER BY earlier.created_at DESC, earlier.id DESC
             LIMIT 1
           ) AS openingBalance
    FROM wallets AS w
    LEFT JOIN transactions AS t ON t.wallet_id = w.id
    WHERE w.id = CAST(? AS UNSIGNED)
    GROUP BY w.id
  `, [id]);
  return rows[0];
}

module.exports = { createWallet, recordTransaction, listTransactions, getWallet, getWalletSummary };

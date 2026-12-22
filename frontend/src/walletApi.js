const apiUrl = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

async function request(path, options = {}) {
  const timeout = AbortSignal.timeout(15000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const isWrite = options.method === 'POST';
  const unconfirmed = 'We could not confirm that the change was saved. Check your wallet before trying again.';
  let response;
  let body;
  try {
    response = await fetch(apiUrl + path, { ...options, signal });
    body = await response.text();
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (isWrite) throw new Error(unconfirmed);
    throw new Error(timeout.aborted
      ? 'The wallet service took too long to respond. Try again.'
      : 'Could not reach the wallet service. Check your connection and try again.');
  }

  let data;
  try {
    // Keep the original balance digits for display. A browser Number can round
    // a valid MySQL decimal when it has many digits.
    data = JSON.parse(body, (key, value, context) =>
      (key === 'balance' || key === 'amount') && typeof value === 'number' ? context.source : value);
  } catch {
    throw new Error(isWrite ? unconfirmed : 'The wallet service returned an unexpected response. Try again.');
  }
  if (!response.ok) {
    const message = response.status < 500 || response.status === 503 ? data?.error
      : isWrite ? unconfirmed : 'The wallet service could not complete the request. Try again.';
    const error = new Error(message || 'The wallet request failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function post(path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// The backend accepts a JSON number. Send the validated digits as a number
// token without converting them through floating point in the browser.
export function createWallet(name, balance) {
  return post('/setup', { name, balance: JSON.rawJSON(balance) });
}

export function getWallet(id, signal) {
  return request('/wallet/' + encodeURIComponent(id), { signal });
}

export async function getWalletSummary(id, signal) {
  const summary = await request('/wallet/' + encodeURIComponent(id) + '/summary', { signal });
  const isDecimal = value => typeof value === 'string' && /^-?\d+(?:\.\d{1,4})?$/.test(value);
  if (!summary || !isDecimal(summary.credit) || !isDecimal(summary.debit) ||
      (summary.openingBalance !== null && !isDecimal(summary.openingBalance))) {
    throw new Error('The wallet service returned totals we could not display. Try again.');
  }
  return summary;
}

export function getRecentTransactions(id, signal) {
  return request('/transactions?walletId=' + encodeURIComponent(id) + '&skip=0&limit=3', { signal });
}

export function recordTransaction(id, amount, description) {
  return post('/transact/' + encodeURIComponent(id), {
    amount: JSON.rawJSON(amount),
    description,
  });
}

// Read a page of history for the Transactions page.
function getTransactionPage(id, skip, limit, signal) {
  return request('/transactions?walletId=' + encodeURIComponent(id) + '&skip=' + skip + '&limit=' + limit, { signal });
}

// The API returns one batch at a time. Read every batch for wallet totals and history.
export async function getWalletTransactions(walletId, signal) {
  const rows = [];
  const limit = 100;
  for (let skip = 0; ; skip += limit) {
    const batch = await getTransactionPage(walletId, skip, limit, signal);
    rows.push(...batch);
    if (batch.length < limit) return rows;
  }
}

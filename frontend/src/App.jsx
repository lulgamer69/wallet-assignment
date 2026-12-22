import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createWallet, getWallet, recordTransaction, getRecentTransactions } from './walletApi.js';
import Transactions, { TransactionDetails } from './Transactions.jsx';
import DashboardNavigation, { ThemeSwitch } from './DashboardNavigation.jsx';
import { CopyWalletId, HomeBalance, HomeIcon, HomeWalletCard, QuickInsights, useWalletTotals } from './HomeWalletCards.jsx';
import { amountUnits, formatWalletMoney, normalizeWalletAmount } from './walletMoney.js';
import './dashboard-layout.css';
import './transaction-overview.css';
import './home-overview.css';
import './wallet-motion.css';

const walletKey = 'wallet-management.wallet-id';
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'UTC',
});

function homeDate(value) {
  const date = new Date(value);
  return `${dateFormat.format(date)}, ${timeFormat.format(date)}`;
}

function savedWalletId() {
  try {
    return localStorage.getItem(walletKey);
  } catch {
    return null;
  }
}

function SetupForm({ onCreated, onError, clearError, onCancel }) {
  const [name, setName] = useState('');
  const [initialBalance, setInitialBalance] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    clearError();
    setError('');
    setPending(true);
    try {
      const walletName = name.trim();
      if (!walletName) throw new Error('Enter your name to create a wallet.');
      const amount = normalizeWalletAmount(initialBalance.trim() || '0', { allowZero: true });
      onCreated(await createWallet(walletName, amount));
    } catch (failure) {
      if (onCancel) setError(failure.message);
      else onError('Could not create wallet', failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel form-panel" aria-labelledby="setup-heading">
      <h2 id="setup-heading">Create a wallet</h2>
      <form className="wallet-form" onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending}>
          <label htmlFor="wallet-name">Your name</label>
          <input id="wallet-name" placeholder="e.g. Alex Morgan" value={name}
            maxLength={255} required onChange={event => setName(event.target.value)} />
          <label htmlFor="opening-balance">Initial balance <span className="optional">Optional</span></label>
          <div className="home-amount-field">
            <span aria-hidden="true">₹</span>
            <input id="opening-balance" inputMode="decimal" placeholder="0.00" value={initialBalance}
              aria-describedby="opening-hint" onChange={event => setInitialBalance(event.target.value)} />
          </div>
          <p className="field-hint" id="opening-hint">Leave blank to start at zero. Up to four decimal places.</p>
        </fieldset>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary-button" disabled={pending}>
          {pending ? 'Creating wallet…' : 'Create wallet'} <span aria-hidden="true">↗</span>
        </button>
        {onCancel && <button type="button" className="home-wallet-cancel" onClick={onCancel} disabled={pending}>Cancel</button>}
      </form>
    </section>
  );
}

function TransactionForm({ walletId, availableBalance, onRecorded, onMissing, onError, clearError }) {
  const [type, setType] = useState('credit');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState(false);
  const credit = type === 'credit';

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    clearError();
    try {
      const amount = normalizeWalletAmount(amountInput);
      setAmountInput(amount);

      // Compare integers for an exact balance check, even for 0.0001.
      // The server rechecks the balance before saving in case it changed.
      if (!credit && amountUnits(amount) > amountUnits(availableBalance)) {
        onError('Insufficient balance', 'Enter a smaller amount or add money to your wallet.');
        return;
      }

      const note = description.trim();
      if (!note) throw new Error('Enter a description for the transaction.');
      if (new TextEncoder().encode(note).length > 65535) throw new Error('The description is too long.');
      setPending(true);
      // The toggle decides the sign. recordTransaction sends these exact
      // digits as a JSON number without converting them to a JavaScript Number.
      const result = await recordTransaction(walletId, credit ? amount : '-' + amount, note);
      onRecorded(result.balance, credit);
      setAmountInput('');
      setDescription('');
    } catch (failure) {
      if (failure.status === 404) onMissing();
      else onError(credit ? 'Could not add money' : 'Could not spend money', failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel form-panel home-move" aria-label="Move money">
      <form className="wallet-form" onSubmit={submit}>
        <fieldset disabled={pending}>
          <div className="segments" data-transaction-type={type} role="group" aria-label="Transaction type">
            <button type="button" aria-pressed={credit} onClick={() => setType('credit')}>
              Add Money
            </button>
            <button type="button" aria-pressed={!credit} onClick={() => setType('debit')}>
              Spend Money
            </button>
          </div>
          <label htmlFor="transaction-amount">Amount</label>
          <div className="home-amount-field">
            <span aria-hidden="true">₹</span>
            <input id="transaction-amount" inputMode="decimal" placeholder="500" value={amountInput}
              required aria-describedby="amount-hint" onChange={event => setAmountInput(event.target.value)} />
          </div>
          <p className="sr-only" id="amount-hint">Up to four decimal places.</p>
          <label htmlFor="transaction-description">Description</label>
          <input id="transaction-description" placeholder={credit ? 'Wallet recharge' : 'What is this for?'} value={description}
            required onChange={event => setDescription(event.target.value)} />
        </fieldset>
        <button className="primary-button" disabled={pending}>
          <HomeIcon name={credit ? 'plus' : 'minus'} />{pending ? 'Saving…' : credit ? 'Add Money' : 'Spend Money'}
        </button>
      </form>
    </section>
  );
}

function WalletDetails({ wallet, onError }) {
  return (
    <section className="panel home-details" aria-labelledby="details-heading">
      <h2 id="details-heading">Wallet Details</h2>
      <dl>
        <div className="home-wallet-name"><dt><HomeIcon name="person" />Wallet Name</dt><dd>{wallet.name}</dd></div>
        <div><dt><HomeIcon name="walletId" />Wallet ID</dt><dd>{wallet.id}<CopyWalletId key={wallet.id} id={wallet.id} onError={onError} /></dd></div>
        <div><dt><HomeIcon name="calendar" />Created On</dt><dd><time dateTime={wallet.date} title="UTC">{homeDate(wallet.date)}</time></dd></div>
        <div><dt><HomeIcon name="shield" />Status</dt><dd><span className="home-wallet-status">Active</span></dd></div>
      </dl>
    </section>
  );
}

function RecentTransactions({ wallet, walletId, revision, balanceHidden, onViewAll, onError, clearError }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(null);
  const detailsRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getRecentTransactions(walletId, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setItems(rows); })
      .catch(failure => {
        if (controller.signal.aborted) return;
        setError(failure.message);
        onError('Could not load recent transactions', failure.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [walletId, revision, attempt, onError]);

  if (!wallet) return null;

  return (
    <section className="panel home-recent dashboard-ledger" aria-labelledby="recent-heading">
      <div className="home-recent-header">
        <h2 id="recent-heading">Recent Transactions</h2>
        <a href="/transactions" onClick={onViewAll}>View All <HomeIcon name="arrow" /></a>
      </div>
      {loading && items.length === 0 && <p className="recent-status" role="status">Loading transactions…</p>}
      {error && <div className="recent-status"><p className="notice error">{error}</p><button type="button" onClick={() => { clearError(); setAttempt(value => value + 1); }}>Try again</button></div>}
      {!loading && !error && items.length === 0 && <p className="recent-status">No transactions yet.</p>}
      {items.length > 0 && (
        <table className="ledger-table" role="table" aria-label="Recent transactions" aria-busy={loading}>
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Description</th><th role="columnheader" scope="col">Type</th>
            <th role="columnheader" scope="col">Date &amp; time</th><th role="columnheader" scope="col">Amount</th>
            <th role="columnheader" scope="col">Balance after</th><th role="columnheader" scope="col"><span className="sr-only">Details</span></th>
          </tr></thead>
          <tbody role="rowgroup">{items.map(item => {
            const credit = item.type === 'CREDIT';
            // The setup row shares the wallet creation timestamp.
            const setup = credit && item.description === 'Setup' && item.date === wallet.date;
            const subtitle = setup ? 'Wallet created with initial amount'
              : credit ? 'Added money to wallet' : 'Spent from wallet';
            return <tr key={item.id} role="row" data-kind={credit ? 'credit' : 'debit'}>
              <td role="cell"><div className="home-recent-description">
                <span><HomeIcon name={credit ? 'plus' : 'minus'} /></span>
                <div><strong>{setup ? 'Initial setup' : item.description}</strong><p>{subtitle}</p></div>
              </div></td>
              <td role="cell"><span className="home-type-pill ledger-type">{credit ? 'Credit' : 'Debit'}</span></td>
              <td role="cell"><time dateTime={item.date} title="UTC">{homeDate(item.date)}</time></td>
              <td role="cell" className="home-recent-amount"><span className="ledger-label" aria-hidden="true">Amount</span>{credit && '+'}{formatWalletMoney(amountUnits(item.amount))}</td>
              <td role="cell"><span className="ledger-label" aria-hidden="true">Balance after</span>{balanceHidden ? '••••••' : formatWalletMoney(amountUnits(item.balance))}</td>
              <td role="cell"><button type="button" className="home-recent-action" aria-label={`View recent transaction ${item.id} details`}
                onClick={() => { setSelected(item); detailsRef.current.showModal(); }}><HomeIcon name="more" /></button></td>
            </tr>;
          })}</tbody>
        </table>
      )}
      <TransactionDetails dialogRef={detailsRef} row={selected} titleId="home-recent-details" balanceHidden={balanceHidden} onClose={() => setSelected(null)} />
    </section>
  );
}

function WalletPopup({ popup, onDismiss }) {
  if (!popup) return null;
  const success = popup.kind === 'success';
  return (
    <aside className="wallet-popup" data-kind={popup.kind} aria-label="Wallet notification">
      <span className="wallet-popup-symbol" aria-hidden="true">{success ? <HomeIcon name="check" /> : '!'}</span>
      <div role={success ? 'status' : 'alert'} aria-atomic="true">
        <strong>{popup.title}</strong>
        {popup.message && <p>{popup.message}</p>}
      </div>
      <button type="button" onClick={onDismiss} aria-label={success ? 'Dismiss confirmation' : 'Dismiss error'}>×</button>
    </aside>
  );
}

export default function App() {
  const [restoreId, setRestoreId] = useState(savedWalletId);
  const [attempt, retry] = useState(0);
  const [wallet, setWallet] = useState(null);
  const createDialog = useRef(null);
  const [setupVersion, setSetupVersion] = useState(0);
  const [loading, setLoading] = useState(Boolean(restoreId));
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [popup, setPopup] = useState(null);
  const [page, setPage] = useState(() => window.location.pathname === '/transactions' ? 'transactions' : 'wallet');
  const reportError = useCallback((title, message) => {
    setPopup(previous => ({ kind: 'error', title, message, id: (previous?.id ?? 0) + 1 }));
  }, []);
  const clearError = () => setPopup(null);

  useEffect(() => {
    if (popup?.kind !== 'success') return;
    const timeout = window.setTimeout(() => {
      setPopup(current => current === popup ? null : current);
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [popup]);

  useEffect(() => {
    const update = () => {
      setPopup(null);
      setPage(window.location.pathname === '/transactions' ? 'transactions' : 'wallet');
    };
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);

  function navigate(event, destination) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (page === destination) return;
    window.history.pushState({}, '', destination === 'wallet' ? '/' : '/transactions');
    clearError();
    setPage(destination);
    // Move focus to the new page after React has rendered its heading.
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.getElementById('page-title')?.focus({ preventScroll: true });
    });
  }
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('wallet-management.theme') || 'light'; } catch { return 'light'; }
  });

  function changeTheme(value) {
    setTheme(value);
    try { localStorage.setItem('wallet-management.theme', value); } catch { /* Theme works for this visit. */ }
  }

  const forgetWallet = useCallback(() => {
    try {
      localStorage.removeItem(walletKey);
    } catch {
      // The current page can still recover if browser storage is blocked.
    }
    setWallet(null);
    setBalanceHidden(false);
    setRestoreId(null);
    setLoading(false);
    setLoadError('');
    setMessage('This wallet could not be found. Create a wallet to continue.');
    reportError('Wallet not found', 'Create a wallet to continue.');
  }, [reportError]);

  useEffect(() => {
    if (!restoreId) return;
    const controller = new AbortController();
    // Only the wallet ID lives in browser storage. Read the latest balance
    // from MySQL through the API each time the page opens.
    getWallet(restoreId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setWallet(data); })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error.status === 404 || error.status === 400) forgetWallet();
        else {
          setLoadError(error.message);
          reportError('Could not open your wallet', error.message);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [restoreId, attempt, forgetWallet, reportError]);

  function handleCreated(created) {
    // Use the confirmed replacement wallet and release the old restore ID.
    setRestoreId(null);
    setWallet(created);
    setBalanceHidden(false);
    setMessage('');
    try {
      localStorage.setItem(walletKey, created.id);
    } catch {
      setMessage('Your wallet was created. This browser could not save its ID for the next visit.');
    }
  }

  function tryAgain() {
    clearError();
    setLoadError('');
    setLoading(true);
    retry(value => value + 1);
  }

  const isTransactions = page === 'transactions';
  // One small summary response feeds both the balance totals and the insights.
  const walletSummary = useWalletTotals(
    isTransactions || loadError ? null : (wallet?.id || restoreId),
    revision,
    reportError,
  );

  return (
    <div className={`shell shell--dashboard ${isTransactions ? 'shell--transactions' : 'shell--home'}`} data-theme={theme}>
      <DashboardNavigation page={page} theme={theme} onThemeChange={changeTheme} onNavigate={navigate}
        onCreateWallet={!isTransactions && wallet ? () => createDialog.current.showModal() : undefined} />
      {!isTransactions && wallet && <dialog className="home-create-dialog" ref={createDialog} aria-labelledby="setup-heading"
        onCancel={event => { if (event.currentTarget.querySelector('[aria-busy="true"]')) event.preventDefault(); }}
        onClose={() => setSetupVersion(value => value + 1)}>
        <SetupForm key={setupVersion} clearError={clearError} onCancel={() => createDialog.current.close()}
          onCreated={created => { createDialog.current?.close(); handleCreated(created); }} />
      </dialog>}
      <main className="main wallet-page-enter" key={page}>
        <header className={`dashboard-page-header ${isTransactions && wallet ? 'dashboard-page-header--with-balance' : ''}`}>
          <div className="dashboard-page-title">
            <h1 id="page-title" tabIndex={-1}>{isTransactions ? 'Transactions' : 'Home'}</h1>
            <p>{isTransactions
              ? (wallet ? `${wallet.name} · Wallet ID ${wallet.id}` : 'Your wallet history')
              : 'Manage your wallet, move money and track your activity.'}</p>
          </div>
          <div className="dashboard-header-theme"><ThemeSwitch theme={theme} onChange={changeTheme} /></div>
          {isTransactions && wallet && <div className="transactions-balance">
            <p>Current balance</p>
            <strong className="value-change" key={wallet.balance}>{formatWalletMoney(amountUnits(wallet.balance))}</strong>
          </div>}
        </header>
        {message && <p className="notice info" role="status">{message}</p>}
        {isTransactions ? (
          loading ? <section className="panel" role="status">Loading wallet…</section> :
          loadError ? <section className="panel"><p className="notice error">{loadError}</p><button className="retry-button" onClick={tryAgain}>Try again</button></section> :
          wallet ? <Transactions wallet={wallet} revision={revision} onError={reportError} clearError={clearError} /> : <section className="panel"><p>Create a wallet to see transactions.</p><a href="/" onClick={event => navigate(event, 'wallet')}>Go to wallet</a></section>
        ) : <>
        <div className={wallet ? 'home-grid' : 'wallet-grid'}>
          <HomeBalance wallet={wallet} summary={walletSummary} hidden={balanceHidden} clearError={clearError}
            onToggle={() => setBalanceHidden(value => !value)} />
          {loading ? (
            <section className="panel form-panel"><h2>Loading wallet</h2><p role="status">Getting your latest balance…</p></section>
          ) : loadError ? (
            <section className="panel form-panel">
              <h2>Could not load your wallet</h2><p className="notice error">{loadError}</p>
              <button className="primary-button" onClick={tryAgain}>Try again</button>
            </section>
          ) : wallet ? (
            <TransactionForm key={wallet.id} walletId={wallet.id} availableBalance={wallet.balance}
              onMissing={forgetWallet} onError={reportError} clearError={clearError}
              onRecorded={(balance, credit) => {
                setWallet(current => current?.id === wallet.id ? { ...current, balance } : current);
                setRevision(value => value + 1);
                setPopup({ kind: 'success', title: credit ? 'Credit recorded.' : 'Debit recorded.' });
              }} />
          ) : (
            <SetupForm onCreated={handleCreated} onError={reportError} clearError={clearError} />
          )}
          {wallet && <>
            <HomeWalletCard key={wallet.id} wallet={wallet} hidden={balanceHidden} onError={reportError} />
            <WalletDetails wallet={wallet} onError={reportError} />
            <QuickInsights summary={walletSummary} hidden={balanceHidden} />
          </>}
        </div>
        {!isTransactions && (wallet || (restoreId && !loadError)) && <RecentTransactions
          key={wallet?.id || restoreId} wallet={wallet} walletId={wallet?.id || restoreId}
          revision={revision} balanceHidden={balanceHidden} onError={reportError} clearError={clearError}
          onViewAll={event => navigate(event, 'transactions')} />}
        </>}
      </main>
      <WalletPopup key={popup?.id} popup={popup} onDismiss={clearError} />
    </div>
  );
}

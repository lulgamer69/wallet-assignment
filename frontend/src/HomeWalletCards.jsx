import React, { useEffect, useState } from 'react';
import { getWalletSummary } from './walletApi.js';
import { amountUnits, formatWalletMoney } from './walletMoney.js';

const cardDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

const iconPaths = {
  contactless: 'M3 9a5 5 0 0 1 0 6m4-8a8 8 0 0 1 0 10m4-13a12 12 0 0 1 0 16m4-18a15 15 0 0 1 0 20',
  eye: 'M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hidden: 'm3 3 18 18M10 5.7a11 11 0 0 1 2-.2c6.5 0 10 6.5 10 6.5a15 15 0 0 1-3.1 3.5M6 7.5A16 16 0 0 0 2 12s3.5 6.5 10 6.5a10 10 0 0 0 4.5-1',
  copy: 'M8 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z',
  check: 'm5 12 4 4L19 6',
  up: 'M5 19 19 5M8 5h11v11',
  down: 'M5 5l14 14M8 19h11V8',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  chart: 'M5 20v-6m7 6V4m7 16V9',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  calendar: 'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  walletId: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm9 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm-4-10 3 3 5-5',
  more: 'M5 12h.01m7 0h.01m7 0h.01',
};

export function HomeIcon({ name }) {
  return <svg className="home-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={iconPaths[name]} /></svg>;
}

function balanceTrend(balance, opening) {
  if (opening === null || opening <= 0n || opening === balance) return null;
  const difference = balance - opening;
  const rising = difference > 0n;
  const magnitude = rising ? difference : -difference;
  const tenths = (magnitude * 1000n + opening / 2n) / opening;
  if (tenths === 0n) return null;
  return { rising, label: `${rising ? '+' : '−'}${tenths / 10n}.${tenths % 10n}%` };
}

export function useWalletTotals(walletId, revision, onError) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!walletId) return;
    const controller = new AbortController();
    getWalletSummary(walletId, controller.signal)
      .then(({ credit, debit, openingBalance }) => {
        if (controller.signal.aborted) return;
        setResult({
          walletId, revision, retry,
          totals: {
            credit: amountUnits(credit),
            debit: amountUnits(debit),
            openingBalance: openingBalance === null ? null : amountUnits(openingBalance),
          },
          error: '',
        });
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        setResult({ walletId, revision, retry, totals: null, error: 'Could not load wallet totals.' });
        onError('Could not load wallet totals', failure.message);
      });
    return () => controller.abort();
  }, [walletId, revision, retry, onError]);

  const current = result?.walletId === walletId && result?.revision === revision && result?.retry === retry ? result : null;
  return { totals: current?.totals ?? null, error: current?.error ?? '', retry: () => setRetry(value => value + 1) };
}

export function HomeBalance({ wallet, summary, hidden, onToggle, clearError }) {
  const { totals, error, retry } = summary;
  const balance = wallet ? amountUnits(wallet.balance) : null;
  const trend = wallet && totals && !hidden ? balanceTrend(balance, totals.openingBalance) : null;
  return (
    <section className="panel home-balance" aria-labelledby="balance-heading">
      <div className="home-balance-heading">
        <h2 id="balance-heading">Current Balance</h2>
        {trend && <span className="home-balance-trend" data-direction={trend.rising ? 'up' : 'down'} title="Compared with the balance at the start of this month (UTC)">
          <HomeIcon name={trend.rising ? 'up' : 'down'} />{trend.label}
          <span className="sr-only"> since the start of this month</span>
        </span>}
      </div>
      <div className="home-balance-value">
        <p aria-live="polite">
          {balance === null ? '—' : hidden ? <><span aria-hidden="true">••••••</span><span className="sr-only">Balance hidden</span></>
            : <span className="value-change" key={wallet.balance}>{formatWalletMoney(balance)}</span>}
        </p>
        {wallet && <button type="button" className="home-balance-eye" onClick={onToggle}
          aria-label={hidden ? 'Show balance' : 'Hide balance'}>
          <HomeIcon name={hidden ? 'hidden' : 'eye'} />
        </button>}
      </div>
      {wallet && <>
        <dl className="home-totals" aria-busy={!totals && !error}>
          {[
            ['credit', 'Total Credit', totals?.credit],
            ['debit', 'Total Debit', totals?.debit],
          ].map(([kind, label, value]) => (
            <div key={kind} data-kind={kind}>
              <dt><span className="home-total-icon"><HomeIcon name="up" /></span>{label}</dt>
              <dd className="home-total-amount">{hidden ? '••••••' : value !== undefined ? formatWalletMoney(value)
                : error ? '—' : <span className="home-total-placeholder" role="img" aria-label="Loading total" />}</dd>
            </div>
          ))}
        </dl>
        {error && <div className="home-total-error" role="status">
          {error} <button type="button" onClick={() => { clearError(); retry(); }}>Retry</button>
        </div>}
      </>}
    </section>
  );
}

export function QuickInsights({ summary, hidden }) {
  const { totals, error } = summary;
  return (
    <section className="panel home-insights" aria-labelledby="insights-heading">
      <h2 id="insights-heading"><span><HomeIcon name="chart" /></span>Quick Insights</h2>
      <ul aria-busy={!totals && !error}>
        {[
          { kind: 'credit', label: 'Money In', icon: 'up', sign: '+', amount: totals?.credit },
          { kind: 'debit', label: 'Money Out', icon: 'down', sign: '−', amount: totals?.debit },
        ].map(({ kind, label, icon, sign, amount }) => (
          <li key={kind} data-kind={kind}>
            <span className="home-insight-icon"><HomeIcon name={icon} /></span>
            <div>
              <strong>{hidden ? '••••••' : amount === undefined ? '—' : (amount > 0n ? sign : '') + formatWalletMoney(amount)}</strong>
              <p>{label}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CopyWalletId({ id, onError }) {
  const [copyStatus, setCopyStatus] = useState('');

  async function copyId() {
    try {
      await navigator.clipboard.writeText(id);
      setCopyStatus('Wallet ID copied.');
    } catch {
      setCopyStatus('Could not copy the wallet ID.');
      onError('Could not copy wallet ID', 'Select the wallet ID and copy it manually.');
    }
  }

  return (
    <span className="home-copy-action">
      <button type="button" onClick={copyId} aria-label="Copy wallet ID" title={copyStatus || 'Copy wallet ID'}>
        <HomeIcon name={copyStatus === 'Wallet ID copied.' ? 'check' : 'copy'} />
      </button>
      <span className="sr-only" role="status">{copyStatus === 'Wallet ID copied.' ? copyStatus : ''}</span>
    </span>
  );
}

export function HomeWalletCard({ wallet, hidden, onError }) {
  return (
    <section className="panel home-card-frame" aria-label="Wallet card">
      <div className="home-card-face">
        <div className="home-card-top">
          <div className="home-card-logo"><span className="dashboard-brand-mark" aria-hidden="true" />Wallet.</div>
          <div className="home-card-id">
            <span>ID: {wallet.id}</span>
            <CopyWalletId key={wallet.id} id={wallet.id} onError={onError} />
          </div>
        </div>
        <div className="home-card-hardware" aria-hidden="true">
          <span className="home-card-chip" />
          <HomeIcon name="contactless" />
        </div>
        <div className="home-card-balance">
          <span className="sr-only">Wallet balance</span>
          <strong>{hidden ? '••••••' : <span className="value-change" key={wallet.balance}>{formatWalletMoney(amountUnits(wallet.balance))}</span>}</strong>
        </div>
        <dl className="home-card-meta">
          <div className="home-card-holder">
            <dt>Wallet holder</dt>
            <dd title={wallet.name}>{wallet.name}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd><time dateTime={wallet.date}>{cardDate.format(new Date(wallet.date))}</time></dd>
          </div>
          <div>
            <dt>Expiry</dt>
            <dd>No expiry</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

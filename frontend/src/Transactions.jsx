import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getWalletTransactions } from './walletApi.js';
import { amountUnits as units, formatWalletMoney } from './walletMoney.js';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
});

const iconPaths = {
  search: 'M15 15l5 5M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z',
  filter: 'M3 4h18l-7 8v6l-4 2v-8z',
  chevron: 'm6 9 6 6 6-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  calendar: 'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  utensils: 'M4 3v5a3 3 0 0 0 6 0V3M7 3v18m11 0V3c-3 1-4 4-4 8h4',
  people: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m16 0v-2a4 4 0 0 0-3-3.9M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm6-6.8a3.5 3.5 0 0 1 0 6.6',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  burger: 'M3 10a9 7 0 0 1 18 0ZM3 14h18M4 18h16v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  outgoing: 'M6 18 18 6M8 6h10v10',
};

function Icon({ name }) {
  return <svg className="history-icon" viewBox="0 0 24 24" aria-hidden="true">
    {name === 'more' ? [5, 12, 19].map(x => <circle key={x} cx={x} cy="12" r="1.9" fill="currentColor" stroke="none" />)
      : <path d={iconPaths[name]} />}
  </svg>;
}

function rowIcon(row) {
  // Match familiar descriptions for display. The API still supplies the actual transaction type.
  const description = row.description.trim().toLowerCase();
  if (description === 'setup') return 'layers';
  if (row.type === 'CREDIT') return 'download';
  if (/\b(burger|sandwich)\b/.test(description)) return 'burger';
  if (/\b(food|meal|lunch|dinner)\b/.test(description)) return 'utensils';
  if (/\b(friend|friends)\b/.test(description)) return 'people';
  return 'outgoing';
}

function dateLabel(date) {
  return `${dateFormat.format(new Date(date))} UTC`;
}
export function TransactionDetails({ dialogRef, row, onClose, titleId, balanceHidden = false }) {
  return (
    <dialog className="history-details" ref={dialogRef} aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>Transaction details</h2>
      {row && <dl>
        <div><dt>Description</dt><dd>{row.description}</dd></div>
        <div><dt>Type</dt><dd>{row.type === 'CREDIT' ? 'Credit' : 'Debit'}</dd></div>
        <div><dt>Date &amp; time</dt><dd>{dateLabel(row.date)}</dd></div>
        <div><dt>Amount</dt><dd>{formatWalletMoney(units(row.amount))}</dd></div>
        <div><dt>Balance after</dt><dd>{balanceHidden ? '••••••' : formatWalletMoney(units(row.balance))}</dd></div>
      </dl>}
      <form method="dialog"><button type="submit">Close</button></form>
    </dialog>
  );
}

function csvCell(value, protectText) {
  // Spreadsheet apps can evaluate cells as formulas. Prefix dangerous text.
  const safe = protectText && /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function downloadCsv(rows) {
  const lines = [
    ['id', 'walletId', 'description', 'type', 'date', 'amount', 'balance'],
    ...rows.map(row => [row.id, row.walletId, row.description, row.type, row.date, row.amount, row.balance]),
  ];
  const csv = lines.map(line => line.map((value, index) => csvCell(String(value), index === 2)).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'wallet-transactions.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Transactions({ wallet, revision, onError, clearError }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date-desc');
  const [type, setType] = useState('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const detailsRef = useRef(null);
  // Keep a full desktop page of history within the viewport.
  const pageSize = 5;

  useEffect(() => {
    const controller = new AbortController();
    async function loadHistory() {
      setLoading(true);
      setError('');
      try {
        const history = await getWalletTransactions(wallet.id, controller.signal);
        if (!controller.signal.aborted) setRows(history);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure.message);
          onError('Could not load transactions', failure.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadHistory();
    return () => controller.abort();
  }, [wallet.id, revision, retry, onError]);

  const sorted = useMemo(() => {
    // The API already gives us newest-first rows. For other orders, parse each
    // sort value once and reuse the sorted list while the user types a search.
    if (sort === 'date-desc') return rows;
    const entries = rows.map(row => ({
      row,
      id: BigInt(row.id),
      key: sort.startsWith('amount') ? units(row.amount) : Date.parse(row.date),
    }));
    const direction = sort.endsWith('desc') ? -1 : 1;
    entries.sort((left, right) => {
      if (left.key !== right.key) return left.key < right.key ? -direction : direction;
      return left.id > right.id ? -1 : left.id < right.id ? 1 : 0;
    });
    return entries.map(entry => entry.row);
  }, [rows, sort]);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term && type === 'ALL') return sorted;
    return sorted.filter(row =>
      (type === 'ALL' || row.type === type) &&
      (!term || [row.description, row.type, row.id, row.amount, row.date, formatWalletMoney(units(row.amount))].some(value => value.toLocaleLowerCase().includes(term))));
  }, [sorted, query, type]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const first = filtered.length ? page * pageSize + 1 : 0;
  const last = page * pageSize + visible.length;

  if (loading) return <section className="panel transactions-loading" role="status">Loading transactions…<div className="skeleton" /></section>;
  if (error) return (
    <section className="panel">
      <p className="notice error">{error}</p>
      <button className="retry-button" onClick={() => { clearError(); setRetry(value => value + 1); }}>Try again</button>
    </section>
  );
  return (
    <section className="panel transactions-table" aria-labelledby="transaction-history-heading">
      <div className="transactions-toolbar">
        <h2 id="transaction-history-heading">Transaction history</h2>
        <div className="history-controls">
          <label className="search-label">
            <span className="sr-only">Search transactions</span>
            <Icon name="search" />
            <input type="search" value={query} placeholder="Search history" onChange={event => { setQuery(event.target.value); setPage(0); }} />
          </label>
          <div className="type-filter" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFilterOpen(false); }} onKeyDown={event => { if (event.key === 'Escape') { setFilterOpen(false); event.currentTarget.querySelector('button').focus(); } }}>
            <button type="button" className="filter-button" aria-expanded={filterOpen} aria-controls="transaction-type-filter" onClick={() => setFilterOpen(open => !open)}>
              <Icon name="filter" />
              <span>Filter{type !== 'ALL' && `: ${type === 'CREDIT' ? 'Credit' : 'Debit'}`}</span>
              <Icon name="chevron" />
            </button>
            {filterOpen && <fieldset id="transaction-type-filter" className="filter-menu">
              <legend>Transaction type</legend>
              {['ALL', 'CREDIT', 'DEBIT'].map(option => <label key={option}>
                <input type="radio" name="transaction-type" value={option} checked={type === option} onChange={event => { event.currentTarget.closest('.type-filter').querySelector('button').focus(); setType(option); setPage(0); setFilterOpen(false); }} />
                {option === 'ALL' ? 'All' : option === 'CREDIT' ? 'Credit' : 'Debit'}
              </label>)}
            </fieldset>}
          </div>
          <label className="sort-label">
            <span>Sort by</span>
            <span className="history-select">
              <select value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}>
                <option value="date-desc">Date: newest first</option><option value="date-asc">Date: oldest first</option>
                <option value="amount-desc">Amount: high to low</option><option value="amount-asc">Amount: low to high</option>
              </select>
              <Icon name="chevron" />
            </span>
          </label>
          <button type="button" className="export-button" onClick={() => downloadCsv(filtered)} disabled={!filtered.length}>
            <Icon name="download" /><span>Export CSV</span>
          </button>
        </div>
      </div>
      <div className="history-table-wrap dashboard-ledger" role="region" aria-label="Transaction history table">
        <table className="ledger-table" role="table" aria-label="Transactions">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Description</th><th role="columnheader" scope="col">Type</th><th role="columnheader" scope="col">Date &amp; time</th>
            <th role="columnheader" scope="col">Amount</th><th role="columnheader" scope="col">Balance after</th><th role="columnheader" scope="col"><span className="sr-only">Details</span></th>
          </tr></thead>
          <tbody role="rowgroup" className="value-change" key={`${sort}:${type}:${page}`}>{visible.map(row => {
            const credit = row.type === 'CREDIT';
            return <tr key={row.id} role="row" data-type={credit ? 'credit' : 'debit'}>
              <td role="cell"><div className="history-description">
                <span className="history-row-icon"><Icon name={rowIcon(row)} /></span><strong>{row.description}</strong>
              </div></td>
              <td role="cell"><span className="history-type ledger-type">{credit ? 'Credit' : 'Debit'}</span></td>
              <td role="cell"><time className="history-date" dateTime={row.date}><Icon name="calendar" /><span>{dateLabel(row.date)}</span></time></td>
              <td role="cell" className="history-amount"><span className="ledger-label" aria-hidden="true">Amount</span>{credit && '+'}{formatWalletMoney(units(row.amount))}</td>
              <td role="cell" className="history-balance"><span className="ledger-label" aria-hidden="true">Balance after</span>{formatWalletMoney(units(row.balance))}</td>
              <td role="cell">
                <button type="button" className="history-more" aria-label={`View transaction ${row.id} details`}
                  onClick={() => { setSelected(row); detailsRef.current.showModal(); }}>
                  <Icon name="more" />
                </button>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {!visible.length && <p className="recent-status">{query || type !== 'ALL' ? 'No matching transactions.' : 'No transactions yet.'}</p>}
      <div className="history-footer">
        <p role="status">Showing {first} – {last} of {filtered.length} {filtered.length === 1 ? 'transaction' : 'transactions'}</p>
        <nav className="history-pagination" aria-label="Transaction history pages">
          <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
          <span aria-current="page" aria-label={`Page ${page + 1} of ${pageCount}`}>{page + 1}</span>
          <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage(value => value + 1)}>Next</button>
        </nav>
      </div>
      <TransactionDetails dialogRef={detailsRef} row={selected} titleId="history-details-title" onClose={() => setSelected(null)} />
    </section>
  );
}

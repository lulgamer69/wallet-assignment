import React, { useEffect, useRef, useState } from 'react';

function Brand({ onNavigate }) {
  return (
    <a className="dashboard-brand flex items-center" href="/" aria-label="Wallet home"
      onClick={event => onNavigate(event, 'wallet')}>
      <span className="dashboard-brand-mark" aria-hidden="true" />
      <span className="dashboard-brand-name">Wallet.</span>
    </a>
  );
}

function NavigationLinks({ page, onNavigate, onCreateWallet }) {
  return (
    <>
      <Brand onNavigate={onNavigate} />
      <nav className="dashboard-links grid" aria-label="Main navigation">
        <a href="/" aria-current={page === 'wallet' ? 'page' : undefined} onClick={event => onNavigate(event, 'wallet')}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm6 11v-7h6v7" />
          </svg>
          <span>Home</span>
        </a>
        <a href="/transactions" aria-current={page === 'transactions' ? 'page' : undefined} onClick={event => onNavigate(event, 'transactions')}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5" />
          </svg>
          <span>Transactions</span>
        </a>
        {onCreateWallet && <button type="button" className="dashboard-create-wallet" aria-haspopup="dialog" onClick={onCreateWallet}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>New wallet</span>
        </button>}
      </nav>
    </>
  );
}

export function ThemeSwitch({ theme, onChange }) {
  return (
    <div className="dashboard-theme flex" data-mode={theme} role="group" aria-label="Color theme">
      <button type="button" aria-label="Light mode" aria-pressed={theme === 'light'} onClick={() => onChange('light')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </svg>
      </button>
      <button type="button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={() => onChange('dark')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.4 15.8A9 9 0 0 1 8.2 3.6a9 9 0 1 0 12.2 12.2Z" />
        </svg>
      </button>
    </div>
  );
}

export default function DashboardNavigation({ page, theme, onThemeChange, onNavigate, onCreateWallet }) {
  const dialogRef = useRef(null);
  const desktopRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia('(width > 1024px)');
    const dialog = dialogRef.current;

    function closeOnDesktop(event) {
      if (event.matches && dialog.open) {
        dialog.close();
        desktopRef.current.querySelector('[aria-current="page"]').focus();
      }
    }

    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function followLink(event, destination) {
    // Keeping real links lets the browser open them in a new tab as usual.
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    dialogRef.current.close();
    onNavigate(event, destination);
  }

  function openDrawer() {
    // A native modal keeps keyboard focus inside the menu and supports Escape.
    dialogRef.current.showModal();
    setOpen(true);
  }

  function createWallet() {
    dialogRef.current.close();
    onCreateWallet();
  }

  function closeFromBackdrop(event) {
    if (event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      event.currentTarget.close();
    }
  }

  return (
    <>
      <aside ref={desktopRef} className="dashboard-sidebar">
        <NavigationLinks page={page} onNavigate={followLink} onCreateWallet={onCreateWallet && createWallet} />
      </aside>
      <header className="dashboard-topbar">
        <button type="button" className="dashboard-nav-toggle grid place-items-center" aria-label="Open navigation"
          aria-haspopup="dialog" aria-controls="dashboard-navigation" aria-expanded={open} onClick={openDrawer}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <Brand onNavigate={followLink} />
        <ThemeSwitch theme={theme} onChange={onThemeChange} />
      </header>
      <dialog ref={dialogRef} id="dashboard-navigation" className="dashboard-drawer" aria-label="Navigation"
        onClose={() => setOpen(false)} onClick={closeFromBackdrop}>
        <form method="dialog" className="dashboard-drawer-controls">
          <button type="submit" className="dashboard-nav-toggle grid place-items-center" aria-label="Close navigation">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </form>
        <NavigationLinks page={page} onNavigate={followLink} onCreateWallet={onCreateWallet && createWallet} />
      </dialog>
    </>
  );
}

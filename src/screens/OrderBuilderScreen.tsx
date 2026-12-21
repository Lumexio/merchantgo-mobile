import { shownName } from '../names';
import { format, useI18n } from '../i18n';
import { money, withTax } from '../money';
import React, { useEffect, useState } from 'react';
import { Lock, Search, Plus, Minus, Utensils, Zap } from 'lucide-react';
import { ModifierModal } from '../components/ModifierModal';
import { addToOpenOrder, buildOrderPayload, fetchMenuCatalog, flushOfflineQueue, settleExpressOrder, submitOrderToCloud, fetchActiveOrders, enqueueOfflineOperation } from '../api/cloudClient';
import type { MerchantSession } from '../api/cloudClient';
import { ShiftControl } from '../components/ShiftControl';
import { AdminSettings } from '../components/AdminSettings';
import { MenuRegistrationModal } from '../components/MenuRegistrationModal';
import { SetupWizard } from '../components/SetupWizard';
import { Receipt } from '../components/Receipt';
import type { ReceiptOrder } from '../components/Receipt';
import { SplitPayment } from '../components/SplitPayment';
import { BranchSwitcher } from '../components/BranchSwitcher';
import { Dialog, ask, notify } from '../components/ui';
import { payByCard, payCardParts, usesTerminal } from '../components/TerminalPayment';
import type { Charge } from '../components/TerminalPayment';
import type { PaymentPart } from '../components/SplitPayment';
import { getLocalBusinessName, getLocalCatalog, getLocalShift, isSoloBusiness, recordLocalOrder, listLocalOrders } from '../localPos';
import type { LocalMenuItem } from '../localPos';

export const CART_BACKUP_KEY = 'merchantgo_mobile_cart_backup';

interface OrderBuilderProps {
  session: MerchantSession;
  onLock: () => void;
  onBranchChange?: () => void;
}

export const OrderBuilderScreen: React.FC<OrderBuilderProps> = ({ session, onLock, onBranchChange }) => {
  const { t } = useI18n();
  const expressTables = [t.order.tables.express1, t.order.tables.express2, t.order.tables.takeout];
  // Cloud restaurants set their tables in the web app; offline registers keep a few generic ones.
  const tableList = session.offline
    ? [t.order.tables.patio, t.order.tables.vip, t.order.tables.bar, t.order.tables.dining].map(name => ({ name, area: '' }))
    : (session.settings?.tables ?? []).map(table => ({ name: table.name, area: table.area || '' }));
  const diningTables = tableList.map(table => table.name);
  const tableAreas = [...new Set(tableList.map(table => table.area))];
  const isSoloModeInit = isSoloBusiness(session);
  // The owner of an offline register manages its menu; cloud menus are managed in the web app.
  const isAdmin = session.role === 'ADMIN' || (session.offline && session.role === 'OWNER');
  const [receipt, setReceipt] = useState<ReceiptOrder | null>(null);
  const [mode, setMode] = useState<'EXPRESS' | 'TABLE'>(isSoloModeInit || !diningTables.length ? 'EXPRESS' : 'TABLE');
  const [activeOperator, setActiveOperator] = useState(() => getLocalShift()?.staffName || session.name);
  
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTable, setSelectedTable] = useState(isSoloModeInit || !diningTables.length ? expressTables[0] : diningTables[0]);
  
  // Each staff member gets their own saved cart, so the next person to unlock never sees (or charges) someone else's.
  const cartKey = `${CART_BACKUP_KEY}:${session.id}`;
  const [cart, setCart] = useState<any[]>(() => {
    localStorage.removeItem(CART_BACKUP_KEY); // the old copy shared by every staff member
    try {
      const saved = localStorage.getItem(cartKey);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  
  // ponytail: Auto-save cart to prevent loss on accidental refresh
  useEffect(() => {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart, cartKey]);
  // A card the terminal approved whose sale the server then refused: a retry of that same cart and amount reuses it
  // instead of charging again. The cart is the sale, so a different sale with the same total never uses it.
  const sale = JSON.stringify(cart);
  const [approvedCharge, setApprovedCharge] = useState<{ id: string; amount: number; sale: string } | null>(null);
  // The same for split sales: card parts already approved on the terminal but not yet recorded.
  const [splitCharges, setSplitCharges] = useState<{ sale: string; charges: Charge[] }>({ sale: '', charges: [] });
  
  const [activeItemForMod, setActiveItemForMod] = useState<any | null>(null);
  const [editingCartItemIdx, setEditingCartItemIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showExpressPayModal, setShowExpressPayModal] = useState(false);
  const [cashTendered, setCashTendered] = useState<number | null>(null);
  const [tip, setTip] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [showAdminSettings, setShowAdminSettings] = useState(false);
  const [showMenuRegistration, setShowMenuRegistration] = useState(false);
  const [showMyOrders, setShowMyOrders] = useState(false);
  const [myOrders, setMyOrders] = useState<any[]>([]);

  const displayCatalog = (items: LocalMenuItem[]) => items.map(item => ({
    id: item.id,
    name: item.name,
    cat: item.category,
    price: item.price,
    image: '🍽️',
  }));
  const [catalog, setCatalog] = useState(() => session.offline ? displayCatalog(getLocalCatalog()) : []);
  const [catalogNotice, setCatalogNotice] = useState('');
  const categories = ['All', ...new Set(catalog.map(item => item.cat))];

  const filteredCatalog = catalog.filter(it => {
    const matchesCat = selectedCategory === 'All' || it.cat === selectedCategory;
    const matchesSearch = it.name.toLowerCase().includes(searchQuery.toLowerCase()) || it.id.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const handleAddItemToCart = (modifiedItem: any) => {
    const existsIndex = cart.findIndex(c => c.customName === modifiedItem.customName);
    if (existsIndex >= 0) {
      const updated = [...cart];
      updated[existsIndex].qty += 1;
      setCart(updated);
    } else {
      setCart([...cart, {
        id: Math.random().toString(),
        menuItemId: modifiedItem.id,
        name: modifiedItem.name,
        note: modifiedItem.note,
        customName: modifiedItem.customName,
        price: modifiedItem.calculatedPrice,
        options: modifiedItem.options,
        qty: 1
      }]);
    }
    setActiveItemForMod(null);
  };

  const handleUpdateCartItem = (modifiedItem: any) => {
    if (editingCartItemIdx !== null) {
      const updated = [...cart];
      updated[editingCartItemIdx].customName = modifiedItem.customName;
      updated[editingCartItemIdx].note = modifiedItem.note;
      setCart(updated);
    }
    setEditingCartItemIdx(null);
  };

  const adjustQty = (idx: number, delta: number) => {
    const updated = [...cart];
    updated[idx].qty += delta;
    if (updated[idx].qty <= 0) {
      updated.splice(idx, 1);
    }
    setCart(updated);
  };

  const { tax, total: cartTotal } = withTax(cart.reduce((sum, item) => sum + (item.price * item.qty), 0), session.settings);
  // Tips are recorded by the server apart from sales, so only cloud registers take them.
  const tipAmount = session.offline ? 0 : Math.max(0, Math.round((Number(tip) || 0) * 100) / 100);
  const due = cartTotal + tipAmount;

  useEffect(() => {
    if (!session.token || session.offline) return;
    flushOfflineQueue(session.token).catch(() => null);
    
    const interval = setInterval(() => {
      if (navigator.onLine) flushOfflineQueue(session.token!).catch(() => null);
    }, 30000);
    
    const handleOnline = () => flushOfflineQueue(session.token!).catch(() => null);
    window.addEventListener('online', handleOnline);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, [session.token, session.offline]);

  // ponytail: Prevent closing app if offline queue is pending
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const queue = JSON.parse(localStorage.getItem('pos_offline_queue') || '[]');
      if (queue.length > 0) {
        e.preventDefault();
        e.returnValue = t.order.unsynced;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    if (session.offline) {
      setCatalog(displayCatalog(getLocalCatalog()));
      return;
    }
    if (!session.token) return;
    fetchMenuCatalog(session)
      .then(items => {
        if (items.length) {
          setCatalog(items);
        }
        setCatalogNotice(
          session.plan === 'FREE'
            ? t.order.catalogDrive
            : t.order.catalogServer,
        );
      })
      .catch(error => setCatalogNotice(
        error instanceof Error ? error.message : t.order.catalogFailed,
      ));
  }, [session]);

  useEffect(() => {
    if (!showMyOrders) return;
    if (session.offline) {
      setMyOrders(listLocalOrders().filter((o: any) => o.operatorName === activeOperator));
      return;
    }
    const refresh = () => fetchActiveOrders(session.token || '').then((orders: any[]) => {
      setMyOrders(orders.filter(o => o.server === activeOperator));
    }).catch(() => null);
    refresh();
    // Picks up settles, voids and transfers made at the cashier while the list is open.
    const interval = setInterval(refresh, 10000);
    return () => clearInterval(interval);
  }, [showMyOrders, activeOperator, session]);

  const handleTableOrderConfirm = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const payload = buildOrderPayload(cart, { table: selectedTable });
      let confirmation = format(t.order.orderConfirmed, { table: selectedTable });
      if (!session.offline) {
        // A table with an open order gets this round added to it; if the list cannot load, a new order is sent (or queued).
        const open = (await fetchActiveOrders(session.token || '').catch(() => [])).find((order: any) => order.table === selectedTable);
        if (open) {
          await addToOpenOrder(open, payload, session.token || '');
          confirmation = format(t.order.addedToOpen, { table: selectedTable });
        } else {
          try { await submitOrderToCloud(payload, session.token || ''); } catch (e: any) { if (e.message.includes('fetch') || e.message.includes('Network')) enqueueOfflineOperation({ kind: 'create_order', payload, created_at: new Date().toISOString() }); else throw e; }
        }
      } else {
        if (!getLocalShift()) throw new Error(t.order.startShiftOrders);
        // ponytail: No CRDT conflict resolution. Last write wins. Waitstaff can talk to each other to resolve table conflicts.
        recordLocalOrder(payload, false);
      }
      setSubmitting(false);
      setCart([]); // Clear cart upon successful table send
      notify(confirmation, 'success');
      onLock();
    } catch (error) {
      setSubmitting(false);
      notify(error instanceof Error ? error.message : t.order.orderFailed, 'error');
    }
  };

  // Split sales are recorded by the server; errors reach the split dialog, which stays open to retry.
  const handleSplitSettle = async (parts: PaymentPart[]) => {
    // A Point terminal on this register charges each card part first; giving up part way leaves charges to refund.
    // Charges from a different cart cannot pay this one; they need a refund.
    const earlier = splitCharges.sale === sale ? splitCharges.charges : [];
    if (splitCharges.sale !== sale && splitCharges.charges.length) notify(format(t.terminal.charged, { amounts: splitCharges.charges.map(charge => money(charge.amount)).join(', ') }), 'error');
    const paid = await payCardParts({ token: session.offline ? undefined : session.token, payments: parts, approved: earlier });
    setSplitCharges({ sale, charges: paid.charges });
    const charged = format(t.terminal.charged, { amounts: paid.charges.map(charge => money(charge.amount)).join(', ') });
    if (!paid.payments) {
      if (paid.charges.length) notify(charged, 'error');
      return;
    }
    const payments = paid.payments;
    const payload = buildOrderPayload(cart, { table: selectedTable, payments });
    let settled: ReceiptOrder = { id: payload.id, items: payload.items, total: cartTotal, tax, tip: payments.reduce((sum, part) => sum + (part.tip || 0), 0), payments, settled_at: new Date().toISOString() };
    try { settled = (await settleExpressOrder(payload, session.token || ''))?.order || settled; } catch (e: any) {
      if (e.message.includes('fetch') || e.message.includes('Network')) enqueueOfflineOperation({ kind: 'settle_order', payload, created_at: new Date().toISOString() });
      // The cards are already paid on the terminal; the dialog shows this so they are refunded, not lost.
      else throw paid.charges.length ? new Error(`${e.message} ${charged}`) : e;
    }
    // A charge from an earlier try that no part matched any more (the split changed) is paid but in no sale.
    const leftover = paid.charges.filter(charge => !payments.some(part => part.terminal_charge_id === charge.id));
    if (leftover.length) notify(format(t.terminal.charged, { amounts: leftover.map(charge => money(charge.amount)).join(', ') }), 'error');
    setSplitCharges({ sale: '', charges: [] });
    setSplitting(false);
    setShowExpressPayModal(false);
    setCashTendered(null);
    setReceipt(settled);
    setCart([]);
    setTip('');
  };

  const handleRapidExpressSettle = async (paymentMethod: 'CASH' | 'CARD') => {
    setSubmitting(true);
    let terminalChargeId: string | undefined;
    try {
      if (paymentMethod === 'CARD' && !session.offline && usesTerminal(session.token) && approvedCharge?.amount === due && approvedCharge.sale === sale) {
        terminalChargeId = approvedCharge.id;
      } else if (paymentMethod === 'CARD' && !session.offline && usesTerminal(session.token)) {
        // The cart or total changed since an earlier approved charge, so that one cannot be reused and needs a refund.
        if (approvedCharge) notify(format(t.terminal.charged, { amounts: money(approvedCharge.amount) }), 'error');
        // A Point terminal on this register takes the card; the sale is recorded only once it is approved.
        const card = await payByCard({ token: session.token, amount: due });
        if (!card.ok) {
          setSubmitting(false);
          return;
        }
        terminalChargeId = card.terminalChargeId;
        if (terminalChargeId) setApprovedCharge({ id: terminalChargeId, amount: due, sale });
      } else if (paymentMethod === 'CARD') {
        const provider = localStorage.getItem('terminal_provider');
        if (provider === 'MERCADOPAGO') {
          window.location.href = `intent://pay?amount=${due}#Intent;scheme=mercadopago;package=com.mercadopago.wallet;end;`;
        } else if (provider === 'CLIP') {
          window.location.href = `clip://pay?amount=${due}&reference=MerchantGo`;
        }
        
        // ponytail: The Human Webhook pattern. Instead of building complex infrastructure, we pause execution
        // and force the cashier to visually verify the terminal screen after they return from the intent.
        if (provider && provider !== 'NONE') {
          const approved = await ask(t.order.terminalConfirm);
          if (!approved) {
            setSubmitting(false);
            return;
          }
        }
      }

      const payload = buildOrderPayload(cart, { paymentMethod, table: selectedTable, ...(tipAmount ? { tip: tipAmount } : {}), ...(terminalChargeId ? { terminalChargeId } : {}) });
      // Queued or offline sales show the register's own total; the server prices queued ones on sync.
      let settled: ReceiptOrder = { id: payload.id, items: payload.items, total: cartTotal, tax, tip: tipAmount, payment_method: paymentMethod, settled_at: new Date().toISOString() };
      if (!session.offline) {
        try { settled = (await settleExpressOrder(payload, session.token || ''))?.order || settled; } catch (e: any) { if (e.message.includes('fetch') || e.message.includes('Network')) enqueueOfflineOperation({ kind: 'settle_order', payload, created_at: new Date().toISOString() }); else throw e; }
      } else {
        if (!getLocalShift()) throw new Error(t.order.startShiftSettle);
        settled = { ...settled, id: recordLocalOrder(payload, true).id };
      }
      setSubmitting(false);
      setShowExpressPayModal(false);
      setCashTendered(null);
      setReceipt(settled);
      setCart([]);
      setTip('');
      setApprovedCharge(null);
    } catch (error) {
      setSubmitting(false);
      const reason = error instanceof Error ? error.message : t.order.settleFailed;
      // The customer has paid; say so, or the cashier charges again or lets them leave with an unrecorded sale.
      notify(terminalChargeId ? `${reason} ${format(t.terminal.charged, { amounts: money(due) })}` : reason, 'error');
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-dark)' }}>
      <header style={{ borderBottom: '1px solid var(--border-glass)', padding: '14px 28px', backgroundColor: 'var(--nav-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {/* A solo counter sells express only; tables appear for businesses with staff. */}
          {!isSoloModeInit && (
          <div style={{ display: 'flex', background: 'var(--glass-overlay)', padding: '4px', borderRadius: 0, border: '1px solid var(--border-glass)' }}>
            <button
              onClick={() => { setMode('EXPRESS'); setSelectedTable(expressTables[0]); }}
              style={{ padding: '8px 14px', borderRadius: 0, border: 'none', background: mode === 'EXPRESS' ? 'var(--accent-success)' : 'transparent', color: mode === 'EXPRESS' ? 'var(--on-success)' : 'var(--text-main)', fontWeight: 900, fontSize: '0.85rem', cursor: 'pointer', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s' }}
            >
              <Zap size={15} /> {t.order.expressMode}
            </button>
            <button
              onClick={() => { setMode('TABLE'); setSelectedTable(diningTables[0]); }}
              disabled={!diningTables.length}
              title={diningTables.length ? undefined : t.order.tablesNotSet}
              style={{ opacity: diningTables.length ? 1 : 0.5, padding: '8px 14px', borderRadius: 0, border: 'none', background: mode === 'TABLE' ? 'var(--action)' : 'transparent', color: mode === 'TABLE' ? 'var(--on-action)' : 'var(--text-muted)', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s' }}
            >
              {t.order.tableMode}
            </button>
          </div>
          )}
          {!isSoloModeInit && !diningTables.length && <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t.order.tablesNotSet}</span>}

        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button onClick={() => setShowMyOrders(true)} className="btn-secondary" style={{ padding: '10px 14px', background: 'var(--glass-overlay)', color: 'var(--text-main)', border: '1px solid var(--border-glass)' }}>
            {t.order.myTables}
          </button>
          {isAdmin && (
            <>
              <button onClick={() => setShowMenuRegistration(true)} className="btn-secondary" style={{ padding: '10px 14px', borderColor: 'var(--accent-success)', color: 'var(--accent-success)' }}>
                {t.order.menuButton}
              </button>
              <button onClick={() => setShowAdminSettings(true)} className="btn-secondary" style={{ padding: '10px 14px' }}>
                {t.order.settings}
              </button>
            </>
          )}
          {/* Each location has its own menu, so a cart from the old one would not price. */}
          <BranchSwitcher session={session} onChange={() => { localStorage.removeItem(cartKey); onBranchChange?.(); }} />
          <ShiftControl
            offline={session.offline}
            onLock={onLock}
            onShiftChange={shift => setActiveOperator(shift?.staffName || session.name)}
          />
          <select 
            value={selectedTable}
            onChange={(e) => setSelectedTable(e.target.value)}
            aria-label={t.order.table}
            style={{ background: 'var(--border-glass)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', padding: '10px 18px', borderRadius: 0, fontSize: '1.02rem', fontWeight: 700, fontFamily: 'var(--font-mono)', outline: 'none' }}
          >
            {mode === 'EXPRESS'
              ? expressTables.map(table => <option key={table}>{table}</option>)
              : tableAreas.map(area => {
                const options = tableList.filter(table => table.area === area).map(table => <option key={table.name} value={table.name}>{table.name}</option>);
                return area ? <optgroup key={area} label={area}>{options}</optgroup> : options;
              })}
          </select>

          {['CASHIER', 'MANAGER', 'ADMIN', 'OWNER'].includes(session.role?.toUpperCase()) && (
            <select
              defaultValue={document.documentElement.dataset.theme || 'light-default'}
              onChange={(e) => document.documentElement.setAttribute('data-theme', e.target.value)}
              style={{ background: 'var(--border-glass)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', padding: '10px 14px', borderRadius: 0, fontSize: '0.9rem', outline: 'none' }}
              title={t.order.theme}
              aria-label={t.order.theme}
            >
              <option value="dark-default">{t.order.themeDark}</option>
              <option value="light-default">{t.order.themeLight}</option>
              <option value="dark-ocean">{t.order.themeOcean}</option>
              <option value="light-warm">{t.order.themeWarm}</option>
            </select>
          )}
          <button onClick={onLock} className="btn-secondary" style={{ padding: '10px 18px', background: 'rgba(var(--accent-error-rgb, 255, 77, 77), 0.08)', borderColor: 'rgba(var(--accent-error-rgb, 255, 77, 77), 0.4)', color: 'var(--accent-error)', fontWeight: 800 }}>
            <Lock size={16} /> {mode === 'EXPRESS' ? t.order.lockRegister : t.order.lockStation}
          </button>
        </div>
      </header>
      {catalogNotice && (
        <div style={{ padding: '8px 28px', background: 'rgba(0,255,102,0.1)', color: 'var(--accent-success)', fontSize: '0.8rem' }}>
          {catalogNotice}
        </div>
      )}

      {/* Below 600 px the cart stacks under the menu (see .order-layout in index.css). */}
      <main className="order-layout" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <h1 className="sr-only">{t.order.screenTitle}</h1>
        <div className="order-menu" style={{ flex: 1, padding: '32px', overflowY: 'auto', borderRight: '1px solid var(--border-glass)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginBottom: '28px' }}>
            <div style={{ flex: '1 1 220px', position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={20} color="var(--text-muted)" style={{ position: 'absolute', left: '16px' }} />
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.order.search}
                aria-label={t.order.search}
                style={{ width: '100%', padding: '16px 16px 16px 48px', background: 'var(--glass-overlay)', border: '1px solid var(--border-glass)', borderRadius: 0, color: 'var(--text-main)', fontSize: '1.05rem', outline: 'none' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', maxWidth: '100%' }}>
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    padding: '0 18px',
                    borderRadius: 0,
                    border: 'none',
                    backgroundColor: selectedCategory === cat ? 'var(--accent-success)' : 'var(--glass-overlay)',
                    color: selectedCategory === cat ? 'var(--on-success)' : 'var(--text-main)',
                    fontWeight: 800,
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.2s'
                  }}
                >
                  {cat === 'All' ? t.order.all : cat}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '22px' }}>
            {catalog.length === 0 && (
              <div className="glass-tablet" style={{ gridColumn: '1 / -1', padding: '36px', textAlign: 'center', border: '1px dashed var(--accent-success)' }}>
                <span aria-hidden="true" style={{ fontSize: '2.5rem' }}>1️⃣</span>
                <h2 style={{ margin: '10px 0' }}>{t.order.firstItemTitle}</h2>
                <p style={{ color: 'var(--text-muted)', marginBottom: '18px' }}>
                  {t.order.firstItemBody}
                </p>
                {isAdmin && session.offline && (
                  <button onClick={() => setShowMenuRegistration(true)} className="btn-staff" style={{ padding: '12px 20px' }}>
                    {t.order.openMenuReg}
                  </button>
                )}
              </div>
            )}
            {filteredCatalog.map(it => (
              <button type="button" key={it.id} onClick={() => setActiveItemForMod(it)} className="glass-tablet" style={{ textAlign: 'left', color: 'inherit', font: 'inherit', padding: '24px', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '180px', borderTop: '3px solid var(--accent-success)' }}>
                <span style={{ display: 'block' }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                    <span aria-hidden="true" style={{ fontSize: '2.6rem' }}>{it.image}</span>
                  </span>
                  <span style={{ display: 'block', fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>{it.name}</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{it.cat}</span>
                </span>

                <span style={{ marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-success)', fontFamily: 'var(--font-mono)' }}>{money(it.price)}</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-main)', backgroundColor: 'var(--border-glass)', padding: '6px 12px', borderRadius: 0, fontWeight: 700 }}>
                    {t.order.addCustom}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="order-cart" style={{ width: '420px', backgroundColor: 'var(--nav-bg)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderLeft: '1px solid var(--border-glass)' }}>
          <div style={{ padding: '24px', borderBottom: '1px solid var(--border-glass)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 800 }}>
                {mode === 'EXPRESS' ? t.order.expressTicket : t.order.tableCart}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--accent-success)', fontWeight: 800 }}>
                {format(t.order.operator, { name: activeOperator })}
              </span>
            </div>
            <h2 style={{ fontSize: '1.7rem', color: 'var(--text-main)', marginBottom: '14px' }}>{selectedTable}</h2>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              <span><strong>{format(t.order.itemsTotal, { count: cart.reduce((s, i) => s + i.qty, 0) })}</strong></span>
              <span style={{ color: 'var(--accent-success)', fontWeight: 700 }}>● {mode === 'EXPRESS' ? t.order.readySettle : t.order.readySend}</span>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {cart.map((item, idx) => (
              <div key={idx} style={{ padding: '16px', backgroundColor: 'var(--glass-overlay)', border: '1px solid var(--glass-overlay-hover)', borderRadius: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <button type="button" onClick={() => setEditingCartItemIdx(idx)} aria-label={`${item.customName}: ${t.order.editNote}`} style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-main)', cursor: 'pointer', textDecoration: 'underline' }} title={t.order.editNote}>{item.customName}</button>
                  <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '1.15rem', color: 'var(--accent-success)' }}>{money((item.price * item.qty))}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{format(t.order.each, { price: money(item.price) })}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-input)', padding: '4px 8px', borderRadius: 0, border: '1px solid var(--border-glass)' }}>
                    <button type="button" aria-label={format(t.order.removeOne, { item: item.customName })} onClick={() => adjustQty(idx, -1)} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', minWidth: '44px', minHeight: '44px', display: 'grid', placeItems: 'center' }}>
                      <Minus size={16} />
                    </button>
                    <span style={{ fontWeight: 800, fontSize: '1rem', minWidth: '20px', textAlign: 'center' }}>{item.qty}</span>
                    <button type="button" aria-label={format(t.order.addOne, { item: item.customName })} onClick={() => adjustQty(idx, 1)} style={{ background: 'transparent', border: 'none', color: 'var(--accent-success)', cursor: 'pointer', minWidth: '44px', minHeight: '44px', display: 'grid', placeItems: 'center' }}>
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {cart.length === 0 && (
              <div style={{ textAlign: 'center', margin: 'auto 0', color: 'var(--text-muted)' }}>
                <Utensils size={40} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
                <p>{t.order.emptyCart}</p>
              </div>
            )}
          </div>

          <div style={{ padding: '28px', backgroundColor: 'var(--bg-dark)', borderTop: '1px solid var(--border-glass)' }}>
            {tax > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: '8px' }}>
                <span>{t.order.tax}</span>
                <span>{money(tax)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '20px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>{t.order.orderSum}</span>
              <span style={{ fontSize: '2.6rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--text-main)' }}>{money(cartTotal)}</span>
            </div>

            {mode === 'EXPRESS' ? (
              <button 
                onClick={() => setShowExpressPayModal(true)} 
                disabled={cart.length === 0 || submitting} 
                className="btn-staff" 
                style={{ width: '100%', padding: '18px', fontSize: '1.25rem', opacity: cart.length === 0 ? 0.5 : 1 }}
              >
                {format(t.order.rapidPay, { total: money(cartTotal) })}
              </button>
            ) : (
              <button 
                onClick={handleTableOrderConfirm} 
                disabled={cart.length === 0 || submitting} 
                className="btn-staff" 
                style={{ width: '100%', padding: '18px', fontSize: '1.15rem', opacity: cart.length === 0 ? 0.5 : 1 }}
              >
                {submitting ? t.order.sending : t.order.confirmOrder}
              </button>
            )}
          </div>
        </div>
      </main>

      {activeItemForMod && (
        <ModifierModal 
          item={activeItemForMod}
          onClose={() => setActiveItemForMod(null)}
          onConfirm={handleAddItemToCart}
        />
      )}

      {editingCartItemIdx !== null && (
        <ModifierModal 
          item={{
            name: cart[editingCartItemIdx].name || cart[editingCartItemIdx].customName,
            note: cart[editingCartItemIdx].note,
            // Editing a line changes its note only; its add-ons stay as picked.
            chosen: cart[editingCartItemIdx].options,
            price: cart[editingCartItemIdx].price - (cart[editingCartItemIdx].options ?? []).reduce((sum: number, option: { price: number }) => sum + option.price, 0),
          }}
          onClose={() => setEditingCartItemIdx(null)}
          onConfirm={handleUpdateCartItem}
        />
      )}

      {showExpressPayModal && (
        <Dialog onClose={() => setShowExpressPayModal(false)} aria-label={t.order.expressTitle} className="glass-tablet" style={{ width: '100%', maxWidth: '540px', padding: '40px', position: 'relative', border: '2px solid var(--accent-success)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--accent-success)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '8px' }}>
              {t.order.expressTitle}
            </span>
            <h2 style={{ fontSize: '2.4rem', color: 'var(--text-main)', marginBottom: '6px' }}>{format(t.order.totalDue, { total: money(due) })}</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '28px' }}>
              {t.order.expressBody}
            </p>

            {!session.offline && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '20px', textAlign: 'left' }}>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'center', flex: 1, color: 'var(--text-main)' }}>{t.order.tip}
                  <input type="number" inputMode="decimal" min="0" step="any" value={tip} onChange={e => setTip(e.target.value)} style={{ flex: 1, minWidth: 0, minHeight: '48px', padding: '10px', borderRadius: 0, border: '1px solid var(--border-glass)', background: 'var(--bg-input)', color: 'var(--text-main)' }} />
                </label>
                {[10, 15, 20].map(percent => (
                  <button key={percent} type="button" onClick={() => setTip((Math.round(cartTotal * percent) / 100).toFixed(2))} className="btn-secondary" style={{ minHeight: '48px', padding: '10px 12px' }}>{percent}%</button>
                ))}
              </div>
            )}

            <div style={{ background: 'var(--glass-overlay)', padding: '20px', borderRadius: 0, marginBottom: '24px', border: '1px solid var(--glass-overlay-hover)', textAlign: 'left' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '14px' }}>{t.order.cashCalc}</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '16px' }}>
                  {Array.from(new Set([
                    due,
                    Math.ceil(due),
                    Math.ceil(due / 5) * 5,
                    Math.ceil(due / 10) * 10,
                    Math.ceil(due / 20) * 20,
                    50,
                    100
                  ])).filter(x => x >= due).slice(0, 3).map((amt) => (
                    <button 
                      key={amt}
                      onClick={() => setCashTendered(amt)}
                      style={{ padding: '14px', borderRadius: 0, background: cashTendered === amt ? 'var(--accent-success)' : 'var(--border-glass)', border: '1px solid var(--border-glass)', color: cashTendered === amt ? 'var(--on-success)' : 'var(--text-main)', fontWeight: 800, fontSize: '1.3rem', fontFamily: 'var(--font-mono)', cursor: 'pointer', transition: '0.15s' }}
                    >
                      {money(amt)}
                    </button>
                  ))}
                </div>
              
              {cashTendered !== null && (
                <div style={{ padding: '12px', background: 'rgba(0, 255, 102, 0.1)', borderRadius: 0, border: '1px solid rgba(0, 255, 102, 0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--accent-success)', fontWeight: 700 }}>{t.order.change}</span>
                  <strong style={{ fontSize: '1.6rem', color: 'var(--accent-success)', fontFamily: 'var(--font-mono)' }}>
                    {money(Math.max(0, cashTendered - due))}
                  </strong>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <button onClick={() => handleRapidExpressSettle('CASH')} disabled={submitting} className="btn-staff" style={{ width: '100%', padding: '16px', fontSize: '1.15rem', background: 'var(--accent-success)', color: 'var(--on-success)' }}>
                {t.order.confirmCash}
              </button>
              
              <button onClick={() => handleRapidExpressSettle('CARD')} disabled={submitting} className="btn-staff" style={{ width: '100%', padding: '16px', fontSize: '1.15rem' }}>
                {localStorage.getItem('terminal_provider') && localStorage.getItem('terminal_provider') !== 'NONE' 
                  ? format(t.order.sendTerminal, { provider: localStorage.getItem('terminal_provider') || '' }) 
                  : t.order.manualCard}
              </button>
              
              {!session.offline && (
                <button onClick={() => setSplitting(true)} disabled={submitting} className="btn-secondary" style={{ width: '100%', padding: '14px', fontSize: '1rem' }}>
                  {t.split.action}
                </button>
              )}

              {(!localStorage.getItem('terminal_provider') || localStorage.getItem('terminal_provider') === 'NONE') && isAdmin && (
                <button type="button" onClick={() => setShowAdminSettings(true)} style={{ background: 'none', border: 'none', padding: '8px 0', minHeight: '44px', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.85rem', textDecoration: 'underline' }}>
                  {t.order.connectTerminal}
                </button>
              )}

              <button onClick={() => setShowExpressPayModal(false)} className="btn-secondary" style={{ width: '100%', padding: '12px', fontSize: '0.95rem', marginTop: '6px' }}>
                {t.order.backToCart}
              </button>
            </div>

        </Dialog>
      )}

      {/* ponytail: Minimal unabstracted inline modal for viewing own orders */}
      {showMyOrders && (
        <Dialog onClose={() => setShowMyOrders(false)} aria-label={t.order.myTablesTitle} className="glass-tablet" style={{ width: '100%', maxWidth: '600px', maxHeight: '80vh', display: 'flex', flexDirection: 'column', border: '1px solid var(--border-glass)' }}>
            <div style={{ padding: '24px', borderBottom: '1px solid var(--border-glass)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ color: 'var(--text-main)' }}>{t.order.myTablesTitle}</h2>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{format(t.order.ordersBy, { name: activeOperator })}</span>
              </div>
              <button onClick={() => setShowMyOrders(false)} className="btn-secondary" style={{ padding: '8px 16px' }}>{t.order.close}</button>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {myOrders.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 0' }}>
                  {t.order.noTables}
                </div>
              ) : myOrders.map(order => (
                <div key={order.id} style={{ background: 'var(--bg-input)', padding: '16px', borderRadius: 0, border: '1px solid var(--border-glass)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <strong style={{ fontSize: '1.2rem', color: 'var(--text-main)' }}>{shownName(order.table, t) || t.order.expressOrder}</strong>
                    <span style={{ color: 'var(--accent-success)', fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{money((order.total || 0))}</span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '12px' }}>
                    {format(t.order.orderStatus, { status: order.status, ticket: order.id.slice(0, 8) })}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                    {(order.items || []).map((item: string, i: number) => (
                      <span key={i}>▪ {item}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
        </Dialog>
      )}

      {showAdminSettings && (
        <AdminSettings
          operator={session}
          onClose={() => setShowAdminSettings(false)}
        />
      )}

      {splitting && <SplitPayment title={selectedTable} total={cartTotal} onPay={handleSplitSettle} onClose={() => setSplitting(false)} />}
      {receipt && <Receipt order={receipt} settings={session.offline ? { business_name: getLocalBusinessName() } : session.settings} onClose={() => setReceipt(null)} />}
      <SetupWizard session={session} onCatalogChange={items => setCatalog(displayCatalog(items))} />

      {showMenuRegistration && (
        <MenuRegistrationModal
          onClose={() => setShowMenuRegistration(false)}
          onCatalogChange={items => setCatalog(displayCatalog(items))}
        />
      )}

    </div>
  );
};

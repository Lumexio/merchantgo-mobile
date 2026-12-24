import { useCallback, useEffect, useState } from 'react';
import { cancelTerminalCharge, createTerminalCharge, getTerminalCharge, listCardTerminals, mercadoPagoStatus, type TerminalCharge } from '../api/cloudClient';
import { format, useI18n } from '../i18n';
import type { Strings } from '../locales/en';
import { money } from '../money';
import { Button, Dialog, ask } from './ui';

/** The Mercado Pago Point terminal this register sends card amounts to; empty means the old flow (app link or by hand). */
export const TERMINAL_KEY = 'merchantgo.terminal';
const POLL_MS = 2000;
const cents = (value: number) => Math.round(value * 100) / 100;

type Result = { ok: boolean; terminalChargeId?: string };
type Job = { token: string; terminalId: string; amount: number; resolve: (result: Result) => void };
let open: ((job: Job) => void) | null = null;

/** Whether this cloud register sends cards to a Point terminal. */
export const usesTerminal = (token?: string) => Boolean(token && localStorage.getItem(TERMINAL_KEY) && open);

/**
 * One card payment on this register's Point terminal: resolves once Mercado Pago approves it, with the charge the
 * settle must carry. Without a terminal, `confirmMessage` (if any) asks the cashier instead.
 */
export async function payByCard({ token, amount, confirmMessage }: { token?: string; amount: number; confirmMessage?: string }): Promise<Result> {
  const terminalId = token ? localStorage.getItem(TERMINAL_KEY) : null;
  if (!token || !terminalId || !open) return { ok: confirmMessage ? await ask(confirmMessage) : true };
  const show = open;
  return new Promise(resolve => show({ token, terminalId, amount: cents(amount), resolve }));
}

export type Charge = { id: string; amount: number };

/**
 * The card parts of a split, charged one after another. Returns the parts carrying their charges, or `payments: null`
 * when the cashier gives up part way. `charges` lists every approved card either way: until a sale records them they
 * need a refund, so the caller passes them back as `approved` on a retry and a part of the same amount reuses one.
 */
export async function payCardParts<P extends { method: 'CASH' | 'CARD'; amount: number; tip?: number }>(
  { token, payments, approved = [] }: { token?: string; payments: P[]; approved?: Charge[] },
): Promise<{ payments: (P & { terminal_charge_id?: string })[] | null; charges: Charge[] }> {
  if (!usesTerminal(token)) return { payments, charges: approved }; // earlier approvals still need a sale or a refund
  const unused = [...approved];
  const charges: Charge[] = [];
  const result: (P & { terminal_charge_id?: string })[] = [];
  for (const part of payments) {
    if (part.method !== 'CARD') { result.push(part); continue; }
    const amount = cents(part.amount + (part.tip || 0));
    const reuse = unused.findIndex(charge => charge.amount === amount);
    const charge = reuse >= 0 ? unused.splice(reuse, 1)[0] : await payByCard({ token, amount }).then(paid => (paid.ok && paid.terminalChargeId ? { id: paid.terminalChargeId, amount } : null));
    if (!charge) return { payments: null, charges: [...charges, ...unused] };
    charges.push(charge);
    result.push({ ...part, terminal_charge_id: charge.id });
  }
  return { payments: result, charges: [...charges, ...unused] };
}

/** Mounted once next to the UI host: shows the terminal while a customer pays. */
export function TerminalPaymentHost() {
  const { t } = useI18n();
  const [job, setJob] = useState<(Job & { key: number }) | null>(null);
  useEffect(() => {
    open = next => setJob({ ...next, key: Date.now() });
    return () => { open = null; };
  }, []);
  if (!job) return null;
  return <TerminalDialog key={job.key} job={job} t={t} onDone={result => { setJob(null); job.resolve(result); }} />;
}

function TerminalDialog({ job, t, onDone }: { job: Job; t: Strings; onDone: (result: Result) => void }) {
  const m = t.terminal;
  const [charge, setCharge] = useState<TerminalCharge | null>(null);
  const [phase, setPhase] = useState<'sending' | 'waiting' | 'cancelling' | 'failed'>('sending');
  const [problem, setProblem] = useState('');

  const start = useCallback(async () => {
    setPhase('sending'); setProblem(''); setCharge(null);
    try {
      const { charge: created } = await createTerminalCharge(job.token, job.terminalId, job.amount);
      setCharge(created);
      setPhase('waiting');
    } catch (error) {
      setPhase('failed'); setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [job]);

  useEffect(() => { start(); }, [start]);

  // Ask the server (which asks Mercado Pago) until the terminal has an answer; a dropped request is retried.
  useEffect(() => {
    if (!charge || charge.status !== 'PENDING') return undefined;
    const timer = setInterval(() => {
      getTerminalCharge(job.token, charge.id).then(({ charge: next }) => setCharge(next)).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [charge, job.token]);

  useEffect(() => {
    if (!charge || charge.status === 'PENDING') return;
    if (charge.status === 'APPROVED') onDone({ ok: true, terminalChargeId: charge.id });
    else if (charge.status === 'CANCELED' && phase === 'cancelling') onDone({ ok: false });
    else {
      setPhase('failed');
      setProblem(charge.status === 'EXPIRED' ? m.expired : charge.status === 'CANCELED' ? m.canceled : m.declined);
    }
  }, [charge]); // eslint-disable-line react-hooks/exhaustive-deps -- reacts to the terminal's answer only

  const cancel = async () => {
    if (!charge || charge.status !== 'PENDING') return onDone({ ok: false });
    setPhase('cancelling');
    try {
      const { charge: next } = await cancelTerminalCharge(job.token, charge.id);
      setCharge(next); // still PENDING while the customer holds the terminal: the next answer closes it
    } catch (error) {
      setPhase('waiting'); setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const status = { sending: m.sending, waiting: m.waiting, cancelling: m.cancelling, failed: problem }[phase];
  return (
    <Dialog onClose={cancel} aria-labelledby="terminal-title" aria-describedby="terminal-status">
      <h2 id="terminal-title" className="ui-dialog-message">{format(m.charging, { amount: money(job.amount) })}</h2>
      <p id="terminal-status" role={phase === 'failed' ? 'alert' : 'status'}>{status}</p>
      {phase !== 'failed' && problem && <p role="alert">{problem}</p>}
      <div className="ui-dialog-actions">
        {phase === 'failed'
          ? (
            <>
              <Button variant="secondary" onClick={() => onDone({ ok: false })}>{m.cancel}</Button>
              <Button onClick={start} data-autofocus="">{m.retry}</Button>
            </>
          )
          : <Button variant="secondary" onClick={cancel} disabled={phase === 'cancelling'} data-autofocus="">{m.cancel}</Button>}
      </div>
    </Dialog>
  );
}

/** Which Point terminal this register uses; shown when the restaurant connected Mercado Pago and has a terminal ready. */
export function TerminalPicker({ token }: { token: string }) {
  const { t } = useI18n();
  const [terminals, setTerminals] = useState<string[]>([]);
  const [value, setValue] = useState(() => localStorage.getItem(TERMINAL_KEY) || '');

  useEffect(() => {
    let live = true;
    mercadoPagoStatus(token)
      .then(status => (status.connected ? listCardTerminals(token) : { terminals: [] }))
      .then(result => { if (live) setTerminals(result.terminals.filter(terminal => terminal.operating_mode === 'PDV').map(terminal => terminal.id)); })
      .catch(() => {});
    return () => { live = false; };
  }, [token]);

  if (!terminals.length && !value) return null;
  const choose = (id: string) => {
    if (id) localStorage.setItem(TERMINAL_KEY, id); else localStorage.removeItem(TERMINAL_KEY);
    setValue(id);
  };
  return (
    <label style={{ display: 'grid', gap: 'var(--space-2)' }}>
      {t.terminal.picker}
      {/* ds-allow-native-select: same native select as the terminal app picker above it */}
      <select value={value} onChange={event => choose(event.target.value)} className="ui-input">
        <option value="">{t.terminal.byHand}</option>
        {[...new Set([...terminals, ...(value ? [value] : [])])].map(id => <option key={id} value={id}>{id}</option>)}
      </select>
    </label>
  );
}

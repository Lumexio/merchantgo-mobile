import { useI18n } from '../i18n';
import { useState } from 'react';
import {
  connectGoogleDrive,
  googleDriveStatus,
  loginMerchantGoAccount,
  previewSnapshot,
  pullSnapshot,
  pushSnapshot,
  registerMerchantGoAccount,
} from '../api/cloudClient';
import type { MerchantSession } from '../api/cloudClient';
import {
  commitLocalMerge,
  createLocalSnapshot,
  previewLocalMerge,
} from '../localPos';
import type { LocalSnapshot } from '../localPos';
import { Button, Dialog, Field } from './ui';
import { TerminalPicker } from './TerminalPayment';

interface Props {
  operator: MerchantSession;
  onClose: () => void;
}

export function AdminSettings({ operator, onClose }: Props) {
  const { t } = useI18n();
  const [account, setAccount] = useState<MerchantSession | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [incoming, setIncoming] = useState<LocalSnapshot | null>(null);

  const [terminalProvider, setTerminalProvider] = useState(localStorage.getItem('terminal_provider') || 'NONE');

  const authenticate = async (register: boolean) => {
    try {
      setStatus('');
      const next = register
        ? await registerMerchantGoAccount(email, password, operator.name, operator.mode)
        : await loginMerchantGoAccount(email, password);
      setAccount(next);
      setStatus(`Connected as ${next.name} on the ${next.plan} plan.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t.admin.connectFailed);
    }
  };

  const download = () => {
    const blob = new Blob([JSON.stringify(createLocalSnapshot(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `merchantgo-local-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const stage = (snapshot: LocalSnapshot) => {
    const preview = previewLocalMerge(snapshot);
    setIncoming(snapshot);
    setStatus(
      `Merge preview: ${Object.values(preview.additions).reduce((sum, count) => sum + count, 0)} additions, ` +
      `${preview.conflicts.length} conflicts.`,
    );
  };

  return (
    <Dialog onClose={onClose} aria-label={t.admin.title} className="glass-tablet" style={{ maxWidth: '620px', margin: '20px auto', padding: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', marginBottom: '24px' }}>
          <div>
            <h2>{t.admin.title}</h2>
            <p style={{ color: 'var(--text-muted)' }}>{t.admin.body}</p>
          </div>
          <Button variant="secondary" onClick={onClose}>{t.admin.close}</Button>
        </div>

        {/* Menu items section extracted to MenuRegistrationModal per ponytail simplifications */}

        {!account ? (
          <section style={{ display: 'grid', gap: '12px', marginBottom: '24px' }}>
            <h3>{t.admin.connectAccount}</h3>
            <Field label={t.admin.email} type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} />
            <Field label={t.admin.password} type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
            <div style={{ display: 'flex', gap: '10px' }}>
              <Button onClick={() => authenticate(false)} style={{ flex: 1 }}>{t.admin.logIn}</Button>
              <Button variant="secondary" onClick={() => authenticate(true)} style={{ flex: 1 }}>{t.admin.register}</Button>
            </div>
          </section>
        ) : (
          <section style={{ display: 'grid', gap: '10px', marginBottom: '24px' }}>
            <strong>{account.name} · {account.plan}</strong>
            {account.plan === 'FREE' && (
              <div style={{ display: 'flex', gap: '10px' }}>
                <Button variant="secondary" onClick={() => connectGoogleDrive(account.token || '')}>{t.admin.connectDrive}</Button>
                <Button variant="secondary" onClick={async () => {
                  const result = await googleDriveStatus(account.token || '');
                  setStatus(result.connected ? t.admin.driveConnected : t.admin.driveNotConnected);
                }}>{t.admin.checkDrive}</Button>
              </div>
            )}
            <Button onClick={async () => {
              await previewSnapshot(createLocalSnapshot(), account);
              await pushSnapshot(createLocalSnapshot(), account);
              setStatus(t.admin.uploaded);
            }}>{t.admin.upload}</Button>
            <Button variant="secondary" onClick={async () => stage(await pullSnapshot(account))}>{t.admin.previewRemote}</Button>
            <Button variant="secondary" onClick={() => { setAccount(null); setPassword(''); setStatus(t.admin.disconnected); }}>{t.admin.disconnect}</Button>
          </section>
        )}

        <section style={{ display: 'grid', gap: '10px' }}>
          <h3>{t.admin.backup}</h3>
          <Button variant="secondary" onClick={download}>{t.admin.export}</Button>
          <label className="btn-secondary">
            {t.admin.previewFile}
            <input type="file" accept="application/json" hidden onChange={async event => {
              const file = event.target.files?.[0];
              if (file) stage(JSON.parse(await file.text()) as LocalSnapshot);
            }} />
          </label>
          {incoming && (
            <div style={{ display: 'flex', gap: '10px' }}>
              <Button variant="secondary" onClick={() => { commitLocalMerge(incoming, 'local'); setIncoming(null); setStatus(t.admin.mergedLocal); }} style={{ flex: 1 }}>{t.admin.mergeLocal}</Button>
              <Button variant="secondary" onClick={() => { commitLocalMerge(incoming, 'remote'); setIncoming(null); setStatus(t.admin.mergedRemote); }} style={{ flex: 1 }}>{t.admin.mergeRemote}</Button>
            </div>
          )}
        </section>
        
        <section style={{ display: 'grid', gap: '10px', marginTop: '24px' }}>
          <h3>{t.admin.terminal}</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t.admin.terminalHint}</p>
          <select value={terminalProvider} onChange={e => { setTerminalProvider(e.target.value); localStorage.setItem('terminal_provider', e.target.value) }} aria-label={t.admin.terminal} className="ui-input">
            <option value="NONE">{t.admin.manualEntry}</option>
            <option value="CLIP">Clip Terminal</option>
            <option value="MERCADOPAGO">MercadoPago Point</option>
          </select>
          {operator.token && <TerminalPicker token={operator.token} />}
        </section>
        {status && <p style={{ marginTop: '18px', color: 'var(--accent-success)' }}>{status}</p>}
    </Dialog>
  );
}

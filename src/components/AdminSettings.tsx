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
  const [terminalId, setTerminalId] = useState(localStorage.getItem('terminal_id') || '');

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
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.9)', overflowY: 'auto', padding: '24px' }}>
      <div className="glass-tablet" style={{ maxWidth: '620px', margin: '20px auto', padding: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', marginBottom: '24px' }}>
          <div>
            <h2>{t.admin.title}</h2>
            <p style={{ color: 'var(--text-muted)' }}>{t.admin.body}</p>
          </div>
          <button onClick={onClose} className="btn-secondary">{t.admin.close}</button>
        </div>

        {/* Menu items section extracted to MenuRegistrationModal per ponytail simplifications */}

        {!account ? (
          <section style={{ display: 'grid', gap: '12px', marginBottom: '24px' }}>
            <h3>{t.admin.connectAccount}</h3>
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder={t.admin.email} aria-label={t.admin.email} style={inputStyle} />
            <input type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder={t.admin.password} aria-label={t.admin.password} style={inputStyle} />
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => authenticate(false)} className="btn-staff" style={{ flex: 1, padding: '12px' }}>{t.admin.logIn}</button>
              <button onClick={() => authenticate(true)} className="btn-secondary" style={{ flex: 1, padding: '12px' }}>{t.admin.register}</button>
            </div>
          </section>
        ) : (
          <section style={{ display: 'grid', gap: '10px', marginBottom: '24px' }}>
            <strong>{account.name} · {account.plan}</strong>
            {account.plan === 'FREE' && (
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={() => connectGoogleDrive(account.token || '')} className="btn-secondary">{t.admin.connectDrive}</button>
                <button onClick={async () => {
                  const result = await googleDriveStatus(account.token || '');
                  setStatus(result.connected ? t.admin.driveConnected : t.admin.driveNotConnected);
                }} className="btn-secondary">{t.admin.checkDrive}</button>
              </div>
            )}
            <button onClick={async () => {
              await previewSnapshot(createLocalSnapshot(), account);
              await pushSnapshot(createLocalSnapshot(), account);
              setStatus(t.admin.uploaded);
            }} className="btn-staff" style={{ padding: '12px' }}>{t.admin.upload}</button>
            <button onClick={async () => stage(await pullSnapshot(account))} className="btn-secondary" style={{ padding: '12px' }}>{t.admin.previewRemote}</button>
            <button onClick={() => { setAccount(null); setPassword(''); setStatus(t.admin.disconnected); }} className="btn-secondary">{t.admin.disconnect}</button>
          </section>
        )}

        <section style={{ display: 'grid', gap: '10px' }}>
          <h3>{t.admin.backup}</h3>
          <button onClick={download} className="btn-secondary">{t.admin.export}</button>
          <label className="btn-secondary" style={{ textAlign: 'center', cursor: 'pointer' }}>
            {t.admin.previewFile}
            <input type="file" accept="application/json" hidden onChange={async event => {
              const file = event.target.files?.[0];
              if (file) stage(JSON.parse(await file.text()) as LocalSnapshot);
            }} />
          </label>
          {incoming && (
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => { commitLocalMerge(incoming, 'local'); setIncoming(null); setStatus(t.admin.mergedLocal); }} className="btn-secondary" style={{ flex: 1 }}>{t.admin.mergeLocal}</button>
              <button onClick={() => { commitLocalMerge(incoming, 'remote'); setIncoming(null); setStatus(t.admin.mergedRemote); }} className="btn-secondary" style={{ flex: 1 }}>{t.admin.mergeRemote}</button>
            </div>
          )}
        </section>
        
        <section style={{ display: 'grid', gap: '10px', marginTop: '24px' }}>
          <h3>{t.admin.terminal}</h3>
          <select value={terminalProvider} onChange={e => { setTerminalProvider(e.target.value); localStorage.setItem('terminal_provider', e.target.value) }} style={inputStyle}>
            <option value="NONE">{t.admin.manualEntry}</option>
            <option value="CLIP">Clip Terminal</option>
            <option value="MERCADOPAGO">MercadoPago Point</option>
          </select>
          {terminalProvider !== 'NONE' && (
            <input placeholder={t.admin.terminalId} aria-label={t.admin.terminalId} value={terminalId} onChange={e => { setTerminalId(e.target.value); localStorage.setItem('terminal_id', e.target.value) }} style={inputStyle} />
          )}
        </section>
        {status && <p style={{ marginTop: '18px', color: 'var(--accent-success)' }}>{status}</p>}
      </div>
    </div>
  );
}

const inputStyle = {
  padding: '12px',
  borderRadius: '8px',
  border: '1px solid rgba(255,255,255,.1)',
  background: 'rgba(0,0,0,.35)',
  color: 'var(--text-main)',
};

import { LanguageSelect, format, useI18n } from './i18n';
import { setCurrency } from './money';
import { useEffect, useState } from 'react';
import { PinKeypad } from './components/PinKeypad';
import { OrderBuilderScreen } from './screens/OrderBuilderScreen';
import './index.css';
import type { MerchantSession } from './api/cloudClient';
import { loginMerchantGoAccount } from './api/cloudClient';
import { createLocalAdmin, hasLocalRegister } from './localPos';
import type { LocalMode } from './localPos';
import packageJson from '../package.json';
import { ask } from './components/ui';

export default function App() {
  const { t } = useI18n();
  const [isFirstLaunch, setIsFirstLaunch] = useState(() => !hasLocalRegister());
  const [isSettingUpOffline, setIsSettingUpOffline] = useState(false);
  const [localAdminName, setLocalAdminName] = useState('');
  const [localAdminPin, setLocalAdminPin] = useState('');
  const [localMode, setLocalMode] = useState<LocalMode>('SOLO_FOOD_TRUCK');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [session, setSession] = useState<MerchantSession | null>(null);
  // Bumped when an owner or admin picks another location, so the order screen loads that location's menu.
  const [branchVersion, setBranchVersion] = useState(0);
  // Every money() call below uses the signed-in restaurant's currency (or the offline register's).
  setCurrency(session?.settings?.currency);

  const handleLockStation = () => {
    setSession(null);
  };

  useEffect(() => {
    // ponytail: Zero-boilerplate GitHub Releases OTA Updater
    // Hits public GitHub API to check if a newer release tag exists than package version.
    // If yes, delegates the APK download and install intent directly to the Android browser.
    fetch('https://api.github.com/repos/Lumexio/merchantgo-mobile/releases/latest')
      .then(res => res.json())
      .then(release => {
        const latestVersion = release.tag_name?.replace('v', '');
        const currentVersion = packageJson.version;
        if (latestVersion && latestVersion !== currentVersion && currentVersion !== '0.0.0') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const apkAsset = release.assets?.find((a: any) => a.name.endsWith('.apk'));
          if (apkAsset) {
            ask(format(t.start.updatePrompt, { version: latestVersion })).then(yes => { if (yes) window.open(apkAsset.browser_download_url, '_system'); });
          }
        }
      })
      .catch(() => { /* silent fail on network error */ });
  }, []);

  useEffect(() => {
    if (!session) return;
    let timer = window.setTimeout(handleLockStation, 5 * 60 * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(handleLockStation, 5 * 60 * 1000);
    };
    const events = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach(event => window.addEventListener(event, reset));
    return () => {
      window.clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, reset));
    };
  }, [session]);

  if (isFirstLaunch) {
    return (
      <main style={{ minHeight: '100vh', backgroundColor: '#0a0c10', color: 'var(--text-main)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: 'rgba(24, 25, 33, 0.75)', padding: '40px', borderRadius: '16px', border: '1px solid var(--border-glass)', width: '100%', maxWidth: '400px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '2rem', marginBottom: '8px', color: 'var(--primary-pos, var(--primary))' }}>MerchantGo</h1>
          <p style={{ color: '#9496a3', marginBottom: '32px' }}>{t.start.tagline}</p>
          <LanguageSelect style={{ marginBottom: '20px', minHeight: '48px', padding: '10px 12px', borderRadius: '10px', background: 'var(--glass-overlay)', color: 'var(--text-main)', border: '1px solid var(--border-glass)' }} />
          
          {!isSettingUpOffline ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {authError && <p style={{ color: 'var(--accent-error)' }}>{authError}</p>}
              <input type="email" autoComplete="email" placeholder={t.start.ownerEmail} aria-label={t.start.ownerEmail} value={email} onChange={event => setEmail(event.target.value)} style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--bg-input)', color: 'var(--text-main)' }} />
              <input type="password" autoComplete="current-password" placeholder={t.start.password} aria-label={t.start.password} value={password} onChange={event => setPassword(event.target.value)} style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--bg-input)', color: 'var(--text-main)' }} />
              <button style={{ padding: '14px', borderRadius: '8px', border: 'none', background: 'var(--accent-success)', color: '#000', fontWeight: 600 }} onClick={async () => {
                try {
                  setAuthError('');
                  setSession(await loginMerchantGoAccount(email, password));
                  setIsFirstLaunch(false);
                } catch (error) {
                  setAuthError(error instanceof Error ? error.message : t.start.signInFailed);
                }
              }}>
                {t.start.signIn}
              </button>
              <button style={{ padding: '14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--bg-input)', color: 'var(--text-main)' }} onClick={() => setIsFirstLaunch(false)}>
                {t.start.sharedPin}
              </button>
              <div style={{ height: '1px', background: 'rgba(255,255,255,0.1)', margin: '8px 0' }} />
              <button style={{ padding: '14px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'transparent', color: 'var(--text-main)', fontWeight: 600, cursor: 'pointer' }} onClick={() => setIsSettingUpOffline(true)}>
                {t.start.continueOffline}
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <h2 style={{ fontSize: '1.2rem', marginBottom: '8px' }}>{t.start.createAdmin}</h2>
              <input type="text" placeholder={t.start.adminName} aria-label={t.start.adminName} value={localAdminName} onChange={e => setLocalAdminName(e.target.value)} style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--bg-input)', color: 'var(--text-main)' }} />
              <select value={localMode} onChange={event => setLocalMode(event.target.value as LocalMode)} style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: '#14171e', color: 'var(--text-main)' }}>
                <option value="SOLO_FOOD_TRUCK">{t.start.soloFoodTruck}</option>
                <option value="MULTI_STATION_BAR">{t.start.multiStation}</option>
              </select>
              <input type="password" inputMode="numeric" placeholder={t.start.adminPin} aria-label={t.start.adminPin} value={localAdminPin} onChange={event => setLocalAdminPin(event.target.value.replace(/\D/g, '').slice(0, 4))} style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--bg-input)', color: 'var(--text-main)' }} />
              <button style={{ padding: '14px', borderRadius: '8px', border: 'none', background: 'var(--accent-success)', color: '#000', fontWeight: 600, marginTop: '8px', cursor: 'pointer' }} onClick={async () => {
                try {
                  setAuthError('');
                  setSession(await createLocalAdmin(localAdminName, localAdminPin, localMode));
                  setIsFirstLaunch(false);
                } catch (error) {
                  setAuthError(error instanceof Error ? error.message : t.start.setupFailed);
                }
              }}>
                {t.start.initRegister}
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#0a0c10', color: 'var(--text-main)' }}>
      {!session ? (
        <PinKeypad onAuthenticate={setSession} />
      ) : (
        <OrderBuilderScreen key={branchVersion} session={session} onLock={handleLockStation} onBranchChange={() => setBranchVersion(version => version + 1)} />
      )}
    </div>
  );
}

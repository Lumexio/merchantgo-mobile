import { LanguageSelect, useI18n } from '../i18n';
import React, { useState } from 'react';
import { Lock, Delete, ShieldCheck } from 'lucide-react';
import { authenticatePin } from '../api/cloudClient';
import type { MerchantSession } from '../api/cloudClient';
import { authenticateLocalPin, hasLocalRegister } from '../localPos';

const STATION_CODE_KEY = 'merchantgo.mobile.stationCode';

interface PinKeypadProps {
  onAuthenticate: (session: MerchantSession) => void;
}

export const PinKeypad: React.FC<PinKeypadProps> = ({ onAuthenticate }) => {
  const { t } = useI18n();
  const [pin, setPin] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  // Offline registers check PINs on the device; cloud sign-in needs the restaurant's station code from the web Staff screen.
  const cloud = !hasLocalRegister();
  const [stationCode, setStationCode] = useState<string>(() => localStorage.getItem(STATION_CODE_KEY) || '');

  const handlePress = (num: string) => {
    if (pin.length < 4) {
      const updated = pin + num;
      setPin(updated);
      setError(null);
      if (updated.length === 4) {
        verifyPin(updated);
      }
    }
  };

  const verifyPin = async (code: string) => {
    try {
      if (!cloud) return onAuthenticate(await authenticateLocalPin(code));
      if (!stationCode.trim()) throw new Error(t.pin.stationFirst);
      const session = await authenticatePin(stationCode, code);
      localStorage.setItem(STATION_CODE_KEY, stationCode);
      onAuthenticate(session);
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : t.pin.invalid);
    } finally {
      setPin('');
    }
  };

  const handleDelete = () => {
    setPin(pin.slice(0, -1));
    setError(null);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', background: 'radial-gradient(circle at center, #151a24 0%, #0a0c10 100%)' }}>
      <div className="glass-tablet" style={{ maxWidth: '460px', width: '100%', padding: '48px 36px', textAlign: 'center', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.7)' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, var(--accent-success), #008033)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: '#000', boxShadow: '0 8px 25px rgba(0, 255, 102, 0.3)' }}>
          <Lock size={32} />
        </div>

        <h1 style={{ fontSize: '2.2rem', marginBottom: '8px', color: 'var(--text-main)' }}>{t.pin.title}</h1>
        <LanguageSelect style={{ marginBottom: '16px', minHeight: '48px', padding: '10px 12px', borderRadius: '10px', background: 'var(--glass-overlay)', color: 'var(--text-main)', border: '1px solid var(--border-glass)' }} />
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '28px' }}>
          {t.pin.body}
        </p>

        {cloud && (
          <input
            type="text"
            autoCapitalize="characters"
            placeholder={t.pin.stationCode}
            aria-label={t.pin.stationCode}
            value={stationCode}
            onChange={(event) => setStationCode(event.target.value.toUpperCase())}
            style={{ width: '100%', minHeight: '48px', marginBottom: '24px', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border-glass)', background: 'var(--glass-overlay)', color: 'var(--text-main)', fontSize: '1.1rem', textAlign: 'center', letterSpacing: '0.15em' }}
          />
        )}

        <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', marginBottom: '32px' }}>
          {[0, 1, 2, 3].map((idx) => (
            <div 
              key={idx} 
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '999px',
                border: '2px solid rgba(255,255,255,0.2)',
                backgroundColor: idx < pin.length ? '#00b368' : 'transparent',
                boxShadow: idx < pin.length ? '0 0 12px rgba(0, 179, 104, 0.8)' : 'none',
                transition: 'all 0.15s'
              }}
            />
          ))}
        </div>

        {error && (
          <div style={{ color: '#ff4d4d', fontSize: '0.9rem', fontWeight: 700, marginBottom: '20px', backgroundColor: 'rgba(var(--accent-error-rgb, 255, 77, 77), 0.1)', padding: '8px', borderRadius: '8px' }}>
            ⚠ {error}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', maxWidth: '320px', margin: '0 auto 32px' }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              onClick={() => handlePress(num)}
              style={{
                height: '70px',
                borderRadius: '16px',
                background: 'var(--glass-overlay)',
                border: '1px solid var(--border-glass)',
                color: 'var(--text-main)',
                fontSize: '1.6rem',
                fontWeight: 800,
                fontFamily: 'Outfit',
                cursor: 'pointer',
                transition: '0.1s',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {num}
            </button>
          ))}
          <button onClick={() => setPin('')} style={{ height: '70px', borderRadius: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 700, textTransform: 'uppercase', cursor: 'pointer' }}>
            {t.pin.clear}
          </button>
          <button onClick={() => handlePress('0')} style={{ height: '70px', borderRadius: '16px', background: 'var(--glass-overlay)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', fontSize: '1.6rem', fontWeight: 800, fontFamily: 'Outfit', cursor: 'pointer' }}>
            0
          </button>
          <button onClick={handleDelete} aria-label={t.pin.delete} style={{ height: '70px', borderRadius: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Delete size={24} color="var(--text-muted)" />
          </button>
        </div>

        <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '24px', fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
          <ShieldCheck size={14} color="var(--accent-success)" /> {t.pin.offlineNote}
        </div>

      </div>
    </div>
  );
};

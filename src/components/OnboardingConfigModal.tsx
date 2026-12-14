import { useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import type { MerchantSession } from '../api/cloudClient';

interface OnboardingConfigModalProps {
  session: MerchantSession | null;
}

export function OnboardingConfigModal({ session }: OnboardingConfigModalProps) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!session || (session as any).offline) return;
    
    const isFreePlan = session.plan === 'FREE';
    const role = session.role?.toUpperCase() || '';
    const hasPrivilege = ['OWNER', 'ADMIN'].includes(role);
    
    if (!isFreePlan || !hasPrivilege) return;

    const pref = localStorage.getItem('merchantgo.storage_preference');
    if (!pref) {
      setVisible(true);
    }
  }, [session]);

  const selectStorage = (type: string) => {
    localStorage.setItem('merchantgo.storage_preference', type);
    setVisible(false);
    if (type === 'gdrive') {
      alert(t.onboarding.driveAlert);
    }
  };

  if (!visible) return null;

  return (
    <div style={{
      position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px', zIndex: 9999, backdropFilter: 'blur(10px)'
    }}>
      <div style={{
        backgroundColor: '#141822',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '16px',
        padding: '32px',
        maxWidth: '480px',
        width: '100%',
        boxShadow: '0 20px 50px rgba(0,0,0,0.5)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '24px' }}>
          <span style={{ fontSize: '24px', marginRight: '12px' }}>☁️</span>
          <h2 style={{ fontSize: '1.4rem', color: '#fff', margin: 0 }}>{t.onboarding.title}</h2>
        </div>
        
        <p style={{ color: '#9496a3', marginBottom: '32px', fontSize: '1.05rem', lineHeight: 1.6 }}>
          {t.onboarding.intro}
        </p>

        <div
          onClick={() => selectStorage('server')}
          style={{
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '20px',
            marginBottom: '16px',
            cursor: 'pointer',
            background: 'rgba(255,255,255,0.03)',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
        >
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ marginRight: '8px' }}>🏢</span>
            <strong style={{ fontSize: '1.1rem', color: '#fff' }}>{t.onboarding.serverTitle}</strong>
          </div>
          <p style={{ margin: 0, color: '#9496a3', fontSize: '0.95rem' }}>
            {t.onboarding.serverBody}
          </p>
        </div>

        <div
          onClick={() => selectStorage('gdrive')}
          style={{
            border: '2px solid #00ff66',
            borderRadius: '12px',
            padding: '20px',
            cursor: 'pointer',
            background: 'rgba(0,255,102,0.05)',
            boxShadow: '0 0 20px rgba(0,255,102,0.15)',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,102,0.1)';
            e.currentTarget.style.boxShadow = '0 0 30px rgba(0,255,102,0.25)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,102,0.05)';
            e.currentTarget.style.boxShadow = '0 0 20px rgba(0,255,102,0.15)';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ marginRight: '8px' }}>📁</span>
            <strong style={{ fontSize: '1.1rem', color: '#00ff66' }}>Google Drive</strong>
          </div>
          <p style={{ margin: 0, color: '#9496a3', fontSize: '0.95rem' }}>
            {t.onboarding.driveBody} <strong style={{ color: '#00ff66' }}>{t.onboarding.recommended}</strong>
          </p>
        </div>
      </div>
    </div>
  );
}

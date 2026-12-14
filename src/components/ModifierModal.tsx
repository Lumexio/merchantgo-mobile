import { useI18n } from '../i18n';
import React, { useState } from 'react';
import { X } from 'lucide-react';

interface ModifierModalProps {
  item: any;
  onClose: () => void;
  onConfirm: (modifiedItem: any) => void;
}

export const ModifierModal: React.FC<ModifierModalProps> = ({ item, onClose, onConfirm }) => {
  const { t } = useI18n();
  // Notes are free: the menu has no priced extras yet, and paid plans price orders from the menu on the server.
  const [note, setNote] = useState<string>(item.note || '');
  const price = parseFloat(String(item.price).replace('$', '')) || 0;

  const handleAdd = () => {
    const trimmed = note.trim().slice(0, 80);
    onConfirm({
      ...item,
      note: trimmed || undefined,
      customName: trimmed ? `${item.name} (${trimmed})` : item.name,
      calculatedPrice: price,
    });
  };

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="glass-tablet" style={{ width: '100%', maxWidth: '580px', padding: '36px', position: 'relative', border: '1px solid var(--border-glass)' }}>
        <button onClick={onClose} aria-label={t.note.close} style={{ position: 'absolute', top: '24px', right: '24px', background: 'var(--glass-overlay-hover)', border: 'none', borderRadius: '12px', width: '42px', height: '42px', color: 'var(--text-main)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={22} />
        </button>

        <span style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: '#00b368', fontWeight: 800, display: 'block', marginBottom: '6px' }}>
          {t.note.title}
        </span>
        <h2 style={{ fontSize: '2.2rem', marginBottom: '10px', color: 'var(--text-main)' }}>{item.name}</h2>

        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: '14px' }}>
          {t.note.label}
          <input
            type="text" value={note} maxLength={80} aria-label={t.note.title}
            onChange={event => setNote(event.target.value)}
            style={{ display: 'block', width: '100%', marginTop: '10px', minHeight: '48px', padding: '12px 16px', borderRadius: '14px', border: '1px solid var(--border-glass)', background: 'var(--glass-overlay)', color: 'var(--text-main)', fontSize: '1.05rem', textTransform: 'none' }}
          />
        </label>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '20px', borderTop: '1px solid var(--border-glass)' }}>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block' }}>{t.note.price}</span>
            <strong style={{ fontSize: '2.2rem', fontFamily: 'Outfit', color: 'var(--text-main)' }}>${price.toFixed(2)}</strong>
          </div>
          
          <button onClick={handleAdd} className="btn-staff" style={{ padding: '16px 36px', fontSize: '1.15rem' }}>
            {t.note.save}
          </button>
        </div>
      </div>
    </div>
  );
};

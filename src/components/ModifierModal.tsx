import { useI18n } from '../i18n';
import { money } from '../money';
import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ChosenOption, OptionGroup } from '../api/cloudClient';

interface ModifierModalProps {
  item: any;
  onClose: () => void;
  onConfirm: (modifiedItem: any) => void;
}

export const ModifierModal: React.FC<ModifierModalProps> = ({ item, onClose, onConfirm }) => {
  const { t } = useI18n();
  // Notes are free; add-ons are priced from the menu, and paid plans have the server price them again.
  const [note, setNote] = useState<string>(item.note || '');
  const groups: OptionGroup[] = item.optionGroups ?? [];
  const [picked, setPicked] = useState<ChosenOption[]>(item.chosen ?? []);
  const isPicked = (group: OptionGroup, name: string) => picked.some(choice => choice.group === group.name && choice.option === name);
  const missing = groups.some(group => group.required && !picked.some(choice => choice.group === group.name));
  const price = (Number(item.price) || 0) + picked.reduce((sum, choice) => sum + choice.price, 0);

  const toggle = (group: OptionGroup, option: { name: string; price: number }) => setPicked(current => {
    if (isPicked(group, option.name)) return current.filter(choice => !(choice.group === group.name && choice.option === option.name));
    const choice = { group: group.name, option: option.name, price: Number(option.price) || 0 };
    return group.multiple ? [...current, choice] : [...current.filter(entry => entry.group !== group.name), choice];
  });

  const handleAdd = () => {
    const trimmed = note.trim().slice(0, 80);
    // Menu order, so the same picks always make the same cart line.
    const options = groups.length
      ? groups.flatMap(group => picked.filter(choice => choice.group === group.name))
      : picked;
    const extras = [...options.map(choice => choice.option), ...(trimmed ? [trimmed] : [])];
    onConfirm({
      ...item,
      note: trimmed || undefined,
      options: options.length ? options : undefined,
      customName: extras.length ? `${item.name} (${extras.join(', ')})` : item.name,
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

        {groups.map(group => (
          <fieldset key={group.name} style={{ border: 'none', padding: 0, margin: '0 0 16px', display: 'grid', gap: '4px' }}>
            <legend style={{ fontWeight: 800, color: 'var(--text-main)', marginBottom: '6px' }}>
              {group.name} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>({group.required ? t.options.required : t.options.optional})</span>
            </legend>
            {group.options.map(option => (
              <label key={option.name} style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px', color: 'var(--text-main)', cursor: 'pointer' }}>
                <input type={group.multiple ? 'checkbox' : 'radio'} name={group.name} checked={isPicked(group, option.name)} onChange={() => toggle(group, option)} style={{ width: '22px', height: '22px' }} />
                <span style={{ flex: 1 }}>{option.name}</span>
                {Number(option.price) > 0 && <span style={{ color: 'var(--text-muted)' }}>+{money(Number(option.price))}</span>}
              </label>
            ))}
          </fieldset>
        ))}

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
            <strong style={{ fontSize: '2.2rem', fontFamily: 'Outfit', color: 'var(--text-main)' }}>{money(price)}</strong>
          </div>
          
          <button onClick={handleAdd} disabled={missing} className="btn-staff" style={{ padding: '16px 36px', fontSize: '1.15rem', opacity: missing ? 0.5 : 1 }}>
            {t.note.save}
          </button>
        </div>
      </div>
    </div>
  );
};

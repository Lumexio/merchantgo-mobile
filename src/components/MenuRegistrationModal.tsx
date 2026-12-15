import { useI18n } from '../i18n';
import { money } from '../money';
import { useState } from 'react';
import { addLocalMenuItem, getLocalCatalog, removeLocalMenuItem } from '../localPos';
import type { LocalMenuItem } from '../localPos';

interface Props {
  onClose: () => void;
  onCatalogChange: (items: LocalMenuItem[]) => void;
}

export function MenuRegistrationModal({ onClose, onCatalogChange }: Props) {
  const { t } = useI18n();
  const [menuItems, setMenuItems] = useState(() => getLocalCatalog());
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [isIngredient, setIsIngredient] = useState(false);
  const [status, setStatus] = useState('');

  const updateMenu = (items: LocalMenuItem[]) => {
    setMenuItems(items);
    onCatalogChange(items);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.9)', overflowY: 'auto', padding: '24px' }}>
      <div className="glass-tablet" style={{ maxWidth: '620px', margin: '20px auto', padding: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', marginBottom: '24px' }}>
          <div>
            <h2>{isIngredient ? t.menuReg.titleIngredient : t.menuReg.titleItem}</h2>
            <p style={{ color: 'var(--text-muted)' }}>{t.menuReg.body}</p>
          </div>
          <button onClick={onClose} className="btn-secondary">{t.menuReg.close}</button>
        </div>

        <section style={{ display: 'grid', gap: '10px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '8px' }}>
            <button onClick={() => setIsIngredient(false)} className={!isIngredient ? 'btn-staff' : 'btn-secondary'} style={{ flex: 1, padding: '10px' }}>{t.menuReg.item}</button>
            <button onClick={() => setIsIngredient(true)} className={isIngredient ? 'btn-staff' : 'btn-secondary'} style={{ flex: 1, padding: '10px' }}>{t.menuReg.ingredient}</button>
          </div>

          <input value={itemName} onChange={event => setItemName(event.target.value)} placeholder={isIngredient ? t.menuReg.ingredientName : t.menuReg.itemName} aria-label={isIngredient ? t.menuReg.ingredientName : t.menuReg.itemName} style={inputStyle} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <input value={itemCategory} onChange={event => setItemCategory(event.target.value)} placeholder={t.menuReg.category} aria-label={t.menuReg.category} style={inputStyle} />
            <input type="number" min="0" step="0.01" value={itemPrice} onChange={event => setItemPrice(event.target.value)} placeholder={isIngredient ? t.menuReg.cost : t.menuReg.price} aria-label={isIngredient ? t.menuReg.cost : t.menuReg.price} style={inputStyle} />
          </div>
          <button onClick={() => {
            try {
              // ponytail: Minimal implementation using type flag instead of complex relational joins.
              updateMenu(addLocalMenuItem(itemName, itemCategory, Number(itemPrice) || 0, isIngredient ? 'INGREDIENT' : 'ITEM'));
              setItemName('');
              setItemPrice('');
              setStatus(isIngredient ? t.menuReg.savedIngredient : t.menuReg.savedItem);
            } catch (error) {
              setStatus(error instanceof Error ? error.message : t.menuReg.saveFailed);
            }
          }} className="btn-staff" style={{ padding: '12px' }}>{isIngredient ? t.menuReg.addIngredient : t.menuReg.addItem}</button>
          {status && <p style={{ color: 'var(--accent-success)' }}>{status}</p>}

          <div style={{ marginTop: '20px' }}>
            <h3 style={{ marginBottom: '10px' }}>{t.menuReg.catalog}</h3>
            {menuItems.map(item => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px', background: 'rgba(255,255,255,.04)', borderRadius: '8px', marginBottom: '6px' }}>
                <span>{item.name} · {item.category} · {money(item.price)} {item.type === 'INGREDIENT' && <span style={{color: '#ffb800'}}>{t.menuReg.ingredientTag}</span>}</span>
                <button onClick={() => updateMenu(removeLocalMenuItem(item.id))} className="btn-secondary">{t.menuReg.remove}</button>
              </div>
            ))}
          </div>
        </section>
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

import { shownName } from '../names';
import { useEffect, useState } from 'react';
import { BRANCH_KEY, fetchBranches } from '../api/cloudClient';
import type { MerchantSession } from '../api/cloudClient';
import { useI18n } from '../i18n';

type Branch = { branch_id?: string; id?: string; $id?: string; name: string; active?: boolean };
const branchKey = (branch: Branch) => branch.branch_id || branch.id || branch.$id || '';

// ds-allow-hardcode:start -- same inline values as the table picker beside it; the Android app has no spacing tokens.
/**
 * Owners and admins on a plan with several locations pick the one this tablet works in.
 * The choice rides on every request; the server ignores it for everyone else.
 */
export function BranchSwitcher({ session, onChange }: { session: MerchantSession; onChange: () => void }) {
  const { t } = useI18n();
  const [branches, setBranches] = useState<Branch[]>([]);
  const multi = !session.offline && Boolean(session.token) && ['OWNER', 'ADMIN'].includes(session.role) && (session.entitlements?.limits?.branches ?? 1) > 1;

  useEffect(() => {
    if (!multi) return;
    fetchBranches(session.token!).then(list => {
      const open = list.filter(branch => branch.active !== false);
      setBranches(open);
      // A location closed since it was picked: fall back to the account's own one.
      const saved = localStorage.getItem(BRANCH_KEY);
      if (saved && !open.some(branch => branchKey(branch) === saved)) {
        localStorage.removeItem(BRANCH_KEY);
        onChange();
      }
    }).catch(() => setBranches([]));
  }, [multi, session.token]);

  if (!multi || branches.length < 2) return null;
  const pick = (id: string) => {
    if (id === session.branch_id) localStorage.removeItem(BRANCH_KEY);
    else localStorage.setItem(BRANCH_KEY, id);
    onChange();
  };

  return (
    // ds-allow-native-select: same native select as the table picker beside it
    <select
      aria-label={t.order.location}
      value={localStorage.getItem(BRANCH_KEY) || session.branch_id || ''}
      onChange={event => pick(event.target.value)}
      style={{ background: 'var(--border-glass)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', padding: '10px 14px', minHeight: '48px', borderRadius: '12px', fontSize: '0.95rem' }}
    >
      {branches.map(branch => <option key={branchKey(branch)} value={branchKey(branch)}>{shownName(branch.name, t)}</option>)}
    </select>
  );
}
// ds-allow-hardcode:end

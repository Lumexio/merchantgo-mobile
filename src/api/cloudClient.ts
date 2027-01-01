import { strings } from '../i18n';
import { notify } from '../components/ui';
const API_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.merchantgo.store/api/v1';

export interface MerchantSession {
  token?: string;
  id: string;
  name: string;
  role: string;
  plan: string;
  mode: 'SOLO_FOOD_TRUCK' | 'MULTI_STATION_BAR';
  branch_id?: string;
  settings?: { currency?: string; tax_rate?: number; prices_include_tax?: boolean; business_name?: string; business_type?: string; setup_completed?: boolean; tables?: { name: string; area?: string }[] };
  entitlements: {
    features: string[];
    limits: { menuItems: number; staff: number; branches: number };
    storage?: { authority: string; crossDeviceSync: string; multiTenant: boolean };
  };
  offline?: boolean;
}

type OfflineOperation =
  | { kind: 'create_order'; payload: unknown; created_at: string }
  | { kind: 'settle_order'; payload: unknown; created_at: string };

const OFFLINE_QUEUE_KEY = 'merchantgo.mobile.offline.queue';
// The location an owner or admin picked; the server ignores it for other roles and one-location plans.
export const BRANCH_KEY = 'merchantgo.branch';

async function request(path: string, options: RequestInit = {}) {
  const branch = localStorage.getItem(BRANCH_KEY);
  const headers = { ...(branch ? { 'X-MerchantGo-Branch': branch } : {}), ...(options.headers as Record<string, string> | undefined) };
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.message || `HTTP ${response.status}`);
  return json.data ?? json;
}

function authorized(token: string, json = false): Record<string, string> {
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    Authorization: ['Bearer', token].join(' '),
  };
}

export function authenticatePin(stationCode: string, pin: string): Promise<MerchantSession> {
  return request('/auth/pin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stationCode, pin }),
  });
}

export function loginMerchantGoAccount(email: string, password: string): Promise<MerchantSession> {
  return request('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

export function registerMerchantGoAccount(
  email: string,
  password: string,
  name: string,
  mode: MerchantSession['mode'],
): Promise<MerchantSession> {
  return request('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name, mode }),
  });
}

export function googleDriveStatus(token: string) {
  return request('/cloud/google/status', {
    headers: authorized(token),
  });
}

export async function connectGoogleDrive(token: string) {
  const { url } = await request('/cloud/google/authorize', {
    headers: authorized(token),
  });
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function pushSnapshot(snapshot: unknown, session: MerchantSession) {
  if (session.plan === 'FREE') {
    return request('/cloud/google/push', {
      method: 'POST',
      headers: authorized(session.token || '', true),
      body: JSON.stringify({ snapshot }),
    });
  }
  return request('/tenant/snapshot/import', {
    method: 'POST',
    headers: authorized(session.token || '', true),
    body: JSON.stringify({ snapshot, dryRun: false }),
  });
}

export function previewSnapshot(snapshot: unknown, session: MerchantSession) {
  if (session.plan === 'FREE') return Promise.resolve({ source: 'local', snapshot });
  return request('/tenant/snapshot/import', {
    method: 'POST',
    headers: authorized(session.token || '', true),
    body: JSON.stringify({ snapshot, dryRun: true }),
  });
}

export async function pullSnapshot(session: MerchantSession) {
  if (session.plan === 'FREE') {
    const result = await request('/cloud/google/pull', {
      method: 'POST',
      headers: authorized(session.token || ''),
    });
    return result.snapshot;
  }
  const result = await request('/tenant/snapshot', {
    headers: authorized(session.token || ''),
  });
  return result.snapshot;
}

export async function fetchMenuCatalog(session: MerchantSession) {
  if (!session.token) return [];
  const result = session.plan === 'FREE'
    ? await request('/cloud/google/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
      })
    : await request('/tenant/menu-items', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
      });
  const items = session.plan === 'FREE' ? result.snapshot.data.menuItems : result.items;
  return items.map((item: any) => ({
    id: item.id || item.$id,
    name: item.name,
    cat: item.category || 'General',
    price: Number(item.price || 0),
    image: '🍽️',
    optionGroups: item.option_groups as OptionGroup[] | undefined,
    // What StockMachine stock still covers: null when it tracks nothing for this item, 0 when sold out.
    stockServings: typeof item.stock_servings === 'number' ? item.stock_servings : null,
  }));
}

/** Priced add-ons on a menu item; the server prices the picked ones from the menu. */
export interface OptionGroup {
  name: string;
  required: boolean;
  multiple: boolean;
  options: { name: string; price: number }[];
}

export interface ChosenOption {
  group: string;
  option: string;
  price: number;
}

export interface CartLine {
  menuItemId?: string;
  name?: string;
  customName: string;
  note?: string;
  options?: ChosenOption[];
  price: number;
  qty: number;
}

/**
 * The server prices paid-plan orders from `lines`; `items` and `total` serve free plans and the local register.
 * The id is created once per order so a retry, or an offline replay, cannot record the sale twice.
 */
export function buildOrderPayload<T extends object>(cart: CartLine[], fields: T) {
  return {
    // A caller passes `id` to keep one sale's id across retries, so the server records it once.
    id: crypto.randomUUID(),
    ...fields,
    total: Number(cart.reduce((sum, item) => sum + item.price * item.qty, 0).toFixed(2)),
    items: cart.map(item => `${item.customName} x${item.qty}`),
    lines: cart.map(item => ({
      menu_item_id: item.menuItemId,
      qty: item.qty,
      ...(item.note ? { note: item.note } : {}),
      ...(item.options?.length ? { options: item.options.map(({ group, option }) => ({ group, option })) } : {}),
    })),
  };
}

export function submitOrderToCloud(orderPayload: unknown, token: string) {
  return request('/orders/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(orderPayload),
  });
}

export function settleExpressOrder(orderPayload: unknown, token: string) {
  return request('/orders/settle', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(orderPayload),
  });
}

export function enqueueOfflineOperation(operation: OfflineOperation): void {
  const queue = readOfflineQueue();
  queue.push(operation);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (e: any) {
    if (e.name === 'QuotaExceededError' || e.message.includes('Quota')) {
      notify(strings().errors.storageFull, 'error');
      throw new Error('LOCAL_STORAGE_FULL');
    }
    throw e;
  }
}

export function readOfflineQueue(): OfflineOperation[] {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export async function flushOfflineQueue(token: string): Promise<{ synced: number; remaining: number }> {
  const queue = readOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OfflineOperation[] = [];
  let synced = 0;
  for (const operation of queue) {
    try {
      if (operation.kind === 'create_order') {
        await submitOrderToCloud(operation.payload, token);
      } else if (operation.kind === 'settle_order') {
        await settleExpressOrder(operation.payload, token);
      }
      synced += 1;
    } catch {
      remaining.push(operation);
    }
  }
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
  return { synced, remaining: remaining.length };
}
/**
 * Adds a new round to a table's open order instead of opening a second one. Paid plans resend every line for
 * server pricing; free plans, whose orders have no lines, append the items and the total.
 */
export function addToOpenOrder(order: any, round: ReturnType<typeof buildOrderPayload>, token: string) {
  const body = order.lines?.length
    ? {
        lines: [
          ...order.lines.map((line: any) => ({
            menu_item_id: line.menu_item_id,
            qty: line.qty,
            ...(line.note ? { note: line.note } : {}),
            ...(line.options?.length ? { options: line.options.map(({ group, option }: { group: string; option: string }) => ({ group, option })) } : {}),
          })),
          ...round.lines,
        ],
      }
    : { items: [...(order.items || []), ...round.items], total: Number(((Number(order.total) || 0) + round.total).toFixed(2)) };
  return request(`/orders/${encodeURIComponent(order.id)}/lines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

// Listed from the account's own location, so a closed location picked earlier cannot block the list.
export async function fetchBranches(token: string): Promise<{ branch_id?: string; id?: string; $id?: string; name: string; active?: boolean }[]> {
  const result = await request('/tenant/branches', { headers: { ...authorized(token), 'X-MerchantGo-Branch': '' } });
  return result?.branches || [];
}

export async function fetchActiveOrders(token?: string): Promise<any[]> {
  if (!token) return [];
  const result = await request('/orders/active', {
    headers: authorized(token),
  });
  const orders = result?.orders || result || [];
  return (Array.isArray(orders) ? orders : []).map((order: any) => ({
    ...order,
    server: order.waiter || order.server || order.operatorName,
    time: order.time || 'Cloud',
  }));
}

// Card terminals (Mercado Pago Point), connected by the owner in the web app.
export interface TerminalCharge { id: string; status: 'PENDING' | 'APPROVED' | 'CANCELED' | 'FAILED' | 'EXPIRED' | 'REFUNDED'; amount: number; status_detail: string }

export function mercadoPagoStatus(token: string): Promise<{ configured: boolean; connected: boolean }> {
  return request('/payments/mercadopago/status', { headers: authorized(token) });
}

export function listCardTerminals(token: string): Promise<{ terminals: { id: string; operating_mode: string }[] }> {
  return request('/payments/terminals', { headers: authorized(token) });
}

export function createTerminalCharge(token: string, terminalId: string, amount: number): Promise<{ charge: TerminalCharge }> {
  return request('/payments/terminal-charges', { method: 'POST', headers: authorized(token, true), body: JSON.stringify({ terminalId, amount }) });
}

export function getTerminalCharge(token: string, id: string): Promise<{ charge: TerminalCharge }> {
  return request(`/payments/terminal-charges/${encodeURIComponent(id)}`, { headers: authorized(token) });
}

export function cancelTerminalCharge(token: string, id: string): Promise<{ charge: TerminalCharge }> {
  return request(`/payments/terminal-charges/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: authorized(token) });
}

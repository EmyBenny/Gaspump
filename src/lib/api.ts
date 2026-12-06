import type {
  PaymentMethod,
  PlantSettings,
  ReportsSummary,
  SaleOrder,
  StockLedgerEntry,
  StorageTank,
  User,
  UserRole,
} from '../types';

let inMemoryToken: string | null = null;
let unauthorizedHandler: ((message: string) => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedHandler(handler: ((message: string) => void) | null) {
  unauthorizedHandler = handler;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const hadAuth = Boolean(inMemoryToken);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    const message = data.error || `Request failed (${res.status})`;
    if (res.status === 401 && hadAuth && !path.startsWith('/api/auth/login')) {
      inMemoryToken = null;
      unauthorizedHandler?.(message);
    }
    throw new Error(message);
  }
  return data;
}

export const api = {
  getAuthStatus: () =>
    request<{ needsInitialSetup: boolean; plantName: string }>('/api/auth/status'),

  setupInitialPlant: (payload: {
    adminName: string;
    adminEmail: string;
    adminPassword: string;
    plantName: string;
    currencySymbol: string;
    defaultPricePerKg: number;
    cashierAccount?: { fullName: string; email: string; password: string } | null;
    attendantAccount?: { fullName: string; email: string; password: string } | null;
  }) =>
    request<{ token: string; user: User; settings: PlantSettings }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: User; settings: PlantSettings }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getMe: () => request<{ user: User; settings: PlantSettings }>('/api/auth/me'),

  getWorkspace: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const query = qs.toString();
    return request<{
      settings: PlantSettings;
      tanks: StorageTank[];
      orders: SaleOrder[];
      ledger: StockLedgerEntry[];
      dashboardSummary: ReportsSummary | null;
      reports: ReportsSummary | null;
      users: User[];
    }>(`/api/workspace${query ? `?${query}` : ''}`);
  },

  getSettings: () => request<PlantSettings>('/api/settings'),

  updateSettings: (payload: {
    plantName: string;
    plantAddress: string;
    plantPhone: string;
    currencySymbol: string;
    defaultPricePerKg: number;
    lowStockThresholdKg: number;
  }) =>
    request<PlantSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listTanks: () => request<StorageTank[]>('/api/tanks'),

  createTank: (payload: {
    name: string;
    capacityKg: number;
    currentStockKg: number;
    lowStockThresholdKg: number;
  }) =>
    request<StorageTank>('/api/tanks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  activateTank: (tankId: number) =>
    request<StorageTank>(`/api/tanks/${tankId}/activate`, {
      method: 'POST',
    }),

  adjustTankStock: (
    tankId: number,
    payload: {
      movementType: 'RESTOCK' | 'ADJUSTMENT';
      quantityDeltaKg: number;
      referenceCode?: string;
      notes?: string;
    }
  ) =>
    request<StorageTank>(`/api/tanks/${tankId}/stock`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listLedger: (limit = 100) =>
    request<StockLedgerEntry[]>(`/api/inventory/ledger?limit=${limit}`),

  listOrders: (params?: {
    status?: string;
    paymentMethod?: string;
    search?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<SaleOrder[]>(`/api/orders${query ? `?${query}` : ''}`);
  },

  createOrder: (payload: {
    quantityKg: number;
    unitPrice: number;
    paymentMethod: PaymentMethod;
    paymentReference?: string;
    customerName?: string;
    customerPhone?: string;
    cylinderNote?: string;
  }) =>
    request<SaleOrder>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acceptOrder: (orderId: number) =>
    request<SaleOrder>(`/api/orders/${orderId}/accept`, {
      method: 'POST',
    }),

  completeOrder: (orderId: number) =>
    request<SaleOrder>(`/api/orders/${orderId}/complete`, {
      method: 'POST',
    }),

  getReportsSummary: (params?: number | { days?: number; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (typeof params === 'number') {
      qs.set('days', String(params));
    } else if (params) {
      if (params.days) qs.set('days', String(params.days));
      if (params.from) qs.set('from', params.from);
      if (params.to) qs.set('to', params.to);
    }
    const query = qs.toString();
    return request<ReportsSummary>(`/api/reports/summary${query ? `?${query}` : ''}`);
  },

  listUsers: () => request<User[]>('/api/users'),

  createUser: (payload: {
    fullName: string;
    email: string;
    role: UserRole;
    password: string;
  }) =>
    request<User>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    id: number,
    payload: { fullName?: string; role?: UserRole; isActive?: boolean; password?: string }
  ) =>
    request<User>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

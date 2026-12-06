export type UserRole = 'ADMIN' | 'CASHIER' | 'ATTENDANT';

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'POS';

export type OrderStatus = 'PENDING_FILL' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type StockMovementType = 'SALE_DEDUCTION' | 'RESTOCK' | 'ADJUSTMENT';

export interface User {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface PlantSettings {
  plantName: string;
  plantAddress: string;
  plantPhone: string;
  currencySymbol: string;
  defaultPricePerKg: number;
  lowStockThresholdKg: number;
  updatedAt: string;
}

export interface StorageTank {
  id: number;
  name: string;
  capacityKg: number;
  currentStockKg: number;
  lowStockThresholdKg: number;
  isActiveDispensing: boolean;
  updatedAt: string;
}

export interface SaleOrder {
  id: number;
  receiptNumber: string;
  quantityKg: number;
  unitPrice: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  customerName: string | null;
  customerPhone: string | null;
  cylinderNote: string | null;
  status: OrderStatus;
  tankId: number;
  tankName: string;
  cashierId: number;
  cashierName: string;
  attendantId: number | null;
  attendantName: string | null;
  createdAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
}

export interface StockLedgerEntry {
  id: number;
  tankId: number;
  tankName: string;
  movementType: StockMovementType;
  quantityDeltaKg: number;
  balanceBeforeKg: number;
  balanceAfterKg: number;
  referenceCode: string | null;
  notes: string | null;
  operatorId: number | null;
  operatorName: string | null;
  createdAt: string;
}

export interface ReportsSummary {
  todayRevenue: number;
  todayVolumeKg: number;
  todayOrdersCount: number;
  periodRevenue: number;
  periodVolumeKg: number;
  periodOrdersCount: number;
  periodCompletedCount: number;
  pendingFillsCount: number;
  inProgressFillsCount: number;
  completedTodayCount: number;
  totalInventoryKg: number;
  totalCapacityKg: number;
  dailySeries: Array<{
    date: string;
    revenue: number;
    volumeKg: number;
    ordersCount: number;
  }>;
  paymentBreakdown: Array<{
    method: PaymentMethod;
    totalAmount: number;
    count: number;
    percentage: number;
  }>;
}

export type RealtimeEvent =
  | { type: 'order:created'; payload: SaleOrder }
  | { type: 'order:updated'; payload: SaleOrder }
  | { type: 'inventory:updated'; payload: StorageTank[] }
  | { type: 'settings:updated'; payload: PlantSettings };

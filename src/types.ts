export type UserRole = 'ADMIN' | 'CASHIER' | 'ATTENDANT';

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'POS';

export type OrderStatus = 'PENDING_FILL' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type StockMovementType = 'SALE_DEDUCTION' | 'RESTOCK' | 'ADJUSTMENT';

export interface User {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface StaffInvite {
  id: string;
  companyId: string;
  companyName: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface PlantSettings {
  companyId: string;
  ownerUid?: string;
  plantName: string;
  plantAddress: string;
  plantPhone: string;
  currencySymbol: string;
  defaultPricePerKg: number;
  lowStockThresholdKg: number;
  initialized?: boolean;
  updatedAt: string;
}

export interface StorageTank {
  id: string;
  companyId: string;
  name: string;
  capacityKg: number;
  currentStockKg: number;
  lowStockThresholdKg: number;
  isActiveDispensing: boolean;
  updatedAt: string;
}

export interface SaleOrder {
  id: string;
  companyId: string;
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
  tankId: string;
  tankName: string;
  cashierId: string;
  cashierName: string;
  attendantId: string | null;
  attendantName: string | null;
  createdAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
}

export interface StockLedgerEntry {
  id: string;
  companyId: string;
  tankId: string;
  tankName: string;
  movementType: StockMovementType;
  quantityDeltaKg: number;
  balanceBeforeKg: number;
  balanceAfterKg: number;
  referenceCode: string | null;
  notes: string | null;
  operatorId: string | null;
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

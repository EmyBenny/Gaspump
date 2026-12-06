import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { PaymentMethod, RealtimeEvent, User, UserRole } from '../src/types.js';
import { createSessionToken, verifyPassword, verifySessionToken } from './auth.js';
import {
  acceptOrderForFilling,
  activateTank,
  adjustTankStock,
  bootstrapInitialAdmin,
  completeOrderFilling,
  createSaleOrder,
  createTank,
  createUser,
  getPlantSettings,
  getReportsSummary,
  getUserById,
  getUserWithPasswordByEmail,
  listOrders,
  listStockLedger,
  listTanks,
  listUsers,
  needsInitialSetup,
  updatePlantSettings,
  updateUser,
} from './db.js';

export interface AuthenticatedRequest extends Request {
  authUser?: User;
}

export interface ApiAppOptions {
  broadcastEvent?: (event: RealtimeEvent) => void;
}

export function createApiApp(options: ApiAppOptions = {}): Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const broadcastEvent = options.broadcastEvent ?? (() => {});

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = header.slice(7).trim();
    const claims = verifySessionToken(token);
    if (!claims) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }
    const user = getUserById(claims.uid);
    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Account inactive or not found' });
      return;
    }
    req.authUser = user;
    next();
  }

  function requireRole(roles: UserRole[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ error: 'Insufficient permissions for this action' });
        return;
      }
      next();
    };
  }

  // Health & Auth Status
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/auth/status', (_req, res) => {
    const settings = getPlantSettings();
    res.json({
      needsInitialSetup: needsInitialSetup(),
      plantName: settings.plantName,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (!needsInitialSetup()) {
      res.status(409).json({ error: 'Initial plant setup has already been completed' });
      return;
    }

    const body = req.body as {
      adminName?: string;
      adminEmail?: string;
      adminPassword?: string;
      plantName?: string;
      currencySymbol?: string;
      defaultPricePerKg?: number;
      cashierAccount?: { fullName?: string; email?: string; password?: string } | null;
      attendantAccount?: { fullName?: string; email?: string; password?: string } | null;
    };

    if (
      !body.adminName?.trim() ||
      !body.adminEmail?.includes('@') ||
      !body.adminPassword ||
      body.adminPassword.length < 6 ||
      !body.plantName?.trim() ||
      !body.currencySymbol?.trim() ||
      typeof body.defaultPricePerKg !== 'number' ||
      body.defaultPricePerKg <= 0
    ) {
      res.status(400).json({ error: 'Please complete all required setup fields (password min 6 chars).' });
      return;
    }

    const emails = new Set<string>([body.adminEmail.trim().toLowerCase()]);
    if (body.cashierAccount) {
      if (
        !body.cashierAccount.fullName?.trim() ||
        !body.cashierAccount.email?.includes('@') ||
        !body.cashierAccount.password ||
        body.cashierAccount.password.length < 6
      ) {
        res.status(400).json({ error: 'Invalid Cashier account details (password min 6 chars).' });
        return;
      }
      const cEmail = body.cashierAccount.email.trim().toLowerCase();
      if (emails.has(cEmail)) {
        res.status(400).json({ error: 'Staff accounts must use distinct email addresses.' });
        return;
      }
      emails.add(cEmail);
    }

    if (body.attendantAccount) {
      if (
        !body.attendantAccount.fullName?.trim() ||
        !body.attendantAccount.email?.includes('@') ||
        !body.attendantAccount.password ||
        body.attendantAccount.password.length < 6
      ) {
        res.status(400).json({ error: 'Invalid Attendant account details (password min 6 chars).' });
        return;
      }
      const aEmail = body.attendantAccount.email.trim().toLowerCase();
      if (emails.has(aEmail)) {
        res.status(400).json({ error: 'Staff accounts must use distinct email addresses.' });
        return;
      }
      emails.add(aEmail);
    }

    try {
      const admin = bootstrapInitialAdmin({
        adminName: body.adminName,
        adminEmail: body.adminEmail,
        adminPassword: body.adminPassword,
        plantName: body.plantName,
        currencySymbol: body.currencySymbol,
        defaultPricePerKg: body.defaultPricePerKg,
        cashierAccount: body.cashierAccount
          ? {
              fullName: body.cashierAccount.fullName!,
              email: body.cashierAccount.email!,
              password: body.cashierAccount.password!,
            }
          : null,
        attendantAccount: body.attendantAccount
          ? {
              fullName: body.attendantAccount.fullName!,
              email: body.attendantAccount.email!,
              password: body.attendantAccount.password!,
            }
          : null,
      });

      const token = createSessionToken(admin.id, admin.role);
      res.status(201).json({
        token,
        user: admin,
        settings: getPlantSettings(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Setup failed';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { email?: string; password?: string };
    if (!body.email || !body.password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const found = getUserWithPasswordByEmail(body.email);
    if (!found || !verifyPassword(body.password, found.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!found.user.isActive) {
      res.status(403).json({ error: 'This staff account has been deactivated' });
      return;
    }

    const token = createSessionToken(found.user.id, found.user.role);
    res.json({
      token,
      user: found.user,
      settings: getPlantSettings(),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      user: req.authUser,
      settings: getPlantSettings(),
    });
  });

  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    const role = req.authUser!.role;
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    const isOpsManager = role === 'ADMIN' || role === 'CASHIER';

    res.json({
      settings: getPlantSettings(),
      tanks: listTanks(),
      orders: listOrders({ limit: 300 }),
      ledger: isOpsManager ? listStockLedger(250) : [],
      dashboardSummary: isOpsManager ? getReportsSummary({ days: 7 }) : null,
      reports: isOpsManager ? getReportsSummary({ from, to }) : null,
      users: role === 'ADMIN' ? listUsers() : [],
    });
  });

  // Plant Settings
  app.get('/api/settings', requireAuth, (_req, res) => {
    res.json(getPlantSettings());
  });

  app.put('/api/settings', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const body = req.body as {
      plantName?: string;
      plantAddress?: string;
      plantPhone?: string;
      currencySymbol?: string;
      defaultPricePerKg?: number;
      lowStockThresholdKg?: number;
    };

    if (
      !body.plantName?.trim() ||
      !body.plantAddress?.trim() ||
      !body.plantPhone?.trim() ||
      !body.currencySymbol?.trim() ||
      typeof body.defaultPricePerKg !== 'number' ||
      body.defaultPricePerKg <= 0 ||
      typeof body.lowStockThresholdKg !== 'number' ||
      body.lowStockThresholdKg < 0
    ) {
      res.status(400).json({ error: 'Invalid plant settings payload' });
      return;
    }

    const updated = updatePlantSettings({
      plantName: body.plantName,
      plantAddress: body.plantAddress,
      plantPhone: body.plantPhone,
      currencySymbol: body.currencySymbol,
      defaultPricePerKg: body.defaultPricePerKg,
      lowStockThresholdKg: body.lowStockThresholdKg,
    });
    broadcastEvent({ type: 'settings:updated', payload: updated });
    res.json(updated);
  });

  // Tanks & Inventory
  app.get('/api/tanks', requireAuth, (_req, res) => {
    res.json(listTanks());
  });

  app.post('/api/tanks', requireAuth, requireRole(['ADMIN']), (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      name?: string;
      capacityKg?: number;
      currentStockKg?: number;
      lowStockThresholdKg?: number;
    };

    if (
      !body.name?.trim() ||
      typeof body.capacityKg !== 'number' ||
      body.capacityKg <= 0 ||
      typeof body.currentStockKg !== 'number' ||
      body.currentStockKg < 0 ||
      body.currentStockKg > body.capacityKg
    ) {
      res.status(400).json({ error: 'Invalid storage tank parameters' });
      return;
    }

    const created = createTank({
      name: body.name,
      capacityKg: body.capacityKg,
      currentStockKg: body.currentStockKg,
      lowStockThresholdKg: typeof body.lowStockThresholdKg === 'number' ? body.lowStockThresholdKg : 1000,
      operatorId: req.authUser!.id,
    });

    broadcastEvent({ type: 'inventory:updated', payload: listTanks() });
    res.status(201).json(created);
  });

  app.post('/api/tanks/:id/activate', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const tankId = Number(req.params.id);
    if (!Number.isInteger(tankId) || tankId <= 0) {
      res.status(400).json({ error: 'Invalid tank ID' });
      return;
    }
    try {
      const tank = activateTank(tankId);
      broadcastEvent({ type: 'inventory:updated', payload: listTanks() });
      res.json(tank);
    } catch {
      res.status(404).json({ error: 'Storage tank not found' });
    }
  });

  app.post(
    '/api/tanks/:id/stock',
    requireAuth,
    requireRole(['ADMIN']),
    (req: AuthenticatedRequest, res) => {
      const tankId = Number(req.params.id);
      const body = req.body as {
        movementType?: 'RESTOCK' | 'ADJUSTMENT';
        quantityDeltaKg?: number;
        referenceCode?: string;
        notes?: string;
      };

      if (
        !Number.isInteger(tankId) ||
        tankId <= 0 ||
        (body.movementType !== 'RESTOCK' && body.movementType !== 'ADJUSTMENT') ||
        typeof body.quantityDeltaKg !== 'number' ||
        Number.isNaN(body.quantityDeltaKg) ||
        body.quantityDeltaKg === 0
      ) {
        res.status(400).json({ error: 'Invalid stock movement request' });
        return;
      }

      if (body.movementType === 'RESTOCK' && body.quantityDeltaKg <= 0) {
        res.status(400).json({ error: 'Restock quantity must be positive' });
        return;
      }

      try {
        const updated = adjustTankStock({
          tankId,
          movementType: body.movementType,
          quantityDeltaKg: body.quantityDeltaKg,
          referenceCode: body.referenceCode,
          notes: body.notes,
          operatorId: req.authUser!.id,
        });
        broadcastEvent({ type: 'inventory:updated', payload: listTanks() });
        res.json(updated);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'STOCK_UPDATE_FAILED';
        if (code === 'EXCEEDS_TANK_CAPACITY') {
          res.status(400).json({ error: 'Quantity exceeds maximum tank capacity' });
        } else if (code === 'NEGATIVE_STOCK_NOT_ALLOWED') {
          res.status(400).json({ error: 'Adjustment would result in negative tank stock' });
        } else {
          res.status(404).json({ error: 'Tank not found' });
        }
      }
    }
  );

  app.get('/api/inventory/ledger', requireAuth, requireRole(['ADMIN', 'CASHIER']), (req, res) => {
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    res.json(listStockLedger(Number.isFinite(limit) ? limit : 100));
  });

  // Orders / POS / Attendant Queue
  app.get('/api/orders', requireAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const paymentMethod =
      typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 200;

    res.json(listOrders({ status, paymentMethod, search, limit }));
  });

  app.post(
    '/api/orders',
    requireAuth,
    requireRole(['CASHIER', 'ADMIN']),
    (req: AuthenticatedRequest, res) => {
      const body = req.body as {
        quantityKg?: number;
        unitPrice?: number;
        paymentMethod?: PaymentMethod;
        paymentReference?: string;
        customerName?: string;
        customerPhone?: string;
        cylinderNote?: string;
      };

      const qty = Number(body.quantityKg);
      const price = Number(body.unitPrice);
      const validMethods: PaymentMethod[] = ['CASH', 'BANK_TRANSFER', 'POS'];

      if (
        !Number.isFinite(qty) ||
        qty < 1 ||
        qty > 100 ||
        !Number.isFinite(price) ||
        price <= 0 ||
        !body.paymentMethod ||
        !validMethods.includes(body.paymentMethod)
      ) {
        res.status(400).json({
          error: 'Quantity must be between 1 kg and 100 kg with a valid unit price and payment method.',
        });
        return;
      }

      try {
        const result = createSaleOrder({
          quantityKg: qty,
          unitPrice: price,
          paymentMethod: body.paymentMethod,
          paymentReference: body.paymentReference,
          customerName: body.customerName,
          customerPhone: body.customerPhone,
          cylinderNote: body.cylinderNote,
          cashierId: req.authUser!.id,
        });

        broadcastEvent({ type: 'order:created', payload: result.order });
        broadcastEvent({ type: 'inventory:updated', payload: result.tanks });
        res.status(201).json(result.order);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'ORDER_FAILED';
        if (code === 'INSUFFICIENT_STOCK') {
          res.status(409).json({
            error: 'Insufficient LPG stock in the active dispensing tank. Switch or restock tank first.',
          });
        } else if (code === 'NO_ACTIVE_TANK') {
          res.status(409).json({ error: 'No active dispensing tank configured.' });
        } else {
          res.status(500).json({ error: 'Failed to record sale transaction' });
        }
      }
    }
  );

  app.post(
    '/api/orders/:id/accept',
    requireAuth,
    requireRole(['ATTENDANT', 'ADMIN']),
    (req: AuthenticatedRequest, res) => {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      try {
        const updated = acceptOrderForFilling(orderId, req.authUser!.id);
        broadcastEvent({ type: 'order:updated', payload: updated });
        res.json(updated);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'ACCEPT_FAILED';
        if (code === 'ORDER_ALREADY_CLAIMED') {
          res.status(409).json({ error: 'This fill ticket has already been accepted or completed.' });
        } else {
          res.status(404).json({ error: 'Order not found' });
        }
      }
    }
  );

  app.post(
    '/api/orders/:id/complete',
    requireAuth,
    requireRole(['ATTENDANT', 'ADMIN']),
    (req: AuthenticatedRequest, res) => {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      try {
        const updated = completeOrderFilling(orderId, req.authUser!.id);
        broadcastEvent({ type: 'order:updated', payload: updated });
        res.json(updated);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'COMPLETE_FAILED';
        if (code === 'ORDER_ALREADY_COMPLETED') {
          res.status(409).json({ error: 'This fill ticket is already marked as completed.' });
        } else {
          res.status(404).json({ error: 'Order not found' });
        }
      }
    }
  );

  // Reports
  app.get('/api/reports/summary', requireAuth, requireRole(['ADMIN', 'CASHIER']), (req, res) => {
    const days = req.query.days ? Number(req.query.days) : 7;
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json(
      getReportsSummary({
        days: Number.isFinite(days) ? days : 7,
        from,
        to,
      })
    );
  });

  // User Management (Admin only)
  app.get('/api/users', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    res.json(listUsers());
  });

  app.post('/api/users', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const body = req.body as {
      fullName?: string;
      email?: string;
      role?: UserRole;
      password?: string;
    };

    if (
      !body.fullName?.trim() ||
      !body.email?.includes('@') ||
      !body.password ||
      body.password.length < 6 ||
      (body.role !== 'ADMIN' && body.role !== 'CASHIER' && body.role !== 'ATTENDANT')
    ) {
      res.status(400).json({ error: 'Valid name, email, role, and password (min 6 chars) required.' });
      return;
    }

    if (getUserWithPasswordByEmail(body.email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const created = createUser({
      fullName: body.fullName,
      email: body.email,
      role: body.role,
      password: body.password,
    });
    res.status(201).json(created);
  });

  app.patch('/api/users/:id', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }

    const body = req.body as {
      fullName?: string;
      role?: UserRole;
      isActive?: boolean;
      password?: string;
    };

    if (body.password !== undefined && body.password.length > 0 && body.password.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const updated = updateUser(userId, body);
    if (!updated) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    res.json(updated);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return app;
}

import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, employees, employeeLogs, type EmployeePermissions } from '../db/schema.ts';

export const FULL_ADMIN_PERMISSIONS: EmployeePermissions = {
  catalog: { read: true, write: true, delete: true },
  orders: { read: true, write: true, delete: true },
  customers: { read: true, write: true, delete: true },
  documents: { read: true, write: true, delete: true },
  suppliers: { read: true, write: true, delete: true },
  modules: { read: true, write: true, delete: true },
  settings: { read: true, write: true, delete: true },
};

export interface EffectiveEmployee {
  id: number | null;
  email: string;
  name: string;
  roleName: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  permissions: EmployeePermissions;
  requireLoginCredentials: boolean;
  sessionTimeoutMinutes: number;
  hiddenMenus: string[];
  allowAllModules: boolean;
  allowedModuleCodes: string[];
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
    role: string;
  };
  employee?: EffectiveEmployee;
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0],
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName || email.split('@')[0],
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed during user sync:', error);
    throw new Error('Erreur lors de la synchronisation du compte utilisateur.', { cause: error });
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentification requise : jeton manquant.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    const email = decodedToken.email || 'admin@local';
    const displayName = decodedToken.name || email.split('@')[0];
    const dbUser = await getOrCreateUser(decodedToken.uid, email, displayName);
    req.dbUser = dbUser;

    // Resolve employee profile & permissions
    const empRows = await db.select().from(employees).where(eq(employees.email, email)).limit(1);
    let realEmp: EffectiveEmployee;
    if (empRows.length > 0) {
      const e = empRows[0];
      realEmp = {
        id: e.id,
        email: e.email,
        name: `${e.firstName} ${e.lastName}`.trim(),
        roleName: e.roleName,
        isSuperAdmin: e.isSuperAdmin,
        isActive: e.isActive,
        permissions: e.isSuperAdmin ? FULL_ADMIN_PERMISSIONS : (e.permissions || {}),
        requireLoginCredentials: e.requireLoginCredentials ?? true,
        sessionTimeoutMinutes: e.sessionTimeoutMinutes ?? 480,
        hiddenMenus: e.isSuperAdmin ? [] : (Array.isArray(e.hiddenMenus) ? e.hiddenMenus : []),
        allowAllModules: e.isSuperAdmin ? true : (e.allowAllModules ?? true),
        allowedModuleCodes: Array.isArray(e.allowedModuleCodes) ? e.allowedModuleCodes : [],
      };
    } else {
      // Unlisted signed-in Google owner defaults to Super Admin
      realEmp = {
        id: null,
        email,
        name: displayName,
        roleName: 'Super Administrateur',
        isSuperAdmin: true,
        isActive: true,
        permissions: FULL_ADMIN_PERMISSIONS,
        requireLoginCredentials: false,
        sessionTimeoutMinutes: 480,
        hiddenMenus: [],
        allowAllModules: true,
        allowedModuleCodes: [],
      };
    }

    if (!realEmp.isActive) {
      return res.status(403).json({ error: 'Votre compte employé est désactivé. Contactez un administrateur.' });
    }

    // Allow Super Admin to preview/test another employee role safely
    const simHeader = req.headers['x-simulate-employee-id'];
    if (realEmp.isSuperAdmin && simHeader && typeof simHeader === 'string' && /^\d+$/.test(simHeader)) {
      const simRows = await db.select().from(employees).where(eq(employees.id, Number(simHeader))).limit(1);
      if (simRows.length > 0) {
        const s = simRows[0];
        req.employee = {
          id: s.id,
          email: s.email,
          name: `${s.firstName} ${s.lastName}`.trim(),
          roleName: s.roleName,
          isSuperAdmin: s.isSuperAdmin,
          isActive: s.isActive,
          permissions: s.isSuperAdmin ? FULL_ADMIN_PERMISSIONS : (s.permissions || {}),
          requireLoginCredentials: s.requireLoginCredentials ?? true,
          sessionTimeoutMinutes: s.sessionTimeoutMinutes ?? 480,
          hiddenMenus: s.isSuperAdmin ? [] : (Array.isArray(s.hiddenMenus) ? s.hiddenMenus : []),
          allowAllModules: s.isSuperAdmin ? true : (s.allowAllModules ?? true),
          allowedModuleCodes: Array.isArray(s.allowedModuleCodes) ? s.allowedModuleCodes : [],
        };
        return next();
      }
    }

    req.employee = realEmp;
    return next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    return res.status(401).json({ error: 'Session expirée ou jeton invalide. Veuillez vous reconnecter.' });
  }
};

export function hasPermission(
  req: AuthRequest,
  moduleKey: string,
  action: 'read' | 'write' | 'delete'
): boolean {
  const emp = req.employee;
  if (!emp) return false;
  if (emp.isSuperAdmin) return true;
  const mod = emp.permissions?.[moduleKey];
  if (!mod) return false;
  return Boolean(mod[action]);
}

export function enforcePermission(
  req: AuthRequest,
  res: Response,
  moduleKey: string,
  action: 'read' | 'write' | 'delete'
): boolean {
  if (hasPermission(req, moduleKey, action)) return true;
  const labels = { read: 'la consultation', write: 'la modification', delete: 'la suppression' };
  res.status(403).json({
    error: `Droits insuffisants : votre rôle « ${req.employee?.roleName || 'Employé'} » n’autorise pas ${labels[action]} dans cette section.`,
  });
  return false;
}

export async function logEmployeeAction(
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) {
  try {
    await db.insert(employeeLogs).values({
      employeeEmail: req.employee?.email || req.dbUser?.email || 'system@local',
      employeeName: req.employee?.name || req.dbUser?.displayName || 'Administrateur',
      roleName: req.employee?.roleName || 'Super Administrateur',
      action,
      resource,
      details,
    });
  } catch (err) {
    console.error('Failed to write employee log:', err);
  }
}

import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, employees, employeeLogs, type EmployeePermissions } from '../db/schema.ts';
import { parseCookies, verifyEmployeeSession } from '../server/passwordUtils.ts';
import {
  checkEmployeeIpAndSchedule,
  extractClientIp,
  isTrackedSessionActive,
} from '../server/securityRoutes.ts';

export const NATIVE_ADMIN_BEARER_PREFIX = 'erp_sess_';

export const FULL_ADMIN_PERMISSIONS: EmployeePermissions = {
  catalog: { read: true, write: true, delete: true },
  orders: { read: true, write: true, delete: true },
  customers: { read: true, write: true, delete: true },
  documents: { read: true, write: true, delete: true },
  suppliers: { read: true, write: true, delete: true },
  accounting: { read: true, write: true, delete: true },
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
  twoFactorMode?: string;
  totpEnabled?: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authMode?: 'firebase' | 'native_admin';
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
    role: string;
  };
  employee?: EffectiveEmployee;
}

const USER_SYNC_CACHE_TTL_MS = 5 * 60 * 1000;
const userSyncCache = new Map<string, { expiresAt: number; user: any }>();

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  const safeName = displayName || email.split('@')[0];
  const cacheKey = `${uid}|${email}|${safeName}`;
  const cached = userSyncCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: safeName,
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: safeName,
        },
      })
      .returning();
    if (userSyncCache.size > 1000) {
      userSyncCache.clear();
    }
    userSyncCache.set(cacheKey, {
      expiresAt: Date.now() + USER_SYNC_CACHE_TTL_MS,
      user: result[0],
    });
    return result[0];
  } catch (error) {
    console.error('Database query failed during user sync:', error);
    throw new Error('Erreur lors de la synchronisation du compte utilisateur.', { cause: error });
  }
}

function isSameOriginMutation(req: Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

async function applySimulationHeaderIfAllowed(req: AuthRequest, realEmp: EffectiveEmployee): Promise<EffectiveEmployee> {
  const simHeader = req.headers['x-simulate-employee-id'];
  if (realEmp.isSuperAdmin && simHeader && typeof simHeader === 'string' && /^\d+$/.test(simHeader)) {
    const simRows = await db.select().from(employees).where(eq(employees.id, Number(simHeader))).limit(1);
    if (simRows.length > 0) {
      const s = simRows[0];
      return {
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
        twoFactorMode: s.twoFactorMode || 'inherit',
        totpEnabled: Boolean(s.totpEnabled),
      };
    }
  }
  return realEmp;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  // 1. Authentification native Administrateur (production autonome Clever Cloud / VPS)
  let nativeRawToken = '';
  let authenticatedViaCookieOnly = false;
  if (bearerToken.startsWith(NATIVE_ADMIN_BEARER_PREFIX)) {
    nativeRawToken = bearerToken.slice(NATIVE_ADMIN_BEARER_PREFIX.length);
  } else if (!bearerToken) {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.erp_admin_session) {
      nativeRawToken = cookies.erp_admin_session;
      authenticatedViaCookieOnly = true;
    }
  }

  if (nativeRawToken) {
    if (authenticatedViaCookieOnly && !isSameOriginMutation(req)) {
      return res.status(403).json({ error: 'Requête refusée : origine non autorisée.' });
    }
      const payload = verifyEmployeeSession(nativeRawToken);
    if (!payload || !payload.email) {
      return res.status(401).json({ error: 'Session administrateur expirée ou invalide. Veuillez vous reconnecter.' });
    }
    const sessionActive = await isTrackedSessionActive(payload.jti);
    if (!sessionActive) {
      return res.status(401).json({ error: 'Votre session a été révoquée à distance par un administrateur. Veuillez vous reconnecter.' });
    }
    try {
      const empRows = payload.empId
        ? await db.select().from(employees).where(eq(employees.id, payload.empId)).limit(1)
        : await db.select().from(employees).where(eq(employees.email, payload.email)).limit(1);
      if (empRows.length === 0) {
        return res.status(401).json({ error: 'Compte administrateur introuvable. Veuillez vous reconnecter.' });
      }
      const e = empRows[0];
      if (!e.isActive) {
        return res.status(403).json({ error: 'Votre compte employé est désactivé. Contactez un administrateur.' });
      }
      const guard = checkEmployeeIpAndSchedule(e, extractClientIp(req));
      if (!guard.allowed) {
        return res.status(403).json({ error: guard.reason || 'Accès restreint.' });
      }
      const displayName = `${e.firstName} ${e.lastName}`.trim() || e.email;
      const dbUser = await getOrCreateUser(`native_emp_${e.id}`, e.email, displayName);
      req.dbUser = dbUser;
      req.authMode = 'native_admin';

      const realEmp: EffectiveEmployee = {
        id: e.id,
        email: e.email,
        name: displayName,
        roleName: e.roleName,
        isSuperAdmin: e.isSuperAdmin,
        isActive: e.isActive,
        permissions: e.isSuperAdmin ? FULL_ADMIN_PERMISSIONS : (e.permissions || {}),
        requireLoginCredentials: false, // Déjà authentifié par email + mot de passe natif
        sessionTimeoutMinutes: e.sessionTimeoutMinutes ?? 480,
        hiddenMenus: e.isSuperAdmin ? [] : (Array.isArray(e.hiddenMenus) ? e.hiddenMenus : []),
        allowAllModules: e.isSuperAdmin ? true : (e.allowAllModules ?? true),
        allowedModuleCodes: Array.isArray(e.allowedModuleCodes) ? e.allowedModuleCodes : [],
        twoFactorMode: e.twoFactorMode || 'inherit',
        totpEnabled: Boolean(e.totpEnabled),
      };
      req.employee = await applySimulationHeaderIfAllowed(req, realEmp);
      return next();
    } catch (err) {
      console.error('Native admin auth error:', err);
      return res.status(401).json({ error: 'Impossible de vérifier la session administrateur.' });
    }
  }

  // 2. Authentification Firebase Google (prévisualisation AI Studio / SSO Google)
  if (!bearerToken) {
    return res.status(401).json({ error: 'Authentification requise : jeton manquant.' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(bearerToken);
    req.user = decodedToken;
    req.authMode = 'firebase';
    const email = decodedToken.email || 'admin@local';
    const displayName = decodedToken.name || email.split('@')[0];
    const dbUser = await getOrCreateUser(decodedToken.uid, email, displayName);
    req.dbUser = dbUser;

    // Resolve employee profile & permissions
    const empRows = await db.select().from(employees).where(eq(employees.email, email)).limit(1);
    let realEmp: EffectiveEmployee;
    if (empRows.length > 0) {
      const e = empRows[0];
      const guard = checkEmployeeIpAndSchedule(e, extractClientIp(req));
      if (!guard.allowed) {
        return res.status(403).json({ error: guard.reason || 'Accès restreint.' });
      }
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
        twoFactorMode: e.twoFactorMode || 'inherit',
        totpEnabled: Boolean(e.totpEnabled),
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

    req.employee = await applySimulationHeaderIfAllowed(req, realEmp);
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

import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import { eq, desc, and, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { companySettings, employees, employeeSessions } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { GlobalTwoFactorPolicyMode, Security2faPolicyConfig } from '../types/erp.ts';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  signTwoFactorChallenge,
  verifyTotpCode,
  verifyTwoFactorChallenge,
} from './totpUtils.ts';

const DEFAULT_2FA_POLICY: Security2faPolicyConfig = {
  mode: 'per_employee',
  issuerName: 'ERP E-Commerce',
  enforceOnEmployeeUnlock: false,
};

const sessionStatusCache = new Map<
  string,
  { active: boolean; expiresAtMs: number; checkedAtMs: number; lastSeenUpdatedAtMs: number }
>();

export function extractClientIp(req: express.Request): string {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = xff || String(req.ip || req.socket?.remoteAddress || '').trim();
  return raw.replace(/^::ffff:/, '');
}

export function parseDeviceLabel(uaRaw: string): string {
  const ua = uaRaw || '';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Navigateur';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('iPhone') || ua.includes('iPad')
      ? 'iOS'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('Mac OS')
          ? 'macOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Appareil';
  return `${browser} · ${os}`;
}

export async function getSecurity2faPolicy(): Promise<Security2faPolicyConfig> {
  try {
    const [comp] = await db
      .select({ ws: companySettings.workspaceModulesConfig, name: companySettings.companyName })
      .from(companySettings)
      .limit(1);
    const saved = ((comp?.ws as Record<string, any> | undefined)?._security2faPolicy || {}) as Partial<Security2faPolicyConfig>;
    const validModes: GlobalTwoFactorPolicyMode[] = [
      'disabled',
      'super_admin_only',
      'sensitive_roles',
      'all_employees',
      'per_employee',
    ];
    return {
      mode: validModes.includes(saved.mode as GlobalTwoFactorPolicyMode)
        ? (saved.mode as GlobalTwoFactorPolicyMode)
        : DEFAULT_2FA_POLICY.mode,
      issuerName: String(saved.issuerName || comp?.name || DEFAULT_2FA_POLICY.issuerName).trim().slice(0, 60),
      enforceOnEmployeeUnlock: Boolean(saved.enforceOnEmployeeUnlock),
    };
  } catch {
    return { ...DEFAULT_2FA_POLICY };
  }
}

export function resolveEmployeeTwoFactorNeed(
  emp: {
    isSuperAdmin?: boolean;
    twoFactorMode?: string | null;
    totpEnabled?: boolean | null;
    permissions?: Record<string, any> | null;
  },
  policy: Security2faPolicyConfig
): { requiredOnLogin: boolean; promptIfEnrolled: boolean } {
  if (policy.mode === 'disabled') {
    return { requiredOnLogin: false, promptIfEnrolled: false };
  }
  const empMode = String(emp.twoFactorMode || 'inherit');
  if (empMode === 'disabled') {
    return { requiredOnLogin: false, promptIfEnrolled: false };
  }
  const hasSensitivePerms = Boolean(
    emp.isSuperAdmin ||
      emp.permissions?.accounting?.write ||
      emp.permissions?.settings?.write ||
      emp.permissions?.settings?.delete
  );

  let requiredOnLogin = false;
  if (empMode === 'required') {
    requiredOnLogin = true;
  } else if (empMode === 'optional') {
    requiredOnLogin = false;
  } else {
    // inherit global policy
    if (policy.mode === 'all_employees') requiredOnLogin = true;
    else if (policy.mode === 'super_admin_only') requiredOnLogin = Boolean(emp.isSuperAdmin);
    else if (policy.mode === 'sensitive_roles') requiredOnLogin = hasSensitivePerms;
    else requiredOnLogin = false;
  }

  const promptIfEnrolled = Boolean(emp.totpEnabled) || requiredOnLogin;
  return { requiredOnLogin, promptIfEnrolled };
}

export function checkEmployeeIpAndSchedule(
  emp: {
    allowedIps?: string | null;
    allowedHours?: { enabled?: boolean; start?: string; end?: string; weekdaysOnly?: boolean } | null;
  },
  clientIp: string
): { allowed: boolean; reason?: string } {
  const allowedIpsRaw = String(emp.allowedIps || '').trim();
  if (allowedIpsRaw) {
    const patterns = allowedIpsRaw
      .split(/[\n,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (patterns.length > 0 && clientIp) {
      const matched = patterns.some((pat) => {
        if (pat === clientIp) return true;
        if (pat.endsWith('*') && clientIp.startsWith(pat.slice(0, -1))) return true;
        if (pat.endsWith('.') && clientIp.startsWith(pat)) return true;
        if (pat.endsWith('/24')) {
          const prefix = pat.replace('/24', '').split('.').slice(0, 3).join('.') + '.';
          return clientIp.startsWith(prefix);
        }
        return false;
      });
      if (!matched) {
        return {
          allowed: false,
          reason: `Accès refusé depuis l’adresse IP ${clientIp} (liste blanche IP active sur ce compte).`,
        };
      }
    }
  }

  const sched = emp.allowedHours;
  if (sched && sched.enabled) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const wk = parts.find((p) => p.type === 'weekday')?.value || '';
      const hh = parts.find((p) => p.type === 'hour')?.value || '12';
      const mm = parts.find((p) => p.type === 'minute')?.value || '00';
      if (sched.weekdaysOnly && (wk === 'Sat' || wk === 'Sun')) {
        return {
          allowed: false,
          reason: 'Accès bloqué le week-end selon la plage horaire de cet employé.',
        };
      }
      const curMin = Number(hh) * 60 + Number(mm);
      const [sh, sm] = String(sched.start || '07:00').split(':').map(Number);
      const [eh, em] = String(sched.end || '21:00').split(':').map(Number);
      const startMin = (sh || 0) * 60 + (sm || 0);
      const endMin = (eh || 23) * 60 + (em || 59);
      if (curMin < startMin || curMin > endMin) {
        return {
          allowed: false,
          reason: `Accès autorisé uniquement entre ${sched.start || '07:00'} et ${sched.end || '21:00'} (heure Paris).`,
        };
      }
    } catch {
      // ignore timezone formatting edge case
    }
  }

  return { allowed: true };
}

export async function recordTrackedEmployeeSession(params: {
  employeeId: number | null;
  employeeEmail: string;
  employeeName: string;
  roleName: string;
  authMode: 'native_admin' | 'employee_lock' | 'firebase';
  ipAddress: string;
  userAgent: string;
  twoFactorVerified: boolean;
  expiresAtMs: number;
}): Promise<string> {
  const jti = crypto.randomUUID();
  try {
    await db.insert(employeeSessions).values({
      jti,
      employeeId: params.employeeId,
      employeeEmail: params.employeeEmail,
      employeeName: params.employeeName,
      roleName: params.roleName,
      authMode: params.authMode,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent.slice(0, 300),
      deviceLabel: parseDeviceLabel(params.userAgent),
      twoFactorVerified: params.twoFactorVerified,
      expiresAt: new Date(params.expiresAtMs),
    });
    sessionStatusCache.set(jti, {
      active: true,
      expiresAtMs: params.expiresAtMs,
      checkedAtMs: Date.now(),
      lastSeenUpdatedAtMs: Date.now(),
    });
    if (sessionStatusCache.size > 2000) {
      sessionStatusCache.clear();
    }
  } catch (err) {
    console.warn('recordTrackedEmployeeSession error:', err);
  }
  return jti;
}

export async function isTrackedSessionActive(jti?: string): Promise<boolean> {
  if (!jti) return true; // Backwards-compatible for short tokens without jti
  const now = Date.now();
  const cached = sessionStatusCache.get(jti);
  if (cached) {
    if (!cached.active || cached.expiresAtMs < now) return false;
    if (now - cached.checkedAtMs < 15_000) {
      if (now - cached.lastSeenUpdatedAtMs > 60_000) {
        cached.lastSeenUpdatedAtMs = now;
        void db
          .update(employeeSessions)
          .set({ lastSeenAt: new Date() })
          .where(eq(employeeSessions.jti, jti))
          .catch(() => {});
      }
      return true;
    }
  }
  try {
    const [row] = await db
      .select({
        revokedAt: employeeSessions.revokedAt,
        expiresAt: employeeSessions.expiresAt,
      })
      .from(employeeSessions)
      .where(eq(employeeSessions.jti, jti))
      .limit(1);
    if (!row) return true; // Allow if DB row was manually cleaned while token valid
    const expMs = new Date(row.expiresAt).getTime();
    const active = !row.revokedAt && expMs > now;
    sessionStatusCache.set(jti, {
      active,
      expiresAtMs: expMs,
      checkedAtMs: now,
      lastSeenUpdatedAtMs: now,
    });
    return active;
  } catch {
    return true;
  }
}

export function invalidateCachedSessionJti(jti: string) {
  const cached = sessionStatusCache.get(jti);
  if (cached) {
    cached.active = false;
    cached.checkedAtMs = Date.now();
  } else {
    sessionStatusCache.set(jti, {
      active: false,
      expiresAtMs: 0,
      checkedAtMs: Date.now(),
      lastSeenUpdatedAtMs: 0,
    });
  }
}

export function createSecurityAdminRouter(
  enforcePermission: (req: AuthRequest, res: express.Response, mod: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  router.get('/settings/security-policy', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const policy = await getSecurity2faPolicy();
      const activeSessionsCountRes = await db
        .select({ c: sql<number>`count(*)::int` })
        .from(employeeSessions)
        .where(and(isNull(employeeSessions.revokedAt), sql`${employeeSessions.expiresAt} > now()`));
      res.json({
        policy,
        activeSessionsCount: Number(activeSessionsCountRes[0]?.c || 0),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lecture politique de sécurité.' });
    }
  });

  router.put('/settings/security-policy', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    if (!req.employee?.isSuperAdmin) {
      return res.status(403).json({
        error: 'Seul un Super Administrateur peut modifier la politique globale 2FA.',
      });
    }
    const s = z
      .object({
        mode: z.enum(['disabled', 'super_admin_only', 'sensitive_roles', 'all_employees', 'per_employee']),
        issuerName: z.string().min(2).max(60),
        enforceOnEmployeeUnlock: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Politique 2FA invalide.' });

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const ws = { ...(comp.workspaceModulesConfig || {}), _security2faPolicy: s.data };
      await db
        .update(companySettings)
        .set({ workspaceModulesConfig: ws, updatedAt: new Date() })
        .where(eq(companySettings.id, comp.id));
      await logEmployeeAction(
        req,
        'update',
        'security_policy',
        `Politique 2FA globale mise à jour : mode=${s.data.mode}`
      );
      res.json({ ok: true, policy: s.data });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde politique 2FA.' });
    }
  });

  // Initier configuration TOTP pour un employé (retourne QR URI + clé Base32 + jeton de confirmation signé)
  router.post('/settings/employees/:id/totp-setup', async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID employé invalide.' });
    const isSelf = req.employee?.id === id;
    if (!isSelf && !enforcePermission(req, res, 'settings', 'write')) return;

    try {
      const [emp] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
      if (!emp) return res.status(404).json({ error: 'Employé introuvable.' });
      if (emp.isSuperAdmin && !req.employee?.isSuperAdmin && !isSelf) {
        return res.status(403).json({ error: 'Droits Super Administrateur requis.' });
      }
      const policy = await getSecurity2faPolicy();
      const secret = generateTotpSecret(20);
      const otpauthUri = buildOtpAuthUri({
        secret,
        accountEmail: emp.email,
        issuer: policy.issuerName,
      });
      const setupToken = signTwoFactorChallenge({
        empId: emp.id,
        email: emp.email,
        mode: 'enroll',
        tempSecretEnc: encryptTotpSecret(secret),
        exp: Date.now() + 10 * 60_000,
      });
      res.json({
        setupToken,
        secret,
        otpauthUri,
        issuerName: policy.issuerName,
        email: emp.email,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur génération clé 2FA TOTP.' });
    }
  });

  // Confirmer et activer le TOTP avec le 1er code à 6 chiffres scanné
  router.post('/settings/employees/:id/totp-verify', async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID employé invalide.' });
    const isSelf = req.employee?.id === id;
    if (!isSelf && !enforcePermission(req, res, 'settings', 'write')) return;

    const s = z
      .object({
        setupToken: z.string().min(10),
        code: z.string().min(6).max(12),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Code à 6 chiffres ou jeton manquant.' });

    try {
      const challenge = verifyTwoFactorChallenge(s.data.setupToken);
      if (!challenge || challenge.mode !== 'enroll' || challenge.empId !== id || !challenge.tempSecretEnc) {
        return res.status(400).json({ error: 'Jeton de configuration expiré. Relancez la génération du QR Code.' });
      }
      const plainSecret = decryptTotpSecret(challenge.tempSecretEnc);
      if (!plainSecret || !verifyTotpCode(plainSecret, s.data.code, 1)) {
        return res.status(400).json({ error: 'Code TOTP à 6 chiffres invalide. Vérifiez l’heure de votre téléphone.' });
      }
      const { plain, hashes } = generateRecoveryCodes(8);
      await db
        .update(employees)
        .set({
          totpEnabled: true,
          totpSecretEnc: challenge.tempSecretEnc,
          totpRecoveryHashes: hashes,
          updatedAt: new Date(),
        })
        .where(eq(employees.id, id));
      await logEmployeeAction(req, 'update', 'employee_2fa', `2FA TOTP activé pour employé #${id}`);
      res.json({
        ok: true,
        totpEnabled: true,
        recoveryCodes: plain,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur activation 2FA.' });
    }
  });

  // Désactiver ou réinitialiser le 2FA d'un employé
  router.post('/settings/employees/:id/totp-disable', async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID employé invalide.' });
    if (!enforcePermission(req, res, 'settings', 'write')) return;

    try {
      const [emp] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
      if (!emp) return res.status(404).json({ error: 'Employé introuvable.' });
      if (emp.isSuperAdmin && !req.employee?.isSuperAdmin) {
        return res.status(403).json({ error: 'Seul un Super Administrateur peut réinitialiser la 2FA d’un Super Administrateur.' });
      }
      await db
        .update(employees)
        .set({
          totpEnabled: false,
          totpSecretEnc: '',
          totpRecoveryHashes: [],
          updatedAt: new Date(),
        })
        .where(eq(employees.id, id));
      await logEmployeeAction(req, 'update', 'employee_2fa', `2FA TOTP réinitialisé pour ${emp.email}`);
      res.json({ ok: true, totpEnabled: false });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur désactivation 2FA.' });
    }
  });

  // Lister les sessions actives & récentes
  router.get('/settings/sessions', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const rows = await db
        .select()
        .from(employeeSessions)
        .orderBy(desc(employeeSessions.lastSeenAt))
        .limit(120);
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lecture des sessions actives.' });
    }
  });

  // Révoquer une session précise à distance
  router.post('/settings/sessions/:jti/revoke', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const jti = String(req.params.jti || '').trim();
    if (!jti) return res.status(400).json({ error: 'Session invalide.' });
    try {
      const actor = req.employee?.name || req.employee?.email || 'Admin';
      const [updated] = await db
        .update(employeeSessions)
        .set({ revokedAt: new Date(), revokedBy: actor })
        .where(eq(employeeSessions.jti, jti))
        .returning();
      invalidateCachedSessionJti(jti);
      await logEmployeeAction(
        req,
        'revoke_session',
        'employee_session',
        `Session révoquée à distance (${updated?.employeeEmail || jti})`
      );
      res.json({ ok: true, session: updated || null });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur révocation de session.' });
    }
  });

  // Révoquer toutes les sessions d'un employé (déconnexion forcée immédiate)
  router.post('/settings/employees/:id/revoke-sessions', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const actor = req.employee?.name || req.employee?.email || 'Admin';
      const revokedRows = await db
        .update(employeeSessions)
        .set({ revokedAt: new Date(), revokedBy: actor })
        .where(and(eq(employeeSessions.employeeId, id), isNull(employeeSessions.revokedAt)))
        .returning({ jti: employeeSessions.jti, employeeEmail: employeeSessions.employeeEmail });
      for (const r of revokedRows) {
        invalidateCachedSessionJti(r.jti);
      }
      await logEmployeeAction(
        req,
        'revoke_all_sessions',
        'employee_session',
        `Toutes les sessions révoquées (${revokedRows.length}) pour employé #${id}`
      );
      res.json({ ok: true, revokedCount: revokedRows.length });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur révocation sessions employé.' });
    }
  });

  return router;
}

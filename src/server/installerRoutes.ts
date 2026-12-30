import express from 'express';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, getDatabaseConnectionSummary } from '../db/index.ts';
import { companySettings, employees } from '../db/schema.ts';
import {
  isProductionInstallerPending,
  runProductionInstallation,
  isCleanProductionHost,
} from './seed.ts';
import {
  hashPassword,
  verifyPassword,
  signEmployeeSession,
  verifyEmployeeSession,
  parseCookies,
  buildAdminCookieHeader,
  sanitizeEmployeeRow,
} from './passwordUtils.ts';
import { getPublicS3Status, testS3StorageConnection } from './s3Storage.ts';
import { NATIVE_ADMIN_BEARER_PREFIX } from '../middleware/auth.ts';
import {
  countPublicBaseTables,
  getLastMigrationError,
  runProductionMigrations,
} from '../db/migrateProduction.ts';
import { employeeSessions } from '../db/schema.ts';
import {
  checkEmployeeIpAndSchedule,
  extractClientIp,
  getSecurity2faPolicy,
  invalidateCachedSessionJti,
  isTrackedSessionActive,
  recordTrackedEmployeeSession,
  resolveEmployeeTwoFactorNeed,
} from './securityRoutes.ts';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  signTwoFactorChallenge,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
  verifyTwoFactorChallenge,
} from './totpUtils.ts';

// Anti-brute-force léger en mémoire sur /api/auth/admin-login
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function clearLoginRateLimit(key: string) {
  loginAttempts.delete(key);
}

const installCompleteSchema = z.object({
  adminFirstName: z.string().trim().min(1, 'Prénom administrateur requis').max(80),
  adminLastName: z.string().trim().min(1, 'Nom administrateur requis').max(80),
  adminEmail: z.string().trim().email('Adresse email administrateur invalide').max(180),
  adminPassword: z
    .string()
    .min(10, 'Le mot de passe doit contenir au moins 10 caractères.')
    .max(128),
  companyName: z.string().trim().min(2, 'Raison sociale requise').max(160),
  tradeName: z.string().trim().min(2, 'Nom commercial de la boutique requis').max(160),
  email: z.string().trim().email('Email de contact boutique invalide').max(180),
  phone: z.string().trim().max(40).optional().default(''),
  siret: z.string().trim().max(40).optional().default(''),
  vatNumber: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  postalCode: z.string().trim().max(20).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  countryIso: z.string().trim().min(2).max(3).optional().default('FR'),
  website: z.string().trim().max(200).optional().default(''),
  currency: z.string().trim().min(3).max(3).optional().default('EUR'),
  includeSampleData: z.boolean().optional().default(false),
});

const adminLoginSchema = z.object({
  email: z.string().trim().email('Adresse email invalide').optional(),
  password: z.string().max(128).optional(),
  challengeToken: z.string().min(10).optional(),
  totpCode: z.string().max(24).optional(),
  recoveryCode: z.string().max(24).optional(),
});

let installInFlight = false;

export function createPublicPlatformRouter() {
  const r = express.Router();

  // 1. Health check public (Clever Cloud / monitoring)
  r.get('/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      const needsInstall = await isProductionInstallerPending();
      res.json({
        ok: true,
        db: 'connected',
        dbInfo: getDatabaseConnectionSummary(),
        storage: getPublicS3Status(),
        needsInstall,
        nodeVersion: process.version,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(503).json({
        ok: false,
        db: 'error',
        error: err?.message || 'Base PostgreSQL inaccessible',
      });
    }
  });

  // 2. État de l'installation (public, sans secrets)
  r.get('/install/status', async (_req, res) => {
    try {
      let dbConnected = false;
      let tableCount = 0;
      let dbError: string | null = null;
      try {
        tableCount = await countPublicBaseTables();
        dbConnected = true;
      } catch (e: any) {
        dbError = e?.message || 'Connexion PostgreSQL impossible';
      }

      const needsInstall = dbConnected
        ? tableCount < 50 && isCleanProductionHost()
          ? true
          : await isProductionInstallerPending()
        : isCleanProductionHost();
      let installedAt: string | null = null;
      if (dbConnected && !needsInstall) {
        try {
          const compRows = await db.select({ ws: companySettings.workspaceModulesConfig }).from(companySettings).limit(1);
          installedAt = (compRows[0]?.ws as any)?._installation?.installedAt || null;
        } catch {
          // ignore
        }
      }

      res.json({
        needsInstall,
        installed: !needsInstall,
        installedAt,
        isProductionHost: isCleanProductionHost(),
        db: {
          connected: dbConnected,
          tableCount,
          error: dbError,
          migrationError: getLastMigrationError(),
          ...getDatabaseConnectionSummary(),
        },
        storage: getPublicS3Status(),
        nodeVersion: process.version,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur vérification statut installation' });
    }
  });

  // 2b. Initialisation / création des 88 tables PostgreSQL en 1 clic pendant l'installation uniquement (verrouillé après installation)
  r.post('/install/init-db', async (_req, res) => {
    try {
      if (!isCleanProductionHost()) {
        return res.status(403).json({
          ok: false,
          error: 'Cette action est réservée au serveur de production externe.',
        });
      }
      const pending = await isProductionInstallerPending();
      if (!pending) {
        return res.status(403).json({
          ok: false,
          error: 'Installation déjà finalisée et verrouillée.',
        });
      }
      const result = await runProductionMigrations();
      return res.status(result.ok ? 200 : 500).json(result);
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        message: err?.message || 'Erreur lors de la création des tables PostgreSQL.',
        error: err?.message || 'Erreur lors de la création des tables PostgreSQL.',
      });
    }
  });

  // 3. Test Cellar S3 pendant l'assistant d'installation uniquement (verrouillé après installation)
  r.post('/install/test-storage', async (_req, res) => {
    try {
      const pending = await isProductionInstallerPending();
      if (!pending) {
        return res.status(403).json({ error: 'Installation déjà finalisée. Utilisez l’espace Administration.' });
      }
      const result = await testS3StorageConnection();
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({
        ok: false,
        message: err?.message || 'Impossible de joindre le stockage S3 Cellar.',
      });
    }
  });

  // 4. Finalisation atomique et unique de l'installation production
  r.post('/install/complete', async (req, res) => {
    try {
      const pending = await isProductionInstallerPending();
      if (!pending) {
        return res.status(409).json({
          error: 'Le logiciel est déjà installé et verrouillé. Connectez-vous avec votre compte Super Administrateur.',
        });
      }
      if (installInFlight) {
        return res.status(409).json({ error: 'Installation déjà en cours, veuillez patienter quelques secondes.' });
      }

      const parsed = installCompleteSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return res.status(400).json({
          error: firstIssue?.message || 'Données d’installation invalides.',
          details: parsed.error.flatten(),
        });
      }

      const d = parsed.data;
      const hasUpper = /[A-Z]/.test(d.adminPassword);
      const hasLower = /[a-z]/.test(d.adminPassword);
      const hasDigit = /\d/.test(d.adminPassword);
      if (!hasUpper || !hasLower || !hasDigit) {
        return res.status(400).json({
          error: 'Le mot de passe administrateur doit contenir au moins 1 majuscule, 1 minuscule et 1 chiffre.',
        });
      }

      installInFlight = true;
      try {
        const passwordHash = hashPassword(d.adminPassword);
        await runProductionInstallation({
          companyName: d.companyName,
          tradeName: d.tradeName,
          email: d.email,
          phone: d.phone,
          siret: d.siret,
          vatNumber: d.vatNumber,
          address: d.address,
          postalCode: d.postalCode,
          city: d.city,
          countryIso: d.countryIso,
          website: d.website,
          currency: d.currency,
          adminFirstName: d.adminFirstName,
          adminLastName: d.adminLastName,
          adminEmail: d.adminEmail,
          adminPasswordHash: passwordHash,
          includeSampleData: d.includeSampleData,
        });

        const [createdAdmin] = await db
          .select()
          .from(employees)
          .where(eq(employees.email, d.adminEmail.trim().toLowerCase()))
          .limit(1);

        if (!createdAdmin) {
          throw new Error('Compte Super Administrateur introuvable après installation.');
        }

        const timeoutSec = 8 * 60 * 60;
        const exp = Date.now() + timeoutSec * 1000;
        const rawToken = signEmployeeSession({
          empId: createdAdmin.id,
          email: createdAdmin.email,
          exp,
        });

        res.setHeader('Set-Cookie', buildAdminCookieHeader(rawToken, timeoutSec));
        return res.json({
          ok: true,
          token: `${NATIVE_ADMIN_BEARER_PREFIX}${rawToken}`,
          expiresAt: exp,
          employee: sanitizeEmployeeRow(createdAdmin),
        });
      } finally {
        installInFlight = false;
      }
    } catch (err: any) {
      console.error('Production installation error:', err);
      return res.status(500).json({
        error: err?.message || 'Erreur lors de la finalisation de l’installation.',
      });
    }
  });

  // 5. Connexion Administrateur native (Email + Mot de passe haché scrypt + 2FA TOTP optionnelle/obligatoire)
  r.post('/auth/admin-login', async (req, res) => {
    try {
      const parsed = adminLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Identifiants invalides.' });
      }
      const clientIp = extractClientIp(req);
      let emp: typeof employees.$inferSelect | null = null;
      let challengePayload: ReturnType<typeof verifyTwoFactorChallenge> = null;
      let rateKey = clientIp;

      if (parsed.data.challengeToken) {
        challengePayload = verifyTwoFactorChallenge(parsed.data.challengeToken);
        if (!challengePayload) {
          return res.status(401).json({ error: 'Jeton 2FA expiré. Veuillez saisir de nouveau vos identifiants.' });
        }
        rateKey = `${clientIp}:${challengePayload.email.toLowerCase()}`;
        if (!checkLoginRateLimit(rateKey)) {
          return res.status(429).json({
            error: 'Trop de tentatives 2FA. Veuillez patienter 15 minutes avant de réessayer.',
          });
        }
        const rows = await db
          .select()
          .from(employees)
          .where(eq(employees.id, challengePayload.empId))
          .limit(1);
        emp = rows[0] || null;
        if (!emp || !emp.isActive) {
          return res.status(401).json({ error: 'Compte introuvable ou désactivé.' });
        }
      } else {
        const email = (parsed.data.email || '').trim().toLowerCase();
        const password = parsed.data.password || '';
        if (!email || !password) {
          return res.status(400).json({ error: 'Email et mot de passe requis.' });
        }
        rateKey = `${clientIp}:${email}`;
        if (!checkLoginRateLimit(rateKey)) {
          return res.status(429).json({
            error: 'Trop de tentatives de connexion. Veuillez patienter 15 minutes avant de réessayer.',
          });
        }
        const rows = await db
          .select()
          .from(employees)
          .where(sql`LOWER(${employees.email}) = ${email}`)
          .limit(1);

        if (rows.length === 0) {
          return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
        }
        emp = rows[0];
        if (!emp.isActive) {
          return res.status(403).json({ error: 'Ce compte administrateur est désactivé.' });
        }
        if (!emp.passwordHash || !verifyPassword(password, emp.passwordHash)) {
          return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
        }
      }

      const guard = checkEmployeeIpAndSchedule(emp, clientIp);
      if (!guard.allowed) {
        return res.status(403).json({ error: guard.reason || 'Accès restreint pour ce compte.' });
      }

      const policy = await getSecurity2faPolicy();
      const twoFactorNeed = resolveEmployeeTwoFactorNeed(emp, policy);
      let twoFactorVerified = false;
      let issuedRecoveryCodes: string[] | undefined;

      if (twoFactorNeed.promptIfEnrolled) {
        if (emp.totpEnabled && emp.totpSecretEnc) {
          const codeInput = (parsed.data.totpCode || '').trim();
          const recoveryInput = (parsed.data.recoveryCode || '').trim();
          if (codeInput) {
            const secret = decryptTotpSecret(emp.totpSecretEnc);
            if (!secret || !verifyTotpCode(secret, codeInput, 1)) {
              return res.status(401).json({ error: 'Code d’authentification à 6 chiffres invalide.' });
            }
            twoFactorVerified = true;
          } else if (recoveryInput) {
            const check = verifyAndConsumeRecoveryCode(recoveryInput, emp.totpRecoveryHashes || []);
            if (!check.valid) {
              return res.status(401).json({ error: 'Code de secours invalide ou déjà utilisé.' });
            }
            await db
              .update(employees)
              .set({ totpRecoveryHashes: check.remainingHashes, updatedAt: new Date() })
              .where(eq(employees.id, emp.id));
            twoFactorVerified = true;
          } else {
            const challengeToken = signTwoFactorChallenge({
              empId: emp.id,
              email: emp.email,
              mode: 'verify',
              exp: Date.now() + 5 * 60_000,
            });
            return res.json({
              ok: false,
              requires2fa: true,
              enrollmentRequired: false,
              challengeToken,
              employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
            });
          }
        } else if (twoFactorNeed.requiredOnLogin) {
          if (challengePayload?.mode === 'enroll' && challengePayload.tempSecretEnc && parsed.data.totpCode) {
            const plainSecret = decryptTotpSecret(challengePayload.tempSecretEnc);
            if (!plainSecret || !verifyTotpCode(plainSecret, parsed.data.totpCode, 1)) {
              return res.status(401).json({ error: 'Code à 6 chiffres invalide. Vérifiez votre application Authenticator.' });
            }
            const { plain, hashes } = generateRecoveryCodes(8);
            issuedRecoveryCodes = plain;
            await db
              .update(employees)
              .set({
                totpEnabled: true,
                totpSecretEnc: challengePayload.tempSecretEnc,
                totpRecoveryHashes: hashes,
                updatedAt: new Date(),
              })
              .where(eq(employees.id, emp.id));
            emp = { ...emp, totpEnabled: true };
            twoFactorVerified = true;
          } else {
            const secret = generateTotpSecret(20);
            const otpauthUri = buildOtpAuthUri({
              secret,
              accountEmail: emp.email,
              issuer: policy.issuerName,
            });
            const challengeToken = signTwoFactorChallenge({
              empId: emp.id,
              email: emp.email,
              mode: 'enroll',
              tempSecretEnc: encryptTotpSecret(secret),
              exp: Date.now() + 10 * 60_000,
            });
            return res.json({
              ok: false,
              requires2fa: true,
              enrollmentRequired: true,
              challengeToken,
              secret,
              otpauthUri,
              issuerName: policy.issuerName,
              employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
            });
          }
        }
      }

      clearLoginRateLimit(rateKey);
      const timeoutMin = Math.max(15, Math.min(43200, emp.sessionTimeoutMinutes || 480));
      const timeoutSec = timeoutMin * 60;
      const exp = Date.now() + timeoutSec * 1000;
      const jti = await recordTrackedEmployeeSession({
        employeeId: emp.id,
        employeeEmail: emp.email,
        employeeName: `${emp.firstName} ${emp.lastName}`.trim() || emp.email,
        roleName: emp.roleName,
        authMode: 'native_admin',
        ipAddress: clientIp,
        userAgent: String(req.headers['user-agent'] || ''),
        twoFactorVerified,
        expiresAtMs: exp,
      });
      const rawToken = signEmployeeSession({
        empId: emp.id,
        email: emp.email,
        exp,
        jti,
      });

      res.setHeader('Set-Cookie', buildAdminCookieHeader(rawToken, timeoutSec));
      return res.json({
        ok: true,
        token: `${NATIVE_ADMIN_BEARER_PREFIX}${rawToken}`,
        expiresAt: exp,
        employee: sanitizeEmployeeRow(emp),
        ...(issuedRecoveryCodes ? { recoveryCodes: issuedRecoveryCodes } : {}),
      });
    } catch (err: any) {
      console.error('Native admin login error:', err);
      return res.status(500).json({ error: 'Erreur lors de la connexion administrateur.' });
    }
  });

  // 6. Vérification / restauration de session administrateur native au rechargement de page
  r.get('/auth/admin-me', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      let rawToken = '';
      if (authHeader && authHeader.startsWith(`Bearer ${NATIVE_ADMIN_BEARER_PREFIX}`)) {
        rawToken = authHeader.slice(`Bearer ${NATIVE_ADMIN_BEARER_PREFIX}`.length).trim();
      } else {
        const cookies = parseCookies(req.headers.cookie);
        if (cookies.erp_admin_session) {
          rawToken = cookies.erp_admin_session;
        }
      }
      if (!rawToken) {
        return res.json({ authenticated: false, employee: null, token: null });
      }
      const payload = verifyEmployeeSession(rawToken);
      if (!payload || !payload.email) {
        return res.json({ authenticated: false, employee: null, token: null });
      }
      if (!(await isTrackedSessionActive(payload.jti))) {
        return res.json({ authenticated: false, employee: null, token: null });
      }
      const empRows = payload.empId
        ? await db.select().from(employees).where(eq(employees.id, payload.empId)).limit(1)
        : await db.select().from(employees).where(eq(employees.email, payload.email)).limit(1);
      if (empRows.length === 0 || !empRows[0].isActive) {
        return res.json({ authenticated: false, employee: null, token: null });
      }
      const guard = checkEmployeeIpAndSchedule(empRows[0], extractClientIp(req));
      if (!guard.allowed) {
        return res.json({ authenticated: false, employee: null, token: null });
      }
      return res.json({
        authenticated: true,
        token: `${NATIVE_ADMIN_BEARER_PREFIX}${rawToken}`,
        expiresAt: payload.exp,
        employee: sanitizeEmployeeRow(empRows[0]),
      });
    } catch {
      return res.json({ authenticated: false, employee: null, token: null });
    }
  });

  // 7. Déconnexion administrateur native
  r.post('/auth/admin-logout', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const authHeader = req.headers.authorization || '';
      const rawToken = authHeader.startsWith(`Bearer ${NATIVE_ADMIN_BEARER_PREFIX}`)
        ? authHeader.slice(`Bearer ${NATIVE_ADMIN_BEARER_PREFIX}`.length).trim()
        : cookies.erp_admin_session || '';
      const payload = verifyEmployeeSession(rawToken);
      if (payload?.jti) {
        await db
          .update(employeeSessions)
          .set({ revokedAt: new Date(), revokedBy: 'Déconnexion utilisateur' })
          .where(eq(employeeSessions.jti, payload.jti))
          .catch(() => {});
        invalidateCachedSessionJti(payload.jti);
      }
    } catch {
      // ignore cleanup error
    }
    res.setHeader('Set-Cookie', buildAdminCookieHeader('', 0));
    res.json({ ok: true });
  });

  return r;
}

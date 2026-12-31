import { Router, type Response } from 'express';
import { and, count, eq, gte, lt, lte, max, min, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  accountingExportLogs,
  aiUsageLogs,
  companySettings,
  cronExecutionLogs,
  employeeLogs,
  externalScrapeLogs,
  moduleLogs,
  modules,
  seoAuditLogs,
  visitorActivityLogs,
  visitorSessions,
  webhookIdempotencyEvents,
} from '../db/schema.ts';
import { hasPermission, type AuthRequest } from '../middleware/auth.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import { clearSecurityEventsBuffer, getSecurityEventsSummary } from './adminModulesRoutes.ts';

export type LogSectionId =
  | 'employee_logs'
  | 'module_logs'
  | 'external_scrape_logs'
  | 'cron_execution_logs'
  | 'accounting_export_logs'
  | 'seo_audit_logs'
  | 'ai_usage_logs'
  | 'visitor_activity_logs'
  | 'visitor_sessions'
  | 'webhook_idempotency_events'
  | 'email_logs'
  | 'system_update_logs'
  | 'security_events';

export const ALL_LOG_SECTION_IDS: LogSectionId[] = [
  'employee_logs',
  'module_logs',
  'external_scrape_logs',
  'cron_execution_logs',
  'accounting_export_logs',
  'seo_audit_logs',
  'ai_usage_logs',
  'visitor_activity_logs',
  'visitor_sessions',
  'webhook_idempotency_events',
  'email_logs',
  'system_update_logs',
  'security_events',
];

const purgeRequestSchema = z.object({
  sections: z.union([
    z.literal('all'),
    z.array(z.enum(ALL_LOG_SECTION_IDS as [LogSectionId, ...LogSectionId[]])).min(1),
  ]),
  moduleCode: z.string().trim().max(120).optional(),
  mode: z.enum(['all', 'older_than_days', 'date_range']),
  olderThanDays: z.number().min(0).max(3650).optional(),
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
});

interface ParsedPurgeFilter {
  mode: 'all' | 'older_than_days' | 'date_range';
  olderThanDays?: number;
  cutoffDate?: Date;
  startDate?: Date;
  endDate?: Date;
}

function parsePurgeFilter(input: z.infer<typeof purgeRequestSchema>): { ok: true; filter: ParsedPurgeFilter } | { ok: false; error: string } {
  if (input.mode === 'all') {
    return { ok: true, filter: { mode: 'all' } };
  }
  if (input.mode === 'older_than_days') {
    const days = Number(input.olderThanDays ?? 0);
    if (!Number.isFinite(days) || days < 0) {
      return { ok: false, error: 'Nombre de jours invalide pour la purge.' };
    }
    if (days === 0) {
      return { ok: true, filter: { mode: 'all' } };
    }
    const cutoffDate = new Date(Date.now() - days * 86400_000);
    return { ok: true, filter: { mode: 'older_than_days', olderThanDays: days, cutoffDate } };
  }

  // date_range
  const startRaw = (input.startDate || '').trim();
  const endRaw = (input.endDate || '').trim();
  if (!startRaw && !endRaw) {
    return { ok: false, error: 'Veuillez sélectionner au moins une date de début ou de fin.' };
  }

  const parseDayBound = (val: string, boundary: 'start' | 'end'): Date | null => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const iso = boundary === 'start' ? `${val}T00:00:00.000Z` : `${val}T23:59:59.999Z`;
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const startDate = startRaw ? parseDayBound(startRaw, 'start') : undefined;
  const endDate = endRaw ? parseDayBound(endRaw, 'end') : undefined;
  if ((startRaw && !startDate) || (endRaw && !endDate)) {
    return { ok: false, error: 'Format de date invalide pour la plage personnalisée.' };
  }
  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    return { ok: false, error: 'La date de début doit être antérieure ou égale à la date de fin.' };
  }
  return {
    ok: true,
    filter: {
      mode: 'date_range',
      startDate: startDate ?? undefined,
      endDate: endDate ?? undefined,
    },
  };
}

function buildSqlDateCondition(col: any, filter: ParsedPurgeFilter): SQL | undefined {
  if (filter.mode === 'all') return undefined;
  if (filter.mode === 'older_than_days' && filter.cutoffDate) {
    return lt(col, filter.cutoffDate);
  }
  if (filter.mode === 'date_range') {
    const conds: SQL[] = [];
    if (filter.startDate) conds.push(gte(col, filter.startDate));
    if (filter.endDate) conds.push(lte(col, filter.endDate));
    if (conds.length === 1) return conds[0];
    if (conds.length > 1) return and(...conds);
  }
  return undefined;
}

function shouldKeepJsonTimestamp(tsValue: unknown, filter: ParsedPurgeFilter): boolean {
  if (filter.mode === 'all') return false;
  const ms = typeof tsValue === 'string' || typeof tsValue === 'number' ? new Date(tsValue).getTime() : NaN;
  if (!Number.isFinite(ms)) {
    return false;
  }
  if (filter.mode === 'older_than_days' && filter.cutoffDate) {
    return ms >= filter.cutoffDate.getTime();
  }
  if (filter.mode === 'date_range') {
    const afterStart = filter.startDate ? ms >= filter.startDate.getTime() : true;
    const beforeEnd = filter.endDate ? ms <= filter.endDate.getTime() : true;
    return !(afterStart && beforeEnd);
  }
  return true;
}

function computeJsonLogBounds(entries: Array<Record<string, any>>, tsField: string): {
  count: number;
  oldestAt: string | null;
  newestAt: string | null;
} {
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const item of entries) {
    const raw = item?.[tsField];
    if (!raw) continue;
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms)) {
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
    }
  }
  return {
    count: entries.length,
    oldestAt: Number.isFinite(minMs) ? new Date(minMs).toISOString() : null,
    newestAt: Number.isFinite(maxMs) ? new Date(maxMs).toISOString() : null,
  };
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function queryTableBounds(table: any, tsCol: any): Promise<{ count: number; oldestAt: string | null; newestAt: string | null }> {
  const [row] = await db
    .select({
      cnt: count(),
      minAt: min(tsCol),
      maxAt: max(tsCol),
    })
    .from(table);
  return {
    count: Number(row?.cnt || 0),
    oldestAt: toIsoOrNull(row?.minAt),
    newestAt: toIsoOrNull(row?.maxAt),
  };
}

export function createLogManagementAdminRouter(
  enforcePermission: (req: AuthRequest, res: Response, mod: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
) {
  const router = Router();

  // GET /api/admin/logs/summary — Vue centralisée de tous les journaux natifs & modules
  router.get('/admin/logs/summary', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const [
        empBounds,
        modBounds,
        scrapeBounds,
        cronBounds,
        accBounds,
        seoBounds,
        aiBounds,
        visitorLogsBounds,
        visitorSessionsBounds,
        webhookBounds,
        compRows,
        modRows,
        modBreakdownRows,
      ] = await Promise.all([
        queryTableBounds(employeeLogs, employeeLogs.createdAt),
        queryTableBounds(moduleLogs, moduleLogs.createdAt),
        queryTableBounds(externalScrapeLogs, externalScrapeLogs.createdAt),
        queryTableBounds(cronExecutionLogs, cronExecutionLogs.createdAt),
        queryTableBounds(accountingExportLogs, accountingExportLogs.createdAt),
        queryTableBounds(seoAuditLogs, seoAuditLogs.createdAt),
        queryTableBounds(aiUsageLogs, aiUsageLogs.createdAt),
        queryTableBounds(visitorActivityLogs, visitorActivityLogs.createdAt),
        queryTableBounds(visitorSessions, visitorSessions.lastSeenAt),
        queryTableBounds(webhookIdempotencyEvents, webhookIdempotencyEvents.processedAt),
        db.select().from(companySettings).limit(1),
        db.select({ code: modules.code, name: modules.name, category: modules.category, config: modules.config }).from(modules),
        db
          .select({
            moduleCode: moduleLogs.moduleCode,
            cnt: count(),
            minAt: min(moduleLogs.createdAt),
            maxAt: max(moduleLogs.createdAt),
          })
          .from(moduleLogs)
          .groupBy(moduleLogs.moduleCode),
      ]);

      const comp = compRows[0];
      const ws = ((comp?.workspaceModulesConfig as Record<string, any>) || {});
      const emailEntries: Array<Record<string, any>> = Array.isArray(ws._emailLogs) ? ws._emailLogs : [];
      const emailBounds = computeJsonLogBounds(emailEntries, 'createdAt');

      const uiCfg = ((comp?.adminUiConfig as Record<string, any>) || {});
      const swUpdaterLogs: Array<Record<string, any>> = Array.isArray(uiCfg?.softwareUpdater?.updateLogs)
        ? uiCfg.softwareUpdater.updateLogs
        : [];
      const legacyModUpdateLogs: Array<Record<string, any>> = [];
      for (const m of modRows) {
        const cfg = (m.config || {}) as Record<string, any>;
        if (Array.isArray(cfg.updateLogs) && cfg.updateLogs.length > 0) {
          for (const entry of cfg.updateLogs) {
            if (entry && typeof entry === 'object') {
              legacyModUpdateLogs.push(entry as Record<string, any>);
            }
          }
        }
      }
      const sysUpdateBounds = computeJsonLogBounds([...swUpdaterLogs, ...legacyModUpdateLogs], 'at');
      const secBounds = getSecurityEventsSummary();

      const moduleNameMap = new Map<string, { name: string; category: string }>();
      for (const m of modRows) {
        moduleNameMap.set(m.code, { name: m.name, category: m.category });
      }

      const moduleBreakdown = modBreakdownRows
        .map((r) => ({
          moduleCode: r.moduleCode,
          moduleName: moduleNameMap.get(r.moduleCode)?.name || r.moduleCode,
          category: moduleNameMap.get(r.moduleCode)?.category || 'Module',
          count: Number(r.cnt || 0),
          oldestAt: toIsoOrNull(r.minAt),
          newestAt: toIsoOrNull(r.maxAt),
        }))
        .sort((a, b) => b.count - a.count || a.moduleName.localeCompare(b.moduleName, 'fr'));

      const sections = [
        {
          id: 'employee_logs' as LogSectionId,
          label: 'Journal d’activité Employés & Back-office',
          description: 'Historique de toutes les actions réalisées par les employés et administrateurs dans le logiciel.',
          category: 'native' as const,
          locationHint: 'Paramétrage › Administration & Système › Journal d’activité',
          ...empBounds,
        },
        {
          id: 'module_logs' as LogSectionId,
          label: 'Journaux des Modules & Connecteurs',
          description: 'Logs générés par chaque module installé (Marketplaces, Paiement, Transporteurs, TikTok, etc.).',
          category: 'module' as const,
          locationHint: 'Modules & Extensions › Journaux / Onglet Logs de chaque module',
          supportsModuleFilter: true,
          ...modBounds,
        },
        {
          id: 'cron_execution_logs' as LogSectionId,
          label: 'Journaux CRON & Automatisations Marketplaces',
          description: 'Exécutions automatiques et manuelles de synchronisation commandes, stocks et tracking.',
          category: 'module' as const,
          locationHint: 'Marketplaces & Google › Centre CRON',
          ...cronBounds,
        },
        {
          id: 'external_scrape_logs' as LogSectionId,
          label: 'Journaux Scraping & Veille Sites Externes',
          description: 'Historique des extractions et synchronisations de prix/stocks depuis des sites externes.',
          category: 'module' as const,
          locationHint: 'Fournisseurs / Veille externe › Historique des synchronisations',
          ...scrapeBounds,
        },
        {
          id: 'accounting_export_logs' as LogSectionId,
          label: 'Journaux Comptabilité EBP & Exports FEC / TVA',
          description: 'Historique des exports EBP, FEC DGFiP, scans OCR et déclarations générées.',
          category: 'module' as const,
          locationHint: 'Comptabilité EBP (EB) › Historique Exports / Imports',
          ...accBounds,
        },
        {
          id: 'seo_audit_logs' as LogSectionId,
          label: 'Journaux Audits & Optimisations SEO',
          description: 'Historique des audits SEO IA, corrections méta et scores avant/après.',
          category: 'module' as const,
          locationHint: 'Marketplaces & Google › SEO Pro Expert › Journaux',
          ...seoBounds,
        },
        {
          id: 'ai_usage_logs' as LogSectionId,
          label: 'Journaux Consommation & Appels IA',
          description: 'Suivi détaillé des tokens et coûts estimés des appels Gemini (SEO, OCR, SAV, traductions).',
          category: 'native' as const,
          locationHint: 'Outils de ventes › IA / SEO & Tableau de bord',
          ...aiBounds,
        },
        {
          id: 'visitor_activity_logs' as LogSectionId,
          label: 'Journaux Visiteurs en ligne & Robots (Passages pages)',
          description: 'Traces détaillées des pages vues sur la vitrine par les clients, visiteurs IP et robots (Googlebot, IA, SEO).',
          category: 'native' as const,
          locationHint: 'Outils de ventes › Visiteurs en ligne › Logs & Purge',
          ...visitorLogsBounds,
        },
        {
          id: 'visitor_sessions' as LogSectionId,
          label: 'Historique des Sessions Visiteurs & Robots',
          description: 'Sessions agrégées (IP, géolocalisation, compte client, navigateur, appareil, robot identifié).',
          category: 'native' as const,
          locationHint: 'Outils de ventes › Visiteurs en ligne › Historique',
          ...visitorSessionsBounds,
        },
        {
          id: 'webhook_idempotency_events' as LogSectionId,
          label: 'Journal Idempotence Webhooks & API',
          description: 'Traces des webhooks reçus (Stripe, PayPal, myPOS, Marketplaces, Fournisseurs).',
          category: 'native' as const,
          locationHint: 'Paramétrage › Performance & Scalabilité › Idempotence Webhooks',
          ...webhookBounds,
        },
        {
          id: 'email_logs' as LogSectionId,
          label: 'Journal d’envoi des Emails (SMTP / API)',
          description: 'Derniers envois d’emails transactionnels, vérifications client et notifications.',
          category: 'native' as const,
          locationHint: 'Paramétrage › Messagerie & SMTP › Journal des envois',
          ...emailBounds,
        },
        {
          id: 'system_update_logs' as LogSectionId,
          label: 'Journal Mises à jour Logiciel & GitHub',
          description: 'Historique des déploiements, vérifications de versions et retours arrière.',
          category: 'native' as const,
          locationHint: 'Paramétrage › Mises à jour Logiciel & GitHub',
          ...sysUpdateBounds,
        },
        {
          id: 'security_events' as LogSectionId,
          label: 'Événements Sécurité & Pare-feu WAF',
          description: 'Alertes en mémoire des requêtes bloquées ou suspectes détectées par le bouclier.',
          category: 'module' as const,
          locationHint: 'Modules Sécurité › Bouclier WAF & Anti-Intrusion',
          ...secBounds,
        },
      ];

      const totalCount = sections.reduce((acc, s) => acc + Number(s.count || 0), 0);

      res.json({
        totalCount,
        sections,
        moduleBreakdown,
      });
    } catch (e: unknown) {
      console.error('Error building logs summary:', e);
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur chargement du résumé des journaux.' });
    }
  });

  // POST /api/admin/logs/purge — Purge ciblée ou globale selon période sélectionnée
  router.post('/admin/logs/purge', async (req: AuthRequest, res) => {
    const parsedBody = purgeRequestSchema.safeParse(req.body);
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'Paramètres de purge invalides.', details: parsedBody.error.flatten() });
    }

    const { sections, moduleCode, mode } = parsedBody.data;
    const targetSections: LogSectionId[] = sections === 'all' ? [...ALL_LOG_SECTION_IDS] : Array.from(new Set(sections));

    // Vérification fine des permissions :
    // - La suppression dans les logs d'un module spécifique peut être faite par modules:delete ou settings:delete
    // - La suppression dans les logs scraping peut être faite par suppliers:delete, catalog:delete ou settings:delete
    // - La suppression dans les logs compta peut être faite par documents:delete ou settings:delete
    // - Tout le reste / purge globale exige settings:delete
    let authorized = hasPermission(req, 'settings', 'delete');
    if (!authorized && targetSections.length === 1) {
      const only = targetSections[0];
      if (only === 'module_logs') {
        authorized = hasPermission(req, 'modules', 'delete');
      } else if (only === 'external_scrape_logs') {
        authorized = hasPermission(req, 'suppliers', 'delete') || hasPermission(req, 'catalog', 'delete');
      } else if (only === 'accounting_export_logs') {
        authorized = hasPermission(req, 'documents', 'delete');
      }
    }
    if (!authorized) {
      return enforcePermission(req, res, 'settings', 'delete');
    }

    const parsedFilter = parsePurgeFilter(parsedBody.data);
    if (parsedFilter.ok === false) {
      return res.status(400).json({ error: parsedFilter.error });
    }
    const filter = parsedFilter.filter;

    try {
      const deletedBySection: Record<string, number> = {};
      let totalDeleted = 0;

      const deleteSqlTable = async (sectionId: LogSectionId, table: any, tsCol: any, extraCond?: SQL) => {
        const dateCond = buildSqlDateCondition(tsCol, filter);
        const combined =
          dateCond && extraCond ? and(dateCond, extraCond) : dateCond || extraCond || undefined;
        const deleted = combined
          ? await db.delete(table).where(combined).returning({ id: table.id })
          : await db.delete(table).returning({ id: table.id });
        const cnt = deleted.length;
        deletedBySection[sectionId] = cnt;
        totalDeleted += cnt;
      };

      for (const sec of targetSections) {
        switch (sec) {
          case 'employee_logs':
            await deleteSqlTable('employee_logs', employeeLogs, employeeLogs.createdAt);
            break;
          case 'module_logs':
            await deleteSqlTable(
              'module_logs',
              moduleLogs,
              moduleLogs.createdAt,
              moduleCode ? eq(moduleLogs.moduleCode, moduleCode) : undefined
            );
            break;
          case 'external_scrape_logs':
            await deleteSqlTable('external_scrape_logs', externalScrapeLogs, externalScrapeLogs.createdAt);
            break;
          case 'cron_execution_logs':
            await deleteSqlTable('cron_execution_logs', cronExecutionLogs, cronExecutionLogs.createdAt);
            break;
          case 'accounting_export_logs':
            await deleteSqlTable('accounting_export_logs', accountingExportLogs, accountingExportLogs.createdAt);
            break;
          case 'seo_audit_logs':
            await deleteSqlTable('seo_audit_logs', seoAuditLogs, seoAuditLogs.createdAt);
            break;
          case 'ai_usage_logs':
            await deleteSqlTable('ai_usage_logs', aiUsageLogs, aiUsageLogs.createdAt);
            break;
          case 'visitor_activity_logs':
            await deleteSqlTable('visitor_activity_logs', visitorActivityLogs, visitorActivityLogs.createdAt);
            break;
          case 'visitor_sessions':
            await deleteSqlTable('visitor_sessions', visitorSessions, visitorSessions.lastSeenAt);
            break;
          case 'webhook_idempotency_events':
            await deleteSqlTable(
              'webhook_idempotency_events',
              webhookIdempotencyEvents,
              webhookIdempotencyEvents.processedAt
            );
            break;
          case 'email_logs': {
            const [comp] = await db.select().from(companySettings).limit(1);
            let cnt = 0;
            if (comp) {
              const ws = ((comp.workspaceModulesConfig as Record<string, any>) || {});
              const existing: Array<Record<string, any>> = Array.isArray(ws._emailLogs) ? ws._emailLogs : [];
              const kept = existing.filter((entry) => shouldKeepJsonTimestamp(entry?.createdAt, filter));
              cnt = existing.length - kept.length;
              if (cnt > 0) {
                await db
                  .update(companySettings)
                  .set({
                    workspaceModulesConfig: { ...ws, _emailLogs: kept },
                    updatedAt: new Date(),
                  })
                  .where(eq(companySettings.id, comp.id));
              }
            }
            deletedBySection.email_logs = cnt;
            totalDeleted += cnt;
            break;
          }
          case 'system_update_logs': {
            let cnt = 0;
            const [comp] = await db.select().from(companySettings).limit(1);
            if (comp) {
              const uiCfg = ((comp.adminUiConfig as Record<string, any>) || {});
              const updater = uiCfg.softwareUpdater as Record<string, any> | undefined;
              if (updater && Array.isArray(updater.updateLogs) && updater.updateLogs.length > 0) {
                const kept = updater.updateLogs.filter((entry: any) => shouldKeepJsonTimestamp(entry?.at, filter));
                const diff = updater.updateLogs.length - kept.length;
                if (diff > 0) {
                  cnt += diff;
                  await db
                    .update(companySettings)
                    .set({
                      adminUiConfig: {
                        ...uiCfg,
                        softwareUpdater: { ...updater, updateLogs: kept },
                      } as any,
                      updatedAt: new Date(),
                    })
                    .where(eq(companySettings.id, comp.id));
                }
              }
            }
            const modRows = await db.select().from(modules);
            for (const m of modRows) {
              const cfg = (m.config || {}) as Record<string, any>;
              if (Array.isArray(cfg.updateLogs) && cfg.updateLogs.length > 0) {
                const kept = cfg.updateLogs.filter((entry: any) => shouldKeepJsonTimestamp(entry?.at, filter));
                const diff = cfg.updateLogs.length - kept.length;
                if (diff > 0) {
                  cnt += diff;
                  await db
                    .update(modules)
                    .set({ config: { ...cfg, updateLogs: kept }, updatedAt: new Date() })
                    .where(eq(modules.id, m.id));
                }
              }
            }
            deletedBySection.system_update_logs = cnt;
            totalDeleted += cnt;
            break;
          }
          case 'security_events': {
            const cnt = clearSecurityEventsBuffer({
              mode: filter.mode,
              olderThanDays: filter.olderThanDays,
              startMs: filter.startDate?.getTime(),
              endMs: filter.endDate?.getTime(),
            });
            deletedBySection.security_events = cnt;
            totalDeleted += cnt;
            break;
          }
        }
      }

      // Évite de recréer une entrée immédiatement si l'utilisateur vient de vider intégralement employee_logs seul
      const wipedEmployeeLogsCompletely =
        targetSections.length === 1 && targetSections[0] === 'employee_logs' && mode === 'all';

      if (!wipedEmployeeLogsCompletely) {
        const periodDesc =
          mode === 'all'
            ? 'toute la période'
            : mode === 'older_than_days'
              ? `plus de ${parsedBody.data.olderThanDays ?? 0} jours`
              : `du ${parsedBody.data.startDate ? formatDateFr(parsedBody.data.startDate) : '...'} au ${parsedBody.data.endDate ? formatDateFr(parsedBody.data.endDate) : '...'}`;
        const sectionDesc =
          sections === 'all'
            ? 'toutes les sections'
            : targetSections.join(', ') + (moduleCode ? ` (${moduleCode})` : '');
        await logEmployeeAction(
          req,
          'purge',
          'logs_management',
          `Purge logs [${sectionDesc}] (${periodDesc}) : ${totalDeleted} entrée(s) supprimée(s)`
        );
      }

      res.json({
        ok: true,
        totalDeleted,
        deletedBySection,
      });
    } catch (e: unknown) {
      console.error('Error purging logs:', e);
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur lors de la suppression des logs.' });
    }
  });

  return router;
}

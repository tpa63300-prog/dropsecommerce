import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  Upload,
  FolderOpen,
  FileCode2,
  FolderPlus,
  Trash2,
  Save,
  RefreshCw,
  GitBranch,
  ArrowUpCircle,
  Server,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ArrowLeft,
  Clock,
  ShieldCheck,
  X,
  FileSpreadsheet,
  Copy,
  Check,
  KeyRound,
  ExternalLink,
  RotateCcw,
  Lock,
  Megaphone,
  PackageCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../../lib/dateFormat.ts';
import { LogPeriodPurgeBar } from '../LogPeriodPurgeBar.tsx';

interface ModulePanelProps {
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

/* =========================================================================
 * H) SAUVEGARDE, RESTAURATION & IMPORT / EXPORT CSV (system_backup_restore v2.0)
 * ========================================================================= */
export const SystemBackupModulePanel: React.FC<ModulePanelProps> = ({
  canWrite,
  onRefresh,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'backup' | 'export_csv' | 'import_csv'>('backup');
  const [overview, setOverview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [label, setLabel] = useState(`Sauvegarde complète ${new Date().toLocaleDateString('fr-FR')}`);
  const [format, setFormat] = useState<'json' | 'sql'>('json');
  const [cfg, setCfg] = useState({
    scheduleFrequency: 'daily',
    storageTarget: 'local_download',
    retentionCount: 15,
    retentionDaily: 7,
    retentionWeekly: 4,
    retentionMonthly: 6,
    encryptBackups: false,
    encryptionPassphrase: '',
    hasEncryptionPassphrase: false,
    includeMediaManifest: true,
    remoteHost: '',
    remotePort: 22,
    remoteUser: '',
    remotePath: '/backups',
    s3Bucket: '',
    s3Region: 'eu-west-3',
    remoteSecret: '',
    hasRemoteSecret: false,
  });
  const [dryRunResult, setDryRunResult] = useState<any>(null);
  const [dryRunning, setDryRunning] = useState(false);

  // Restore preview & selective sections
  const [pendingRestore, setPendingRestore] = useState<{ fileName: string; parsed: any } | null>(null);
  const [restoreSections, setRestoreSections] = useState({
    companySettings: true,
    categories: true,
    brands: true,
    cmsPages: true,
    promotions: true,
  });

  // CSV Import state
  const [csvEntity, setCsvEntity] = useState<'products' | 'customers'>('products');
  const [csvRawText, setCsvRawText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvReport, setCsvReport] = useState<{
    totalRows: number;
    created: number;
    updated: number;
    errors: string[];
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/system-backup/overview');
      setOverview(res);
      if (res?.config) {
        setCfg((prev) => ({
          ...prev,
          ...res.config,
          remoteSecret: '',
          encryptionPassphrase: '',
        }));
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement module Sauvegarde.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveConfig = async () => {
    setSavingCfg(true);
    try {
      await apiFetch('/api/system-backup/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      await load();
      onToast('Paramètres de planification et stockage sauvegardés en base.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde paramètres backup.', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/system-backup/create', {
        method: 'POST',
        body: JSON.stringify({
          label,
          format,
          includeMediaManifest: cfg.includeMediaManifest,
          storageTarget: cfg.storageTarget,
          encrypt: cfg.encryptBackups,
        }),
      });
      const blob = new Blob([res.content || ''], {
        type: format === 'sql' ? 'application/sql;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName || `backup-erp.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      await load();
      onToast(`Sauvegarde « ${res.fileName} » générée (${res.record?.sizeKb || 1} Ko), archivée sur serveur et téléchargée.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur création sauvegarde.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadHistoryItem = async (item: any) => {
    try {
      const resp = await fetch(`/api/system-backup/download/${encodeURIComponent(item.id)}`, {
        credentials: 'include',
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || 'Fichier indisponible.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName || `backup-${item.id}.${item.format || 'json'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      onToast(err?.message || 'Erreur téléchargement sauvegarde.', 'error');
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
    try {
      await apiFetch(`/api/system-backup/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await load();
      onToast('Sauvegarde supprimée de l’historique et du serveur.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur suppression sauvegarde.', 'error');
    }
  };

  const handleDryRunRestore = async (backupId?: string) => {
    setDryRunning(true);
    setDryRunResult(null);
    try {
      const res = await apiFetch<any>('/api/system-backup/dry-run-restore', {
        method: 'POST',
        body: JSON.stringify(backupId ? { backupId } : {}),
      });
      setDryRunResult(res);
      onToast(res?.message || 'Test de restauration (Dry-Run) réussi.');
    } catch (err: any) {
      onToast(err?.message || 'Échec du test Dry-Run.', 'error');
    } finally {
      setDryRunning(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.data) {
        throw new Error('Ce fichier JSON ne correspond pas à une sauvegarde ERP valide.');
      }
      setPendingRestore({ fileName: file.name, parsed });
    } catch (err: any) {
      onToast(err?.message || 'Fichier JSON invalide.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/system-backup/restore', {
        method: 'POST',
        body: JSON.stringify({
          backupJson: pendingRestore.parsed,
          sections: restoreSections,
        }),
      });
      setPendingRestore(null);
      await onRefresh();
      await load();
      onToast(res?.message || 'Restauration terminée avec succès.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la restauration.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = async (entity: string, defaultFileName: string) => {
    setBusy(true);
    try {
      const resp = await fetch(`/api/system-backup/export-csv/${encodeURIComponent(entity)}`, {
        credentials: 'include',
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || 'Erreur export CSV.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultFileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast(`Export CSV « ${defaultFileName} » téléchargé (UTF-8 Excel FR).`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur export CSV.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsvTemplate = (entity: 'products' | 'customers') => {
    const content =
      entity === 'products'
        ? '\uFEFFsku;name;ean13;mpn;purchase_price_ht;sale_price_ht;sale_price_ttc;internal_stock;virtual_stock;buffer_stock;is_active\r\nEX-SKU-001;Exemple Casque Bluetooth;3760000000012;MPN-001;18.50;41.58;49.90;25;10;2;1'
        : '\uFEFFemail;first_name;last_name;phone;company;address;postal_code;city;country\r\nclient@exemple.fr;Jean;Dupont;0601020304;Ma Société;12 rue de la Paix;75002;Paris;FR';
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `modele-import-${entity}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSelectCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvRawText(text);
    setCsvFileName(file.name);
    setCsvReport(null);
    e.target.value = '';
  };

  const handleExecuteCsvImport = async () => {
    if (!csvRawText.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/system-backup/import-csv', {
        method: 'POST',
        body: JSON.stringify({ entity: csvEntity, csvText: csvRawText }),
      });
      setCsvReport({
        totalRows: res.totalRows || 0,
        created: res.created || 0,
        updated: res.updated || 0,
        errors: res.errors || [],
      });
      await onRefresh();
      await load();
      onToast(`Import CSV terminé : ${res.created || 0} créé(s), ${res.updated || 0} mis à jour.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’import CSV.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold">Sauvegarde, Restauration Chiffrée & Import/Export CSV</h3>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              100 % Natif
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Dump SQL PostgreSQL, chiffrement AES-256-GCM, rétention glissante (7j/4sem/6m), stockage hors-site et test de restauration non destructif (Dry-Run).
          </p>
        </div>
        <button
          type="button"
          disabled={dryRunning}
          onClick={() => handleDryRunRestore()}
          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{dryRunning ? 'Vérification…' : 'Tester la restauration (Dry-Run)'}</span>
        </button>
      </div>

      {dryRunResult && (
        <div className={`rounded-lg border p-3.5 text-xs space-y-1.5 ${dryRunResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-red-50 border-red-200 text-red-950'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{dryRunResult.message}</span>
            </div>
            <button type="button" onClick={() => setDryRunResult(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-[11px] font-mono text-slate-700 flex flex-wrap gap-3">
            <span>Fichier : {dryRunResult.fileName}</span>
            <span>Format : {String(dryRunResult.format || '').toUpperCase()}</span>
            <span>Chiffré AES-256 : {dryRunResult.encrypted ? 'Oui (déchiffré ✓)' : 'Non'}</span>
            <span>Intégrité SHA-256 : {dryRunResult.checksumValid ? 'Valide ✓' : 'À vérifier'}</span>
            <span>Durée : {dryRunResult.durationMs} ms</span>
          </div>
          {dryRunResult.tableCounts && Object.keys(dryRunResult.tableCounts).length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {Object.entries(dryRunResult.tableCounts).map(([t, cnt]) => (
                <span key={t} className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-mono">
                  {t}: <strong>{String(cnt)}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Produits', val: overview?.stats?.products ?? '—' },
          { label: 'Commandes OMS', val: overview?.stats?.orders ?? '—' },
          { label: 'Clients CRM', val: overview?.stats?.customers ?? '—' },
          { label: 'Fournisseurs', val: overview?.stats?.suppliers ?? '—' },
          { label: 'Catégories', val: overview?.stats?.categories ?? '—' },
        ].map((k) => (
          <div key={k.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">{k.label}</div>
            <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Sous-onglets */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'backup', label: 'Sauvegarde & Restauration Base', icon: Database },
          { id: 'export_csv', label: 'Exports CSV / Excel (1 clic)', icon: FileSpreadsheet },
          { id: 'import_csv', label: 'Import CSV (Produits & Clients)', icon: Upload },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'backup' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Créer & Configurer sauvegarde */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-700" />
                <span>Créer une sauvegarde complète (JSON / Vrai Dump SQL)</span>
              </h4>
              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom de la sauvegarde</label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Format d’export</label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value as 'json' | 'sql')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="json">JSON Complet (Restaurable 1-clic)</option>
                      <option value="sql">Vrai Dump SQL PostgreSQL (.sql)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Planification auto</label>
                    <select
                      value={cfg.scheduleFrequency}
                      onChange={(e) => setCfg({ ...cfg, scheduleFrequency: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="manual">Manuelle uniquement</option>
                      <option value="daily">Automatique quotidienne (03h00)</option>
                      <option value="weekly">Hebdomadaire (Dimanche)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Destination de stockage</label>
                    <select
                      value={cfg.storageTarget}
                      onChange={(e) => setCfg({ ...cfg, storageTarget: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="local_download">Serveur local + Téléchargement</option>
                      <option value="ftp_remote">Serveur FTP / SFTP distant</option>
                      <option value="cloud_bucket">Stockage Cloud / Amazon S3 / GCS</option>
                      <option value="cloudflare_r2">Cloudflare R2 (Hors-site sans frais egress)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Rétention max (copies)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={cfg.retentionCount}
                      onChange={(e) => setCfg({ ...cfg, retentionCount: Number(e.target.value) || 15 })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </div>

                {/* Rétention glissante & Chiffrement AES-256-GCM */}
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Journalières</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={cfg.retentionDaily}
                        onChange={(e) => setCfg({ ...cfg, retentionDaily: Number(e.target.value) || 7 })}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Hebdo (sem.)</label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={cfg.retentionWeekly}
                        onChange={(e) => setCfg({ ...cfg, retentionWeekly: Number(e.target.value) || 4 })}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Mensuelles</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={cfg.retentionMonthly}
                        onChange={(e) => setCfg({ ...cfg, retentionMonthly: Number(e.target.value) || 6 })}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.encryptBackups)}
                      onChange={(e) => setCfg({ ...cfg, encryptBackups: e.target.checked })}
                    />
                    <Lock className="w-3.5 h-3.5 text-blue-700" />
                    <span>Chiffrer les archives serveur en AES-256-GCM</span>
                  </label>
                  {cfg.encryptBackups && (
                    <input
                      type="password"
                      value={cfg.encryptionPassphrase}
                      onChange={(e) => setCfg({ ...cfg, encryptionPassphrase: e.target.value })}
                      placeholder={cfg.hasEncryptionPassphrase ? '•••••••• (clé secrète enregistrée)' : 'Phrase secrète AES-256 (laisser vide = clé serveur auto)'}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  )}
                </div>

                {/* Champs distants réels si SFTP ou S3 */}
                {cfg.storageTarget === 'ftp_remote' && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cfg.remoteHost}
                      onChange={(e) => setCfg({ ...cfg, remoteHost: e.target.value })}
                      placeholder="Hôte SFTP/FTP (ex: backup.domaine.fr)"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="number"
                      value={cfg.remotePort}
                      onChange={(e) => setCfg({ ...cfg, remotePort: Number(e.target.value) || 22 })}
                      placeholder="Port (22)"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={cfg.remoteUser}
                      onChange={(e) => setCfg({ ...cfg, remoteUser: e.target.value })}
                      placeholder="Utilisateur SFTP"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="password"
                      value={cfg.remoteSecret}
                      onChange={(e) => setCfg({ ...cfg, remoteSecret: e.target.value })}
                      placeholder={cfg.hasRemoteSecret ? '•••••••• (enregistré)' : 'Mot de passe / Clé'}
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="text"
                      value={cfg.remotePath}
                      onChange={(e) => setCfg({ ...cfg, remotePath: e.target.value })}
                      placeholder="Chemin distant (/backups)"
                      className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                )}

                {(cfg.storageTarget === 'cloud_bucket' || cfg.storageTarget === 'cloudflare_r2') && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cfg.s3Bucket}
                      onChange={(e) => setCfg({ ...cfg, s3Bucket: e.target.value })}
                      placeholder="Nom du Bucket S3 / GCS"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={cfg.s3Region}
                      onChange={(e) => setCfg({ ...cfg, s3Region: e.target.value })}
                      placeholder="Région (eu-west-3)"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={cfg.remoteUser}
                      onChange={(e) => setCfg({ ...cfg, remoteUser: e.target.value })}
                      placeholder="Access Key ID"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="password"
                      value={cfg.remoteSecret}
                      onChange={(e) => setCfg({ ...cfg, remoteSecret: e.target.value })}
                      placeholder={cfg.hasRemoteSecret ? '•••••••• (enregistré)' : 'Secret Access Key'}
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={handleCreateBackup}
                    className="flex-1 py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>{busy ? 'Génération...' : 'Lancer & Télécharger maintenant'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite || savingCfg}
                    onClick={handleSaveConfig}
                    className="py-2 px-3 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingCfg ? '…' : 'Enregistrer réglages'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Restauration sélective */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-700" />
                <span>Restaurer depuis une sauvegarde (.json)</span>
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sélectionnez un fichier <code className="font-mono">backup-erp-*.json</code> pour inspecter son contenu et choisir les sections exactes à restaurer (sans toucher aux mots de passe ni aux clés secrètes).
              </p>

              {!pendingRestore ? (
                <label className="block border-2 border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 rounded-lg p-5 text-center cursor-pointer transition">
                  <Upload className="w-6 h-6 text-emerald-700 mx-auto mb-1.5" />
                  <div className="text-xs font-semibold text-emerald-900">
                    Cliquer pour charger un fichier <code className="font-mono">backup-erp-*.json</code>
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Aperçu détaillé et sélection des tables avant écriture
                  </div>
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={!canWrite || busy}
                    onChange={handleSelectRestoreFile}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3.5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-emerald-950 truncate">{pendingRestore.fileName}</div>
                    <button
                      type="button"
                      onClick={() => setPendingRestore(null)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Exporté le : <strong>{pendingRestore.parsed?.meta?.exportedAt ? new Date(pendingRestore.parsed.meta.exportedAt).toLocaleString('fr-FR') : '—'}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { k: 'companySettings', l: 'Société, Thèmes & Mise en page' },
                      { k: 'categories', l: `Catégories (${pendingRestore.parsed?.data?.categories?.length || 0})` },
                      { k: 'brands', l: `Marques (${pendingRestore.parsed?.data?.brands?.length || 0})` },
                      { k: 'cmsPages', l: `Pages CMS (${pendingRestore.parsed?.data?.cmsPages?.length || 0})` },
                      { k: 'promotions', l: `Promotions (${pendingRestore.parsed?.data?.promotions?.length || 0})` },
                    ].map((s) => (
                      <label key={s.k} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(restoreSections as any)[s.k]}
                          onChange={(e) => setRestoreSections((prev) => ({ ...prev, [s.k]: e.target.checked }))}
                        />
                        <span>{s.l}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={handleConfirmRestore}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Restauration en cours…' : 'Confirmer et appliquer la restauration'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Historique des sauvegardes */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-bold text-slate-800">
              Historique des sauvegardes ({(overview?.history || []).length})
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {(overview?.history || []).length === 0 ? (
                <div className="p-6 text-center text-slate-400">
                  Aucune sauvegarde enregistrée pour le moment. Lancez votre première sauvegarde ci-dessus.
                </div>
              ) : (
                (overview.history || []).map((h: any) => (
                  <div key={h.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{h.label}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Format {String(h.format || 'json').toUpperCase()} · {h.sizeKb} Ko · SHA-256: {h.checksum}
                        {h.encrypted ? ' · AES-256-GCM' : ''}
                        {h.storedOnDisk ? ' · Copie serveur prête' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500 font-mono">
                        {new Date(h.createdAt).toLocaleString('fr-FR')}
                      </span>
                      {h.storedOnDisk && (
                        <>
                          <button
                            type="button"
                            disabled={dryRunning}
                            onClick={() => handleDryRunRestore(h.id)}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                            title="Vérifier intégrité & déchiffrement sans modifier la base"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>Dry-Run</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadHistoryItem(h)}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 bg-white hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Télécharger</span>
                          </button>
                        </>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryItem(h.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          title="Supprimer cette sauvegarde"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXPORTS CSV / EXCEL 1-CLIC */}
      {subTab === 'export_csv' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Exports CSV / Excel en 1 clic (Encodage UTF-8 BOM, séparateur point-virgule)</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Fichiers directement ouvrables dans Microsoft Excel, LibreOffice Calc ou votre logiciel comptable sans problème d’accents.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              {
                entity: 'products',
                title: 'Catalogue Produits complet',
                desc: 'SKU, Nom, EAN-13, MPN, Catégorie, Marque, Prix achat/vente HT & TTC, Stocks, Statut.',
                count: `${overview?.stats?.products ?? 0} produit(s)`,
                file: `catalogue-produits-${new Date().toISOString().slice(0, 10)}.csv`,
              },
              {
                entity: 'customers',
                title: 'Fichier Clients CRM',
                desc: 'Email, Nom, Prénom, Téléphone, Société, Adresse complète, Ville, Pays, Date d’inscription.',
                count: `${overview?.stats?.customers ?? 0} client(s)`,
                file: `clients-crm-${new Date().toISOString().slice(0, 10)}.csv`,
              },
              {
                entity: 'orders',
                title: 'Commandes OMS & Suivis',
                desc: 'Référence, Date, Client, Statut, Paiement, Transporteur, N° suivi, Montants HT/TVA/TTC, Canal.',
                count: `${overview?.stats?.orders ?? 0} commande(s)`,
                file: `commandes-oms-${new Date().toISOString().slice(0, 10)}.csv`,
              },
              {
                entity: 'suppliers',
                title: 'Annuaire Fournisseurs',
                desc: 'Code, Nom, Type (Dropshipping/Direct), Contacts, Devise, Délais, Stock tampon, Port HT.',
                count: `${overview?.stats?.suppliers ?? 0} fournisseur(s)`,
                file: `fournisseurs-${new Date().toISOString().slice(0, 10)}.csv`,
              },
              {
                entity: 'accounting',
                title: 'Journal des Ventes / Factures',
                desc: 'Synthèse comptable HT, TVA, frais de port et TTC prête pour contrôle ou export comptable.',
                count: `${overview?.stats?.orders ?? 0} écriture(s)`,
                file: `journal-ventes-factures-${new Date().toISOString().slice(0, 10)}.csv`,
              },
            ].map((card) => (
              <div key={card.entity} className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-slate-50/40">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">{card.title}</div>
                    <span className="px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-blue-50 text-blue-700 border border-blue-200">
                      {card.count}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDownloadCsv(card.entity, card.file)}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter en CSV</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: IMPORT CSV RÉEL (PRODUITS & CLIENTS) */}
      {subTab === 'import_csv' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>Import CSV en masse dans PostgreSQL (Création & Mise à jour intelligente)</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Met à jour automatiquement les fiches existantes (par <strong>SKU</strong> pour les produits, par <strong>Email</strong> pour les clients) et crée les nouvelles.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownloadCsvTemplate(csvEntity)}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              <span>Télécharger modèle CSV ({csvEntity === 'products' ? 'Produits' : 'Clients'})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="font-semibold text-slate-700">Type de données à importer :</label>
            <select
              value={csvEntity}
              onChange={(e) => {
                setCsvEntity(e.target.value as 'products' | 'customers');
                setCsvReport(null);
              }}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
            >
              <option value="products">Catalogue Produits (clé : SKU)</option>
              <option value="customers">Fichier Clients CRM (clé : Email)</option>
            </select>
          </div>

          <label className="block border-2 border-dashed border-blue-300 bg-blue-50/40 hover:bg-blue-50 rounded-lg p-5 text-center cursor-pointer transition">
            <FileSpreadsheet className="w-6 h-6 text-blue-700 mx-auto mb-1.5" />
            <div className="font-semibold text-blue-950">
              {csvFileName ? `Fichier chargé : ${csvFileName}` : 'Sélectionner un fichier .csv (séparateur ; ou ,)'}
            </div>
            <div className="text-[11px] text-blue-700 mt-0.5">Taille maximale : 5 Mo · Encodage UTF-8</div>
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={!canWrite || busy}
              onChange={handleSelectCsvFile}
              className="hidden"
            />
          </label>

          {csvRawText && (
            <div className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-[11px] overflow-x-auto whitespace-pre max-h-40">
                {csvRawText.split(/\r?\n/).slice(0, 6).join('\n')}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCsvRawText('');
                    setCsvFileName('');
                    setCsvReport(null);
                  }}
                  className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Effacer
                </button>
                <button
                  type="button"
                  disabled={!canWrite || busy}
                  onClick={handleExecuteCsvImport}
                  className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{busy ? 'Import en cours…' : 'Lancer l’import en base PostgreSQL'}</span>
                </button>
              </div>
            </div>
          )}

          {csvReport && (
            <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50 space-y-2">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Import terminé ({csvReport.totalRows} lignes lues) : {csvReport.created} créé(s), {csvReport.updated} mis à jour, {csvReport.errors.length} erreur(s).
                </span>
              </div>
              {csvReport.errors.length > 0 && (
                <ul className="list-disc pl-5 text-[11px] text-amber-900 space-y-0.5">
                  {csvReport.errors.map((e, idx) => (
                    <li key={idx}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * I) GESTIONNAIRE FTP / FICHIERS SERVEUR TYPE FILEZILLA (ftp_file_manager)
 * ========================================================================= */
export const FtpFileManagerPanel: React.FC<ModulePanelProps> = ({ canWrite, onToast }) => {
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [openFile, setOpenFile] = useState<{ relPath: string; content: string } | null>(null);
  const [savingFile, setSavingFile] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [showFtpCfg, setShowFtpCfg] = useState(false);
  const [savingFtpCfg, setSavingFtpCfg] = useState(false);
  const [ftpCfg, setFtpCfg] = useState({
    ftpProtocol: 'sftp',
    ftpHost: '',
    ftpPort: 22,
    ftpUsername: '',
    ftpPassword: '',
    rootPath: '/',
    hasPassword: false,
  });

  const loadDir = useCallback(
    async (rel: string) => {
      setLoading(true);
      try {
        const res = await apiFetch<any>(`/api/ftp-manager/list?path=${encodeURIComponent(rel)}`);
        setCurrentPath(res.currentPath || '');
        setEntries(res.entries || []);
      } catch (err: any) {
        onToast(err?.message || 'Erreur lecture dossier.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  const loadFtpCfg = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/ftp-manager/config');
      if (res) setFtpCfg((prev) => ({ ...prev, ...res, ftpPassword: '' }));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadDir('');
    void loadFtpCfg();
  }, [loadDir, loadFtpCfg]);

  const handleSaveFtpCfg = async () => {
    setSavingFtpCfg(true);
    try {
      await apiFetch('/api/ftp-manager/config', {
        method: 'PUT',
        body: JSON.stringify(ftpCfg),
      });
      await loadFtpCfg();
      onToast('Identifiants FTP / SFTP serveur enregistrés.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde FTP/SFTP.', 'error');
    } finally {
      setSavingFtpCfg(false);
    }
  };

  const handleOpenFile = async (relPath: string) => {
    try {
      const res = await apiFetch<any>(`/api/ftp-manager/read?path=${encodeURIComponent(relPath)}`);
      setOpenFile({ relPath: res.relPath, content: res.content });
    } catch (err: any) {
      onToast(err?.message || 'Impossible d’ouvrir ce fichier.', 'error');
    }
  };

  const handleSaveFile = async () => {
    if (!openFile) return;
    setSavingFile(true);
    try {
      await apiFetch('/api/ftp-manager/write', {
        method: 'POST',
        body: JSON.stringify({ path: openFile.relPath, content: openFile.content }),
      });
      onToast(`Fichier « ${openFile.relPath} » enregistré.`);
      await loadDir(currentPath);
    } catch (err: any) {
      onToast(err?.message || 'Erreur écriture fichier.', 'error');
    } finally {
      setSavingFile(false);
    }
  };

  const handleMkdir = async () => {
    if (!newItemName.trim()) return;
    const target = currentPath ? `${currentPath}/${newItemName.trim()}` : newItemName.trim();
    try {
      await apiFetch('/api/ftp-manager/mkdir', {
        method: 'POST',
        body: JSON.stringify({ path: target }),
      });
      setNewItemName('');
      await loadDir(currentPath);
      onToast(`Dossier « ${target} » créé.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur création dossier.', 'error');
    }
  };

  const handleCreateFile = async () => {
    if (!newItemName.trim()) return;
    const target = currentPath ? `${currentPath}/${newItemName.trim()}` : newItemName.trim();
    try {
      await apiFetch('/api/ftp-manager/write', {
        method: 'POST',
        body: JSON.stringify({ path: target, content: '' }),
      });
      setNewItemName('');
      await loadDir(currentPath);
      setOpenFile({ relPath: target, content: '' });
      onToast(`Fichier « ${target} » créé.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur création fichier.', 'error');
    }
  };

  const handleDeleteEntry = async (relPath: string) => {
    try {
      await apiFetch(`/api/ftp-manager/delete?path=${encodeURIComponent(relPath)}`, {
        method: 'DELETE',
      });
      if (openFile?.relPath === relPath) setOpenFile(null);
      await loadDir(currentPath);
      onToast(`Élément « ${relPath} » supprimé.`);
    } catch (err: any) {
      onToast(err?.message || 'Suppression refusée.', 'error');
    }
  };

  const goUp = () => {
    if (!currentPath) return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    void loadDir(parts.join('/'));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700" />
            <span className="font-bold text-slate-800">Gestionnaire de Fichiers & Connexion Serveur FTP / SFTP</span>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
              100 % Natif
            </span>
            <span className="text-[11px] text-slate-500">
              {ftpCfg.ftpHost ? `${ftpCfg.ftpProtocol.toUpperCase()}://${ftpCfg.ftpHost}:${ftpCfg.ftpPort}` : 'Explorateur serveur local actif'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowFtpCfg((v) => !v)}
            className="px-2.5 py-1 border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer"
          >
            {showFtpCfg ? 'Masquer paramètres SFTP' : 'Configurer accès FTP / SFTP'}
          </button>
        </div>
        {showFtpCfg && (
          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Protocole</label>
              <select
                value={ftpCfg.ftpProtocol}
                onChange={(e) => setFtpCfg({ ...ftpCfg, ftpProtocol: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="sftp">SFTP (SSH — Recommandé)</option>
                <option value="ftps">FTPS (TLS explicite)</option>
                <option value="ftp">FTP standard</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Hôte / Adresse IP</label>
              <input
                type="text"
                value={ftpCfg.ftpHost}
                onChange={(e) => setFtpCfg({ ...ftpCfg, ftpHost: e.target.value })}
                placeholder="ftp.mon-hebergeur.fr"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Port</label>
              <input
                type="number"
                value={ftpCfg.ftpPort}
                onChange={(e) => setFtpCfg({ ...ftpCfg, ftpPort: Number(e.target.value) || 22 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Identifiant</label>
              <input
                type="text"
                value={ftpCfg.ftpUsername}
                onChange={(e) => setFtpCfg({ ...ftpCfg, ftpUsername: e.target.value })}
                placeholder="utilisateur-sftp"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mot de passe / Clé</label>
              <input
                type="password"
                value={ftpCfg.ftpPassword}
                onChange={(e) => setFtpCfg({ ...ftpCfg, ftpPassword: e.target.value })}
                placeholder={ftpCfg.hasPassword ? '•••••••• (enregistré)' : 'Mot de passe serveur'}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Répertoire racine</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={ftpCfg.rootPath}
                  onChange={(e) => setFtpCfg({ ...ftpCfg, rootPath: e.target.value })}
                  placeholder="/www"
                  className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
                <button
                  type="button"
                  disabled={!canWrite || savingFtpCfg}
                  onClick={handleSaveFtpCfg}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                >
                  {savingFtpCfg ? '…' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-mono">
          <button
            type="button"
            disabled={!currentPath}
            onClick={goUp}
            className="px-2 py-1 border border-slate-300 bg-white rounded hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Parent</span>
          </button>
          <span className="text-slate-500">Chemin serveur :</span>
          <span className="font-bold text-blue-800">/{currentPath}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder="Nouveau fichier ou dossier..."
            className="px-2.5 py-1 border border-slate-300 rounded bg-white text-xs w-44"
          />
          <button
            type="button"
            disabled={!canWrite || !newItemName.trim()}
            onClick={handleMkdir}
            className="px-2.5 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <FolderPlus className="w-3.5 h-3.5 text-amber-600" />
            <span>+ Dossier</span>
          </button>
          <button
            type="button"
            disabled={!canWrite || !newItemName.trim()}
            onClick={handleCreateFile}
            className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>+ Fichier</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Explorateur type FileZilla */}
        <div className="lg:col-span-5 border border-slate-200 rounded-lg overflow-hidden bg-white max-h-[460px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
              <tr>
                <th className="py-2 px-3">Nom</th>
                <th className="py-2 px-2 text-right">Taille</th>
                <th className="py-2 px-2 text-right">Act.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-slate-400">
                    Chargement...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-slate-400">
                    Dossier vide.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.relPath} className="hover:bg-blue-50/50">
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() =>
                          entry.isDir ? loadDir(entry.relPath) : handleOpenFile(entry.relPath)
                        }
                        className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:text-blue-700 cursor-pointer text-left"
                      >
                        {entry.isDir ? (
                          <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : (
                          <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                        )}
                        <span className="truncate max-w-[180px]">{entry.name}</span>
                        {entry.isDir && <ChevronRight className="w-3 h-3 text-slate-400" />}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-[11px] text-slate-500">
                      {entry.isDir ? '—' : `${Math.max(1, Math.round(entry.size / 1024))} Ko`}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => handleDeleteEntry(entry.relPath)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer disabled:opacity-30"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Éditeur de fichier en direct */}
        <div className="lg:col-span-7 border border-slate-200 rounded-lg bg-white overflow-hidden flex flex-col">
          {openFile ? (
            <>
              <div className="px-3.5 py-2.5 bg-slate-900 text-slate-100 flex items-center justify-between text-xs">
                <span className="font-mono truncate">{openFile.relPath}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canWrite || savingFile}
                    onClick={handleSaveFile}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingFile ? 'Enregistrement...' : 'Enregistrer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenFile(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <textarea
                rows={18}
                value={openFile.content}
                onChange={(e) => setOpenFile({ ...openFile, content: e.target.value })}
                className="w-full flex-1 p-3 font-mono text-xs bg-slate-950 text-emerald-200 focus:outline-none resize-none"
              />
            </>
          ) : (
            <div className="p-10 text-center text-xs text-slate-500 my-auto space-y-1.5">
              <ShieldCheck className="w-7 h-7 text-emerald-600 mx-auto" />
              <div className="font-semibold text-slate-800">Explorateur Serveur Confiné & Sécurisé</div>
              <p>
                Cliquez sur un fichier à gauche pour l’inspecter ou l’éditer en direct. Les fichiers sensibles (<code className="font-mono">.env</code>, clés privées, <code className="font-mono">.git</code>) sont strictement protégés.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * K) MISES À JOUR LOGICIEL & PASSERELLE GITHUB (100 % NATIF · SUPER ADMIN RBAC)
 * ========================================================================= */
export const GithubUpdaterPanel: React.FC<ModulePanelProps> = ({ canWrite, onRefresh, onToast }) => {
  const [status, setStatus] = useState<any>(null);
  const [confirmModal, setConfirmModal] = useState<{ version: string; highlights?: string[] } | null>(null);
  const [rollbackModal, setRollbackModal] = useState<{ logId: string; fromVersion: string; toVersion: string } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);

  const [environment, setEnvironment] = useState<'production' | 'sandbox'>('production');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [githubToken, setGithubToken] = useState('');
  const [autoBackupBeforeUpdate, setAutoBackupBeforeUpdate] = useState(true);
  const [autoApplyDetectedUpdates, setAutoApplyDetectedUpdates] = useState(true);
  const [showUpdateModalToEmployees, setShowUpdateModalToEmployees] = useState(true);
  const [notifyOnModulesUpdates, setNotifyOnModulesUpdates] = useState(true);

  // Formulaire Super Admin : publier / diffuser une mise à jour & son changelog aux employés
  const [pubVersion, setPubVersion] = useState('');
  const [pubScope, setPubScope] = useState<'both' | 'software' | 'modules'>('both');
  const [pubSummary, setPubSummary] = useState('');
  const [pubFeaturesText, setPubFeaturesText] = useState('');
  const [publishingNotice, setPublishingNotice] = useState(false);

  const isSuperAdmin = Boolean(status?.isSuperAdmin);
  const canControl = Boolean(canWrite && isSuperAdmin);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/updater/status');
      setStatus(res);
      setEnvironment(res?.environment === 'sandbox' ? 'sandbox' : 'production');
      setRepoUrl(res?.repoUrl || '');
      setBranch(res?.branch || 'main');
      setAutoBackupBeforeUpdate(res?.autoBackupBeforeUpdate !== false);
      setAutoApplyDetectedUpdates(res?.autoApplyDetectedUpdates !== false);
      setShowUpdateModalToEmployees(res?.showUpdateModalToEmployees !== false);
      setNotifyOnModulesUpdates(res?.notifyOnModulesUpdates !== false);
    } catch (err: any) {
      onToast(err?.message || 'Erreur vérification mises à jour.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveGithubConfig = async () => {
    if (!canControl) return;
    setSavingCfg(true);
    try {
      await apiFetch('/api/updater/config', {
        method: 'PUT',
        body: JSON.stringify({
          environment,
          repoUrl,
          branch,
          githubToken: githubToken || undefined,
          autoBackupBeforeUpdate,
          autoApplyDetectedUpdates,
          showUpdateModalToEmployees,
          notifyOnModulesUpdates,
        }),
      });
      setGithubToken('');
      await load();
      onToast('Paramètres natifs de mise à jour & passerelle GitHub enregistrés.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde configuration Mises à jour.', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const applyUpdate = async (targetVersion: string, highlights?: string[]) => {
    if (!canControl) return;
    setUpdating(true);
    try {
      await apiFetch('/api/updater/apply', {
        method: 'POST',
        body: JSON.stringify({
          targetVersion,
          scope: (status?.moduleUpdatesAvailable || []).length > 0 ? 'both' : 'software',
          features: highlights && highlights.length > 0 ? highlights : undefined,
          moduleUpdates: (status?.moduleUpdatesAvailable || []).map((m: any) => ({
            name: m.name,
            version: m.latestVersion,
            note: `v${m.currentVersion} → v${m.latestVersion}`,
          })),
        }),
      });
      setConfirmModal(null);
      await load();
      await onRefresh();
      onToast(`Mise à jour v${targetVersion} appliquée et annoncée aux employés.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la mise à jour.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const publishCustomUpdateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canControl) return;
    const versionClean = pubVersion.trim();
    if (!versionClean) {
      onToast('Indiquez un numéro de version (ex : 2.8.0).', 'error');
      return;
    }
    const featuresList = pubFeaturesText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    setPublishingNotice(true);
    try {
      await apiFetch('/api/updater/apply', {
        method: 'POST',
        body: JSON.stringify({
          targetVersion: versionClean,
          scope: pubScope,
          summary: pubSummary.trim() || undefined,
          features: featuresList,
          moduleUpdates: (status?.moduleUpdatesAvailable || []).map((m: any) => ({
            name: m.name,
            version: m.latestVersion,
            note: `Mise à jour v${m.currentVersion} → v${m.latestVersion}`,
          })),
        }),
      });
      setPubVersion('');
      setPubSummary('');
      setPubFeaturesText('');
      await load();
      await onRefresh();
      onToast(`Mise à jour v${versionClean} enregistrée : la fenêtre informative s’affichera à chaque employé.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur publication mise à jour.', 'error');
    } finally {
      setPublishingNotice(false);
    }
  };

  const executeRollback = async () => {
    if (!canControl || !rollbackModal) return;
    setRollingBack(true);
    try {
      await apiFetch('/api/updater/rollback', {
        method: 'POST',
        body: JSON.stringify({ logId: rollbackModal.logId }),
      });
      const restored = rollbackModal.fromVersion;
      setRollbackModal(null);
      await load();
      await onRefresh();
      onToast(`Retour arrière (rollback) vers v${restored} effectué avec succès.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du retour arrière (rollback).', 'error');
    } finally {
      setRollingBack(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-blue-300 font-semibold">
            <GitBranch className="w-4 h-4" />
            <span>Mises à jour Logiciel & Passerelle GitHub (Natif)</span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold">
              100 % Natif
            </span>
          </div>
          <div className="text-lg font-bold font-mono">
            Version installée : v{status?.currentVersion || '2.7.0'}
          </div>
          <div className="text-xs text-slate-300 font-mono">
            {status?.configured ? `Dépôt : ${status.repoUrl} (${status.branch})` : 'Aucun dépôt GitHub configuré'}
            {' · '}
            Mode : {environment === 'sandbox' ? 'Test / Sandbox' : 'Production (API GitHub réelle)'}
          </div>
          {status?.latestCommit && (
            <div className="text-[11px] text-emerald-300 font-mono">
              Dernier commit ({status.latestCommit.sha}) : {status.latestCommit.message} — {status.latestCommit.author}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Vérifier GitHub & Modules</span>
          </button>
          {status?.updateAvailable && canControl && (
            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  version: status.latestVersion,
                  highlights: status.releases?.[0]?.highlights || [],
                })
              }
              className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowUpCircle className="w-4 h-4" />
              <span>Appliquer v{status.latestVersion}</span>
            </button>
          )}
        </div>
      </div>

      {status && !isSuperAdmin && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Mode consultation (réservé Super Administrateur)</p>
            <p className="mt-0.5 text-amber-800">
              Vous pouvez consulter l’historique et les nouveautés des mises à jour. Seul le <strong>Super Administrateur</strong> peut modifier la passerelle GitHub, désactiver l’application automatique ou effectuer un retour arrière (rollback).
            </p>
          </div>
        </div>
      )}

      {/* Paramètres natifs passerelle GitHub & politique de notifications employés */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-slate-900">Configuration Passerelle GitHub & Politique de Mise à Jour</h4>
          <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
            <button
              type="button"
              disabled={!canControl}
              onClick={() => setEnvironment('production')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${
                environment === 'production'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Production (GitHub réel)
            </button>
            <button
              type="button"
              disabled={!canControl}
              onClick={() => setEnvironment('sandbox')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${
                environment === 'sandbox'
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode Test / Sandbox
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">URL du dépôt GitHub</label>
            <input
              type="url"
              disabled={!canControl}
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/votre-compte/votre-depot"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Branche suivie</label>
            <input
              type="text"
              disabled={!canControl}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono disabled:bg-slate-50"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">
              GitHub Personal Access Token (requis uniquement si dépôt privé)
            </label>
            <input
              type="password"
              disabled={!canControl}
              value={githubToken}
              onChange={(e) => setGithubToken(e.target.value)}
              placeholder={status?.hasToken ? '•••••••••••••••• (token enregistré côté serveur)' : 'ghp_... ou github_pat_...'}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono disabled:bg-slate-50"
            />
          </div>
          <div className="flex items-end justify-end">
            <button
              type="button"
              disabled={!canControl || savingCfg}
              onClick={saveGithubConfig}
              className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingCfg ? 'Enregistrement…' : 'Enregistrer les réglages'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          <label className="flex items-start gap-2 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              disabled={!canControl}
              checked={autoApplyDetectedUpdates}
              onChange={(e) => setAutoApplyDetectedUpdates(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Appliquer automatiquement les mises à jour détectées</strong>
              <span className="block text-[11px] text-slate-500">
                Les employés ne peuvent pas bloquer la mise à jour ; seul le Super Admin peut désactiver cette option ici.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              disabled={!canControl}
              checked={showUpdateModalToEmployees}
              onChange={(e) => setShowUpdateModalToEmployees(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Afficher la modale informative à chaque employé</strong>
              <span className="block text-[11px] text-slate-500">
                Informe automatiquement chaque employé connecté de la nouvelle version et des nouvelles fonctionnalités (sans action de blocage ni rollback).
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              disabled={!canControl}
              checked={autoBackupBeforeUpdate}
              onChange={(e) => setAutoBackupBeforeUpdate(e.target.checked)}
              className="mt-0.5"
            />
            <span>Créer un point de sauvegarde & tag de rollback avant chaque mise à jour</span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              disabled={!canControl}
              checked={notifyOnModulesUpdates}
              onChange={(e) => setNotifyOnModulesUpdates(e.target.checked)}
              className="mt-0.5"
            />
            <span>Inclure les mises à jour de modules dans l’annonce globale employés</span>
          </label>
        </div>
      </div>

      {/* Dernière annonce informative active diffusée aux employés */}
      {status?.lastDetectedNotice && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-blue-950 flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-blue-700" />
              <span>Annonce informative active côté employés : v{status.lastDetectedNotice.version}</span>
            </div>
            <span className="font-mono text-[11px] text-blue-700">
              {status.lastDetectedNotice.appliedAt
                ? formatDateTimeFr(status.lastDetectedNotice.appliedAt)
                : ''}
            </span>
          </div>
          {status.lastDetectedNotice.summary && (
            <p className="text-slate-700">{status.lastDetectedNotice.summary}</p>
          )}
          {(status.lastDetectedNotice.features || []).length > 0 && (
            <ul className="list-disc pl-5 text-slate-700 space-y-0.5">
              {status.lastDetectedNotice.features.map((f: string, idx: number) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Modules disposant d'une mise à jour */}
      {(status?.moduleUpdatesAvailable || []).length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <PackageCheck className="w-4 h-4 text-indigo-600" />
            <span>Mises à jour de modules détectées ({status.moduleUpdatesAvailable.length})</span>
          </div>
          <div className="divide-y divide-slate-100">
            {status.moduleUpdatesAvailable.map((m: any) => (
              <div key={m.code} className="py-1.5 flex items-center justify-between gap-2">
                <span className="font-medium text-slate-800">{m.name}</span>
                <span className="font-mono text-[11px] text-indigo-700">
                  v{m.currentVersion} → v{m.latestVersion}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Formulaire Super Admin : Déployer & diffuser une nouvelle version / notes de mise à jour */}
      {canControl && (
        <form onSubmit={publishCustomUpdateNotice} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <ArrowUpCircle className="w-4 h-4 text-emerald-600" />
              <span>Enregistrer une mise à jour & notifier tous les employés (Super Admin)</span>
            </h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nouvelle version (ex : 2.8.0)</label>
              <input
                type="text"
                value={pubVersion}
                onChange={(e) => setPubVersion(e.target.value)}
                placeholder="2.8.0"
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Périmètre mis à jour</label>
              <select
                value={pubScope}
                onChange={(e) => setPubScope(e.target.value as any)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="both">Logiciel & Modules</option>
                <option value="software">Logiciel principal uniquement</option>
                <option value="modules">Modules uniquement</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Résumé court (optionnel)</label>
              <input
                type="text"
                value={pubSummary}
                onChange={(e) => setPubSummary(e.target.value)}
                placeholder="Nouvelles optimisations et modules mis à jour..."
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Liste globale des nouvelles fonctionnalités (une ligne par nouveauté)
            </label>
            <textarea
              rows={3}
              value={pubFeaturesText}
              onChange={(e) => setPubFeaturesText(e.target.value)}
              placeholder={"- Nouveau Studio SEO IA multi-zones\n- Optimisation vitesse catalogue & boutique\n- Mise à jour module comptable Factur-X"}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={publishingNotice}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>{publishingNotice ? 'Diffusion en cours…' : 'Appliquer la version & diffuser la modale employés'}</span>
            </button>
          </div>
        </form>
      )}

      {status?.githubError && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{status.githubError}</span>
        </div>
      )}

      {!status?.configured ? (
        <div className="p-5 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
          Renseignez l’URL de votre vrai dépôt GitHub ci-dessus pour récupérer automatiquement vos releases et commits en direct.
        </div>
      ) : (status?.releases || []).length === 0 ? (
        <div className="p-5 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
          Dépôt connecté. Aucune « GitHub Release » taguée n’a encore été publiée sur ce dépôt.
        </div>
      ) : (
        <div className="space-y-3">
          {(status?.releases || []).map((rel: any) => {
            const isCurrent = rel.version === status?.currentVersion;
            return (
              <div key={rel.version} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900">v{rel.version}</span>
                    {rel.date && <span className="text-xs text-slate-500">· {formatDateFr(rel.date)}</span>}
                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        Version installée
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                        Release GitHub
                      </span>
                    )}
                    {rel.url && (
                      <a
                        href={rel.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1"
                      >
                        <span>Voir sur GitHub</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  {!isCurrent && canControl && (
                    <button
                      type="button"
                      onClick={() => setConfirmModal({ version: rel.version, highlights: rel.highlights })}
                      className="px-3 py-1 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded cursor-pointer"
                    >
                      Appliquer v{rel.version}
                    </button>
                  )}
                </div>
                <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {(rel.highlights || []).map((h: string, i: number) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {(status?.updateLogs || []).length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Journal des déploiements & Retours arrière (Rollback réservé Super Admin)</span>
            </span>
            <LogPeriodPurgeBar
              section="system_update_logs"
              sectionLabel="Journal Mises à jour Logiciel"
              onPurged={load}
              onToast={onToast}
              canDelete={canControl}
              compact
            />
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {status.updateLogs.map((l: any) => (
              <div key={l.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div>
                    <strong>v{l.fromVersion}</strong> →{' '}
                    <strong className={l.status === 'rollback' ? 'text-amber-700' : 'text-emerald-700'}>
                      v{l.toVersion}
                    </strong>
                    {l.status === 'rollback' && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Rollback
                      </span>
                    )}
                    <span className="ml-2 text-slate-500">
                      Tag : <code className="font-mono">{l.rollbackTag}</code>
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatDateTimeFr(l.at, '—', true)}
                  </span>
                  {canControl && l.status !== 'rollback' && l.fromVersion && l.fromVersion !== status?.currentVersion && (
                    <button
                      type="button"
                      onClick={() =>
                        setRollbackModal({
                          logId: l.id,
                          fromVersion: l.fromVersion,
                          toVersion: l.toVersion,
                        })
                      }
                      className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Revenir en v{l.fromVersion}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ArrowUpCircle className="w-4 h-4 text-emerald-600" />
              <span>Appliquer la version v{confirmModal.version} ?</span>
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Applique la release <strong>v{confirmModal.version}</strong> avec un tag de rollback horodaté et diffuse automatiquement la modale informative de mise à jour à tous les employés.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={updating}
                onClick={() => applyUpdate(confirmModal.version, confirmModal.highlights)}
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md cursor-pointer disabled:opacity-50"
              >
                {updating ? 'Application…' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {rollbackModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-amber-300 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-600" />
              <span>Confirmer le retour arrière (Super Admin)</span>
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Vous allez restaurer la version précédente <strong>v{rollbackModal.fromVersion}</strong> (avant le passage en v{rollbackModal.toVersion}). Cette action est tracée dans le journal des déploiements.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRollbackModal(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={rollingBack}
                onClick={executeRollback}
                className="px-4 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer disabled:opacity-50"
              >
                {rollingBack ? 'Restauration…' : `Revenir en v${rollbackModal.fromVersion}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * M) INFOS SERVEUR, RUNTIME & OPTIMISATION PERFORMANCES (100 % NATIF)
 * ========================================================================= */
export const ServerPhpInfoPanel: React.FC<ModulePanelProps> = ({ canWrite, onToast }) => {
  const [info, setInfo] = useState<any>(null);
  const [ini, setIni] = useState<any>({
    memory_limit: '512M',
    upload_max_filesize: '64M',
    post_max_size: '64M',
    max_execution_time: 300,
    max_input_vars: 10000,
    opcache_enable: true,
    display_errors: false,
    gzip_compression: true,
    httpRequestTimeoutMs: 60000,
    jsonBodyLimitMb: 25,
    dbPoolMax: 20,
    dbStatementTimeoutMs: 30000,
    apiRateLimitPerMin: 240,
    cacheTtlSeconds: 120,
    cronConcurrencyLimit: 2,
    logLevel: 'info',
    maintenanceMode: false,
    maintenanceAllowedIps: '',
  });
  const [saving, setSaving] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthResult, setHealthResult] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/server-diagnostics/info');
      setInfo(res);
      if (res?.phpIniProfile) setIni((prev: any) => ({ ...prev, ...res.phpIniProfile }));
    } catch (err: any) {
      onToast(err?.message || 'Erreur lecture infos serveur.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPreset = (preset: 'standard' | 'high_perf' | 'heavy_import') => {
    if (preset === 'standard') {
      setIni((p: any) => ({
        ...p,
        memory_limit: '512M',
        upload_max_filesize: '64M',
        post_max_size: '64M',
        max_execution_time: 300,
        httpRequestTimeoutMs: 60000,
        jsonBodyLimitMb: 25,
        dbPoolMax: 20,
        dbStatementTimeoutMs: 30000,
        apiRateLimitPerMin: 240,
        cacheTtlSeconds: 120,
        cronConcurrencyLimit: 2,
        gzip_compression: true,
        opcache_enable: true,
      }));
      onToast('Profil « Standard Équilibré » pré-rempli — cliquez sur Enregistrer pour appliquer.');
    } else if (preset === 'high_perf') {
      setIni((p: any) => ({
        ...p,
        memory_limit: '1024M',
        upload_max_filesize: '128M',
        post_max_size: '128M',
        max_execution_time: 600,
        httpRequestTimeoutMs: 90000,
        jsonBodyLimitMb: 50,
        dbPoolMax: 40,
        dbStatementTimeoutMs: 45000,
        apiRateLimitPerMin: 600,
        cacheTtlSeconds: 300,
        cronConcurrencyLimit: 4,
        gzip_compression: true,
        opcache_enable: true,
      }));
      onToast('Profil « Haute Performance 10 000+ SKU » pré-rempli — cliquez sur Enregistrer.');
    } else {
      setIni((p: any) => ({
        ...p,
        memory_limit: '2048M',
        upload_max_filesize: '256M',
        post_max_size: '256M',
        max_execution_time: 900,
        httpRequestTimeoutMs: 180000,
        jsonBodyLimitMb: 100,
        dbPoolMax: 30,
        dbStatementTimeoutMs: 120000,
        apiRateLimitPerMin: 300,
        cacheTtlSeconds: 60,
        cronConcurrencyLimit: 1,
        gzip_compression: true,
        opcache_enable: true,
      }));
      onToast('Profil « Import & Sync Fournisseurs Intensif » pré-rempli — cliquez sur Enregistrer.');
    }
  };

  const handleSaveIni = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/server-diagnostics/php-ini', {
        method: 'PUT',
        body: JSON.stringify(ini),
      });
      await load();
      onToast('Paramètres Serveur, Runtime & Base de données enregistrés.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde paramètres serveur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunHealthCheck = async () => {
    setHealthLoading(true);
    try {
      const res = await apiFetch<any>('/api/server-diagnostics/health-check', { method: 'POST' });
      setHealthResult(res);
      onToast(`Test santé réussi : latence PostgreSQL ${res.dbLatencyMs} ms.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur test santé serveur.', 'error');
    } finally {
      setHealthLoading(false);
    }
  };

  const uptimeHours = info?.system?.uptimeSec ? (info.system.uptimeSec / 3600).toFixed(1) : '—';

  return (
    <div className="space-y-5">
      {/* En-tête natif */}
      <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-bold">Infos Serveur, Runtime Node.js, PostgreSQL & Tuning Performances</h3>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              100 % Natif
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Diagnostic matériel temps réel, métriques PostgreSQL, profils d’optimisation 1-clic et réglages fins du moteur serveur.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualiser</span>
          </button>
          <button
            type="button"
            disabled={healthLoading}
            onClick={handleRunHealthCheck}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{healthLoading ? 'Test en cours…' : 'Test santé Serveur & DB'}</span>
          </button>
        </div>
      </div>

      {healthResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>Serveur opérationnel · Latence SQL : {healthResult.dbLatencyMs} ms · Disque /uploads : {healthResult.diskWritable ? 'Écriture OK' : 'Erreur'}</span>
          </div>
          <div className="text-[11px] font-mono text-emerald-800">
            Vérifié le {new Date(healthResult.checkedAt).toLocaleString('fr-FR')}
          </div>
        </div>
      )}

      {/* Bandeau volumétrie tables */}
      {info?.system?.tableCounts && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          {[
            { l: 'Produits', v: info.system.tableCounts.products },
            { l: 'Commandes', v: info.system.tableCounts.orders },
            { l: 'Clients', v: info.system.tableCounts.customers },
            { l: 'Fournisseurs', v: info.system.tableCounts.suppliers },
            { l: 'Jobs arrière-plan', v: info.system.tableCounts.backgroundJobs },
            { l: 'Index SQL', v: info.system.dbIndexCount ?? '—' },
          ].map((c) => (
            <div key={c.l} className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{c.l}</div>
              <div className="text-base font-bold font-mono text-slate-900 mt-0.5">{c.v}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Colonne gauche : Informations serveur temps réel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
            <Server className="w-4 h-4 text-blue-700" />
            <span>Télémétrie Serveur & PostgreSQL</span>
          </h4>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              ['Nom d’hôte', info?.system?.hostname || '—'],
              ['Environnement', info?.system?.env || 'production'],
              ['Système d’exploitation', info?.system?.platform || '—'],
              ['Moteur Runtime (Node.js)', info?.system?.nodeVersion || '—'],
              ['Base de données', info?.system?.dbVersion || 'PostgreSQL'],
              ['Taille base PostgreSQL', info?.system?.dbSizePretty || '—'],
              ['Connexions SQL actives', info?.system?.dbActiveConnections ?? '—'],
              ['Processeurs (vCPU)', info?.system?.cpus ? `${info.system.cpus} cœur(s)` : '—'],
              ['Charge CPU (1m / 5m / 15m)', Array.isArray(info?.system?.loadAvg) ? info.system.loadAvg.join(' / ') : '—'],
              ['Mémoire RAM totale / libre', info?.system ? `${info.system.totalMemMb} Mo / ${info.system.freeMemMb} Mo` : '—'],
              ['Mémoire Heap / RSS', info?.system ? `${info.system.heapUsedMb} Mo / ${info.system.rssMb} Mo` : '—'],
              ['Uptime serveur', `${uptimeHours} h`],
              ['Fuseau horaire', info?.system?.timezone || 'Europe/Paris'],
            ].map(([k, v]) => (
              <div key={String(k)} className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-500">{k}</span>
                <span className="font-mono font-semibold text-slate-900 text-right truncate max-w-[60%]">{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Colonne droite : Réglages Runtime avancés & profils */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-700" />
              <span>Réglages Serveur, Runtime, Pool SQL, Cache & Sécurité</span>
            </h4>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('standard')}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                Profil Standard
              </button>
              <button
                type="button"
                onClick={() => applyPreset('high_perf')}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 cursor-pointer"
              >
                Haute Perf 10 000+ SKU
              </button>
              <button
                type="button"
                onClick={() => applyPreset('heavy_import')}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                Import Intensif
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1 font-mono">memory_limit</label>
              <input
                type="text"
                value={ini.memory_limit}
                onChange={(e) => setIni({ ...ini, memory_limit: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1 font-mono">upload_max_filesize</label>
              <input
                type="text"
                value={ini.upload_max_filesize}
                onChange={(e) => setIni({ ...ini, upload_max_filesize: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1 font-mono">post_max_size</label>
              <input
                type="text"
                value={ini.post_max_size}
                onChange={(e) => setIni({ ...ini, post_max_size: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Timeout HTTP API (ms)</label>
              <input
                type="number"
                min={5000}
                max={600000}
                value={ini.httpRequestTimeoutMs}
                onChange={(e) => setIni({ ...ini, httpRequestTimeoutMs: Number(e.target.value) || 60000 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Limite JSON / Import (Mo)</label>
              <input
                type="number"
                min={1}
                max={250}
                value={ini.jsonBodyLimitMb}
                onChange={(e) => setIni({ ...ini, jsonBodyLimitMb: Number(e.target.value) || 25 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pool PostgreSQL (max conn.)</label>
              <input
                type="number"
                min={5}
                max={100}
                value={ini.dbPoolMax}
                onChange={(e) => setIni({ ...ini, dbPoolMax: Number(e.target.value) || 20 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Timeout requête SQL (ms)</label>
              <input
                type="number"
                min={2000}
                max={300000}
                value={ini.dbStatementTimeoutMs}
                onChange={(e) => setIni({ ...ini, dbStatementTimeoutMs: Number(e.target.value) || 30000 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Rate-Limit API (req/min)</label>
              <input
                type="number"
                min={30}
                max={5000}
                value={ini.apiRateLimitPerMin}
                onChange={(e) => setIni({ ...ini, apiRateLimitPerMin: Number(e.target.value) || 240 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">TTL Cache Vitrine (sec)</label>
              <input
                type="number"
                min={0}
                max={86400}
                value={ini.cacheTtlSeconds}
                onChange={(e) => setIni({ ...ini, cacheTtlSeconds: Number(e.target.value) || 120 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Workers CRON simultanés</label>
              <input
                type="number"
                min={1}
                max={10}
                value={ini.cronConcurrencyLimit}
                onChange={(e) => setIni({ ...ini, cronConcurrencyLimit: Number(e.target.value) || 2 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Niveau de journalisation</label>
              <select
                value={ini.logLevel || 'info'}
                onChange={(e) => setIni({ ...ini, logLevel: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="error">Error uniquement</option>
                <option value="warn">Warning & Error</option>
                <option value="info">Info (Production recommandé)</option>
                <option value="debug">Debug (Verbeux)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1 font-mono">max_execution_time (s)</label>
              <input
                type="number"
                value={ini.max_execution_time}
                onChange={(e) => setIni({ ...ini, max_execution_time: Number(e.target.value) || 300 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
          </div>

          {/* Options booléennes & Maintenance */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(ini.opcache_enable)}
                  onChange={(e) => setIni({ ...ini, opcache_enable: e.target.checked })}
                />
                <span className="font-mono">opcache / cache bytecode</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(ini.gzip_compression)}
                  onChange={(e) => setIni({ ...ini, gzip_compression: e.target.checked })}
                />
                <span className="font-mono">Compression Gzip / Brotli</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-amber-900 font-semibold">
                <input
                  type="checkbox"
                  checked={Boolean(ini.maintenanceMode)}
                  onChange={(e) => setIni({ ...ini, maintenanceMode: e.target.checked })}
                />
                <span>Mode Maintenance boutique</span>
              </label>
            </div>
            {ini.maintenanceMode && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  IP autorisées en maintenance (séparées par virgule)
                </label>
                <input
                  type="text"
                  value={ini.maintenanceAllowedIps || ''}
                  onChange={(e) => setIni({ ...ini, maintenanceAllowedIps: e.target.value })}
                  placeholder="127.0.0.1, 82.123.45.67"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canWrite || saving}
              onClick={handleSaveIni}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Enregistrement…' : 'Enregistrer les réglages Serveur & Runtime'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { apiFetch } from '../lib/api.ts';
import type {
  Employee,
  EmployeeSessionRecord,
  GlobalTwoFactorPolicyMode,
  Security2faPolicyConfig,
} from '../types/erp.ts';
import {
  ShieldCheck,
  Smartphone,
  Monitor,
  RefreshCw,
  LogOut,
  CheckCircle2,
  X,
  Copy,
  Save,
} from 'lucide-react';

interface Props {
  employees: Employee[];
  isSuperAdmin: boolean;
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  setupTargetEmployee: Employee | null;
  onCloseSetupTarget: () => void;
}

const POLICY_LABELS: Record<GlobalTwoFactorPolicyMode, { title: string; desc: string }> = {
  disabled: {
    title: 'Désactivée pour tout le monde',
    desc: 'Aucune vérification 2FA demandée à la connexion.',
  },
  per_employee: {
    title: 'Selon le choix par employé (Recommandé)',
    desc: 'Vous choisissez fiche par fiche qui a la 2FA Obligatoire, Optionnelle ou Désactivée.',
  },
  super_admin_only: {
    title: 'Obligatoire Super Administrateurs uniquement',
    desc: 'Tous les Super Admins doivent utiliser leur code Authenticator.',
  },
  sensitive_roles: {
    title: 'Obligatoire Rôles sensibles (Comptabilité & Paramètres)',
    desc: 'Toute personne modifiant la compta EBP ou le paramétrage doit valider par 2FA.',
  },
  all_employees: {
    title: 'Obligatoire pour toute l’équipe',
    desc: 'Chaque employé actif doit configurer et valider un code Authenticator.',
  },
};

export const SecurityPolicyAndSessionsPanel: React.FC<Props> = ({
  employees,
  isSuperAdmin,
  canWrite,
  onRefresh,
  onToast,
  setupTargetEmployee,
  onCloseSetupTarget,
}) => {
  const [policy, setPolicy] = useState<Security2faPolicyConfig>({
    mode: 'per_employee',
    issuerName: 'ERP E-Commerce',
    enforceOnEmployeeUnlock: false,
  });
  const [sessions, setSessions] = useState<EmployeeSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [showSessions, setShowSessions] = useState(false);

  // QR Enrollment modal state
  const [qrState, setQrState] = useState<{
    employee: Employee;
    setupToken: string;
    secret: string;
    otpauthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [busyEnroll, setBusyEnroll] = useState(false);

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    try {
      const [polRes, sessRes] = await Promise.all([
        apiFetch<{ policy: Security2faPolicyConfig; activeSessionsCount: number }>('/api/settings/security-policy'),
        apiFetch<EmployeeSessionRecord[]>('/api/settings/sessions'),
      ]);
      if (polRes?.policy) setPolicy(polRes.policy);
      if (Array.isArray(sessRes)) setSessions(sessRes);
    } catch {
      // ignore initial error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  const startTotpSetupForEmployee = useCallback(
    async (emp: Employee) => {
      setBusyEnroll(true);
      setRecoveryCodes(null);
      setVerifyCode('');
      try {
        const res = await apiFetch<{
          setupToken: string;
          secret: string;
          otpauthUri: string;
        }>(`/api/settings/employees/${emp.id}/totp-setup`, { method: 'POST' });
        const qrDataUrl = await QRCode.toDataURL(res.otpauthUri, { width: 200, margin: 1 });
        setQrState({
          employee: emp,
          setupToken: res.setupToken,
          secret: res.secret,
          otpauthUri: res.otpauthUri,
          qrDataUrl,
        });
      } catch (err: any) {
        onToast(err?.message || 'Impossible d’initialiser la clé 2FA.', 'error');
        onCloseSetupTarget();
      } finally {
        setBusyEnroll(false);
      }
    },
    [onToast, onCloseSetupTarget]
  );

  useEffect(() => {
    if (setupTargetEmployee) {
      void startTotpSetupForEmployee(setupTargetEmployee);
    }
  }, [setupTargetEmployee, startTotpSetupForEmployee]);

  const saveGlobalPolicy = async () => {
    setSavingPolicy(true);
    try {
      await apiFetch('/api/settings/security-policy', {
        method: 'PUT',
        body: JSON.stringify(policy),
      });
      onToast('Politique globale 2FA enregistrée.');
      await loadSecurityData();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde politique 2FA.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const confirmTotpEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrState) return;
    setBusyEnroll(true);
    try {
      const res = await apiFetch<{ ok: boolean; recoveryCodes: string[] }>(
        `/api/settings/employees/${qrState.employee.id}/totp-verify`,
        {
          method: 'POST',
          body: JSON.stringify({ setupToken: qrState.setupToken, code: verifyCode.trim() }),
        }
      );
      setRecoveryCodes(res.recoveryCodes || []);
      onToast(`2FA TOTP activée pour ${qrState.employee.firstName} ${qrState.employee.lastName}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Code à 6 chiffres invalide.', 'error');
    } finally {
      setBusyEnroll(false);
    }
  };

  const revokeOneSession = async (jti: string) => {
    try {
      await apiFetch(`/api/settings/sessions/${encodeURIComponent(jti)}/revoke`, { method: 'POST' });
      onToast('Session révoquée immédiatement à distance.');
      await loadSecurityData();
    } catch (err: any) {
      onToast(err?.message || 'Erreur révocation.', 'error');
    }
  };

  const revokeAllForEmployee = async (empId: number, label: string) => {
    try {
      const r = await apiFetch<{ revokedCount: number }>(`/api/settings/employees/${empId}/revoke-sessions`, {
        method: 'POST',
      });
      onToast(`${r.revokedCount} session(s) révoquée(s) pour ${label}.`);
      await loadSecurityData();
    } catch (err: any) {
      onToast(err?.message || 'Erreur révocation.', 'error');
    }
  };

  const activeSessions = sessions.filter(
    (s) => !s.revokedAt && new Date(s.expiresAt).getTime() > Date.now()
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Double authentification 2FA (Google / Microsoft Authenticator) &amp; Sessions actives</span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Choisissez globalement ou individuellement quel employé utilise la 2FA TOTP, et révoquez à distance tout poste connecté.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSessions((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border flex items-center gap-1.5 cursor-pointer ${
                showSessions
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Sessions actives ({activeSessions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => void loadSecurityData()}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
              title="Actualiser"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-1 border-t border-slate-100 text-xs">
          <div className="md:col-span-5">
            <label className="block font-semibold text-slate-700 mb-1">Politique globale 2FA de l’entreprise</label>
            <select
              disabled={!isSuperAdmin || !canWrite}
              value={policy.mode}
              onChange={(e) => setPolicy({ ...policy, mode: e.target.value as GlobalTwoFactorPolicyMode })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900 disabled:bg-slate-100"
            >
              {(Object.keys(POLICY_LABELS) as GlobalTwoFactorPolicyMode[]).map((k) => (
                <option key={k} value={k}>
                  {POLICY_LABELS[k].title}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">{POLICY_LABELS[policy.mode]?.desc}</p>
          </div>
          <div className="md:col-span-4">
            <label className="block font-semibold text-slate-700 mb-1">Nom affiché dans Authenticator</label>
            <input
              type="text"
              disabled={!isSuperAdmin || !canWrite}
              value={policy.issuerName}
              onChange={(e) => setPolicy({ ...policy, issuerName: e.target.value })}
              placeholder="Ma Boutique ERP"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {employees.filter((e) => e.totpEnabled).length} / {employees.length} employé(s) avec clé TOTP active.
            </p>
          </div>
          <div className="md:col-span-3 flex justify-end">
            {isSuperAdmin && canWrite && (
              <button
                type="button"
                onClick={saveGlobalPolicy}
                disabled={savingPolicy}
                className="w-full md:w-auto px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPolicy ? 'Enregistrement...' : 'Appliquer la politique 2FA'}</span>
              </button>
            )}
          </div>
        </div>

        {showSessions && (
          <div className="border-t border-slate-200 pt-3 space-y-2">
            <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span>Postes et navigateurs connectés ({sessions.length} récentes)</span>
              <span className="text-[11px] font-normal text-slate-500">
                La révocation déconnecte immédiatement le navigateur ciblé à sa prochaine action.
              </span>
            </div>
            <div className="border border-slate-200 rounded-md overflow-x-auto max-h-72">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Employé</th>
                    <th className="py-2 px-3">Appareil / IP</th>
                    <th className="py-2 px-3">2FA</th>
                    <th className="py-2 px-3">Dernière activité</th>
                    <th className="py-2 px-3">Statut</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const isExpired = new Date(s.expiresAt).getTime() <= Date.now();
                    const isRevoked = Boolean(s.revokedAt);
                    const isLive = !isRevoked && !isExpired;
                    return (
                      <tr key={s.jti} className={isLive ? 'hover:bg-slate-50' : 'bg-slate-50/50 text-slate-400'}>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{s.employeeName || s.employeeEmail}</div>
                          <div className="text-[10px] font-mono text-slate-500">{s.employeeEmail} · {s.roleName}</div>
                        </td>
                        <td className="py-2 px-3">
                          <div>{s.deviceLabel || 'Navigateur'}</div>
                          <div className="text-[10px] font-mono text-slate-500">IP: {s.ipAddress || '—'}</div>
                        </td>
                        <td className="py-2 px-3">
                          {s.twoFactorVerified ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              2FA Vérifiée
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">Standard</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[11px] font-mono">
                          {new Date(s.lastSeenAt).toLocaleString('fr-FR')}
                        </td>
                        <td className="py-2 px-3">
                          {isRevoked ? (
                            <span className="text-[11px] text-red-600 font-semibold">Révoquée ({s.revokedBy || 'Admin'})</span>
                          ) : isExpired ? (
                            <span className="text-[11px] text-slate-400">Expirée</span>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-bold">Connectée</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right space-x-2">
                          {isLive && canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => revokeOneSession(s.jti)}
                                className="px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded cursor-pointer inline-flex items-center gap-1"
                              >
                                <LogOut className="w-3 h-3" />
                                Révoquer
                              </button>
                              {s.employeeId && (
                                <button
                                  type="button"
                                  onClick={() => revokeAllForEmployee(s.employeeId!, s.employeeName || s.employeeEmail)}
                                  className="px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer"
                                  title="Déconnecter tous les appareils de cet employé"
                                >
                                  Tout déco.
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {sessions.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        Aucune session enregistrée pour le moment.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal QR Code Configuration TOTP */}
      {qrState && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-blue-700" />
                <span>Configurer la 2FA — {qrState.employee.firstName} {qrState.employee.lastName}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrState(null);
                  setRecoveryCodes(null);
                  onCloseSetupTarget();
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recoveryCodes ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Authentification TOTP activée !</span>
                </div>
                <p className="text-xs text-slate-600">
                  Remettez ces 8 codes de secours à usage unique à <strong>{qrState.employee.firstName}</strong> (affichés une seule fois) :
                </p>
                <div className="grid grid-cols-2 gap-1.5 p-3 bg-slate-50 border border-slate-200 rounded font-mono text-xs">
                  {recoveryCodes.map((c) => (
                    <div key={c} className="bg-white border border-slate-200 rounded py-1 text-center">
                      {c}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(recoveryCodes.join('\n')).catch(() => {});
                      onToast('Codes de secours copiés dans le presse-papiers.');
                    }}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copier
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQrState(null);
                      setRecoveryCodes(null);
                      onCloseSetupTarget();
                    }}
                    className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer"
                  >
                    Terminer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={confirmTotpEnrollment} className="space-y-3 text-center">
                <p className="text-xs text-slate-600 text-left">
                  Scannez ce QR Code avec <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong> ou <strong>Authy</strong> :
                </p>
                {qrState.qrDataUrl && (
                  <img
                    src={qrState.qrDataUrl}
                    alt="QR Code 2FA"
                    className="w-44 h-44 mx-auto border border-slate-200 rounded p-2 bg-white"
                  />
                )}
                <div className="text-[11px] text-slate-500">
                  Clé manuelle : <code className="font-mono font-bold text-slate-900 select-all">{qrState.secret}</code>
                </div>
                <div className="text-left">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Entrez le code à 6 chiffres affiché sur l’application pour valider :
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={8}
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-center font-mono text-base tracking-[0.3em] border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyEnroll}
                  className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
                >
                  {busyEnroll ? 'Validation...' : 'Confirmer et activer la 2FA'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

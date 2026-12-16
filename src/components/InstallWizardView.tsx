import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDrive,
  ShieldCheck,
  Store,
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Lock,
} from 'lucide-react';

export interface InstallStatusPayload {
  needsInstall: boolean;
  installed: boolean;
  isProductionHost: boolean;
  db: {
    connected: boolean;
    tableCount: number;
    error: string | null;
    migrationError?: string | null;
    provider: string;
    host: string;
    database: string;
  };
  storage: {
    configured: boolean;
    provider: string;
    host: string | null;
    bucket: string | null;
    publicBaseUrl: string | null;
  };
  nodeVersion: string;
}

interface InstallWizardViewProps {
  status: InstallStatusPayload;
  onRefreshStatus: () => Promise<void>;
  onInstalled: (payload: {
    token: string;
    employee: { id: number; email: string; firstName: string; lastName: string; roleName: string };
  }) => void;
}

export const InstallWizardView: React.FC<InstallWizardViewProps> = ({
  status,
  onRefreshStatus,
  onInstalled,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Initialisation schéma PostgreSQL
  const [initializingDb, setInitializingDb] = useState(false);
  const [dbInitResult, setDbInitResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Test Cellar S3
  const [testingS3, setTestingS3] = useState(false);
  const [s3TestResult, setS3TestResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Étape 2 : Super Administrateur
  const [adminFirstName, setAdminFirstName] = useState('');
  const [adminLastName, setAdminLastName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Étape 3 : Société & Boutique
  const [companyName, setCompanyName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [shopEmail, setShopEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [siret, setSiret] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [countryIso, setCountryIso] = useState('FR');
  const [currency, setCurrency] = useState('EUR');
  const [includeSampleData, setIncludeSampleData] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleInitDb = async () => {
    setInitializingDb(true);
    setDbInitResult(null);
    setError(null);
    try {
      const res = await fetch('/api/install/init-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await res.json();
      setDbInitResult({
        ok: Boolean(data?.ok),
        message: data?.message || data?.error || 'Opération terminée.',
      });
      await onRefreshStatus();
    } catch (err: any) {
      setDbInitResult({
        ok: false,
        message: err?.message || 'Erreur réseau lors de la création des tables PostgreSQL.',
      });
    } finally {
      setInitializingDb(false);
    }
  };

  const handleTestS3 = async () => {
    setTestingS3(true);
    setS3TestResult(null);
    try {
      const res = await fetch('/api/install/test-storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await res.json();
      setS3TestResult({
        ok: Boolean(data?.ok),
        message: data?.message || data?.error || 'Test terminé.',
      });
    } catch (err: any) {
      setS3TestResult({
        ok: false,
        message: err?.message || 'Erreur réseau lors du test Cellar S3.',
      });
    } finally {
      setTestingS3(false);
    }
  };

  const passwordChecks = {
    len: adminPassword.length >= 10,
    upper: /[A-Z]/.test(adminPassword),
    lower: /[a-z]/.test(adminPassword),
    digit: /\d/.test(adminPassword),
    match: adminPassword.length > 0 && adminPassword === adminPasswordConfirm,
  };
  const passwordValid =
    passwordChecks.len &&
    passwordChecks.upper &&
    passwordChecks.lower &&
    passwordChecks.digit &&
    passwordChecks.match;

  const handleNextFromStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!adminFirstName.trim() || !adminLastName.trim()) {
      setError('Veuillez renseigner votre prénom et votre nom.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setError('Veuillez saisir une adresse email administrateur valide.');
      return;
    }
    if (!passwordValid) {
      setError('Votre mot de passe doit respecter tous les critères de sécurité et correspondre à la confirmation.');
      return;
    }
    if (!shopEmail.trim()) {
      setShopEmail(adminEmail.trim());
    }
    setStep(3);
  };

  const handleCompleteInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!companyName.trim() || !tradeName.trim()) {
      setError('Veuillez renseigner la raison sociale et le nom commercial de votre boutique.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shopEmail.trim())) {
      setError('Veuillez saisir une adresse email de contact boutique valide.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/install/complete', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          adminFirstName: adminFirstName.trim(),
          adminLastName: adminLastName.trim(),
          adminEmail: adminEmail.trim().toLowerCase(),
          adminPassword,
          companyName: companyName.trim(),
          tradeName: tradeName.trim(),
          email: shopEmail.trim(),
          phone: phone.trim(),
          siret: siret.trim(),
          vatNumber: vatNumber.trim(),
          address: address.trim(),
          postalCode: postalCode.trim(),
          city: city.trim(),
          countryIso,
          website: typeof window !== 'undefined' ? window.location.origin : '',
          currency,
          includeSampleData,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.token) {
        throw new Error(data?.error || 'Impossible de finaliser l’installation.');
      }
      onInstalled({
        token: data.token,
        employee: data.employee,
      });
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la finalisation de l’installation.');
    } finally {
      setSubmitting(false);
    }
  };

  const dbReady = status.db.connected && status.db.tableCount >= 50;

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {/* Bandeau d'en-tête */}
        <div className="bg-[#162032] text-white px-6 py-6 sm:px-8">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-2 text-blue-300 text-xs font-semibold uppercase tracking-wider mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Assistant d’installation production</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">
                Initialisation de votre boutique e-commerce & OMS
              </h1>
            </div>
            <div className="text-right text-xs text-slate-300">
              <div>Node {status.nodeVersion}</div>
              <div>Installation unique et verrouillée</div>
            </div>
          </div>

          {/* Barre d'étapes */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              { id: 1, label: '1. Serveur & Stockage' },
              { id: 2, label: '2. Super Administrateur' },
              { id: 3, label: '3. Boutique & Lancement' },
            ].map((s) => (
              <div
                key={s.id}
                className={`px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-2 ${
                  step === s.id
                    ? 'bg-blue-600 text-white'
                    : step > s.id
                      ? 'bg-emerald-700/80 text-emerald-100'
                      : 'bg-slate-800/80 text-slate-400'
                }`}
              >
                {step > s.id ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : null}
                <span className="truncate">{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* ÉTAPE 1 : DIAGNOSTIC SERVEUR & CELLAR S3 */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Vérification de votre infrastructure</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Vérifiez que votre base PostgreSQL et votre stockage photos Cellar S3 sont bien reliés avant de créer votre compte administrateur.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {/* Carte PostgreSQL */}
                <div
                  className={`p-4 rounded-lg border ${
                    dbReady
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-amber-200 bg-amber-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Database className="w-4 h-4 text-blue-700" />
                      <span>Base PostgreSQL</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        dbReady
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {dbReady ? 'Prête' : status.db.connected ? 'Tables manquantes' : 'Erreur'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1">
                    <div>Hôte : <span className="font-mono text-slate-800">{status.db.host}</span></div>
                    <div>Base : <span className="font-mono text-slate-800">{status.db.database}</span></div>
                    <div>Tables détectées : <strong className="text-slate-900">{status.db.tableCount}</strong></div>
                    {status.db.error && <div className="text-red-700 mt-1">{status.db.error}</div>}
                    {status.db.migrationError && !dbReady && (
                      <div className="text-red-700 mt-1 break-words">
                        Détail : {status.db.migrationError}
                      </div>
                    )}
                    {status.db.connected && status.db.tableCount < 50 && (
                      <div className="mt-2 space-y-2">
                        <div className="text-amber-800">
                          Cliquez ci-dessous pour créer automatiquement les 88 tables PostgreSQL de votre boutique.
                        </div>
                        <button
                          type="button"
                          onClick={handleInitDb}
                          disabled={initializingDb}
                          className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {initializingDb ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Database className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {initializingDb
                              ? 'Création des tables en cours...'
                              : 'Créer les 88 tables PostgreSQL'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Carte Stockage Photos Cellar S3 */}
                <div
                  className={`p-4 rounded-lg border ${
                    status.storage.configured
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <HardDrive className="w-4 h-4 text-indigo-700" />
                      <span>Stockage Photos S3</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        status.storage.configured
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {status.storage.configured ? 'Cellar détecté' : 'Local / Optionnel'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1">
                    {status.storage.configured ? (
                      <>
                        <div>Serveur : <span className="font-mono text-slate-800">{status.storage.host}</span></div>
                        <div>Bucket : <span className="font-mono text-slate-800">{status.storage.bucket}</span></div>
                        <button
                          type="button"
                          onClick={handleTestS3}
                          disabled={testingS3}
                          className="mt-2 px-3 py-1.5 rounded bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {testingS3 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>{testingS3 ? 'Test en cours...' : 'Tester Cellar S3 maintenant'}</span>
                        </button>
                      </>
                    ) : (
                      <p>
                        Add-on Cellar non détecté. Liez votre add-on Cellar à l’application Node.js sur Clever Cloud pour stocker jusqu’à 100 000+ photos produits.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {dbInitResult && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    dbInitResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {dbInitResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="break-words">{dbInitResult.message}</span>
                </div>
              )}

              {s3TestResult && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    s3TestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {s3TestResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{s3TestResult.message}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void onRefreshStatus()}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md cursor-pointer"
                >
                  Actualiser le diagnostic
                </button>
                <button
                  type="button"
                  disabled={!dbReady}
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>Continuer : Compte Super Admin</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ÉTAPE 2 : COMPTE SUPER ADMINISTRATEUR */}
          {step === 2 && (
            <form onSubmit={handleNextFromStep2} className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-700" />
                  <span>Création du compte Super Administrateur</span>
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Ce compte aura tous les droits sur votre back-office. Votre mot de passe est chiffré côté serveur (scrypt) et n’est jamais stocké en clair.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom *</label>
                  <input
                    type="text"
                    required
                    value={adminFirstName}
                    onChange={(e) => setAdminFirstName(e.target.value)}
                    placeholder="Ex : Jean"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom *</label>
                  <input
                    type="text"
                    required
                    value={adminLastName}
                    onChange={(e) => setAdminLastName(e.target.value)}
                    placeholder="Ex : Dupont"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email de connexion Super Administrateur *
                </label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@votre-boutique.fr"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mot de passe fort *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Min. 10 caractères"
                      className="w-full px-3 py-2 pr-9 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Afficher ou masquer le mot de passe"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirmer le mot de passe *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={adminPasswordConfirm}
                    onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                    placeholder="Ressaisissez le mot de passe"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className={passwordChecks.len ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {passwordChecks.len ? '✓' : '•'} 10+ car.
                </div>
                <div className={passwordChecks.upper ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {passwordChecks.upper ? '✓' : '•'} 1 majuscule
                </div>
                <div className={passwordChecks.lower ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {passwordChecks.lower ? '✓' : '•'} 1 minuscule
                </div>
                <div className={passwordChecks.digit ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {passwordChecks.digit ? '✓' : '•'} 1 chiffre
                </div>
                <div className={passwordChecks.match ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {passwordChecks.match ? '✓' : '•'} Identiques
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Retour</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Continuer : Boutique</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* ÉTAPE 3 : IDENTITÉ SOCIÉTÉ & LANCEMENT */}
          {step === 3 && (
            <form onSubmit={handleCompleteInstall} className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Store className="w-5 h-5 text-blue-700" />
                  <span>Identité de votre société & boutique</span>
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Ces informations seront utilisées pour vos factures PDF, vos emails et votre vitrine (modifiables à tout moment dans Paramétrage).
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Raison sociale (Société) *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex : Ma Société SAS"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nom commercial (Boutique) *
                  </label>
                  <input
                    type="text"
                    required
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    placeholder="Ex : Ma Boutique Pro"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email de contact boutique *
                  </label>
                  <input
                    type="email"
                    required
                    value={shopEmail}
                    onChange={(e) => setShopEmail(e.target.value)}
                    placeholder="contact@votre-boutique.fr"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+33 1 23 45 67 89"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SIRET (optionnel)</label>
                  <input
                    type="text"
                    value={siret}
                    onChange={(e) => setSiret(e.target.value)}
                    placeholder="14 chiffres"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    N° TVA intracommunautaire (optionnel)
                  </label>
                  <input
                    type="text"
                    value={vatNumber}
                    onChange={(e) => setVatNumber(e.target.value)}
                    placeholder="FR..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Rue, avenue..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code postal</label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="75001"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ville</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Paris"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                  <select
                    value={countryIso}
                    onChange={(e) => setCountryIso(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="FR">France (FR)</option>
                    <option value="BE">Belgique (BE)</option>
                    <option value="CH">Suisse (CH)</option>
                    <option value="LU">Luxembourg (LU)</option>
                    <option value="DE">Allemagne (DE)</option>
                    <option value="ES">Espagne (ES)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Devise principale</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="EUR">Euro (€ EUR)</option>
                    <option value="USD">Dollar ($ USD)</option>
                    <option value="CHF">Franc Suisse (CHF)</option>
                    <option value="GBP">Livre Sterling (£ GBP)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSampleData}
                  onChange={(e) => setIncludeSampleData(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">
                    Charger 4 produits et catégories d’exemple pour tester le tunnel de commande
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Laissez décoché pour démarrer sur un catalogue 100 % vierge (aucun faux client ni fausse commande ne sera créé dans tous les cas).
                  </div>
                </div>
              </label>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={submitting}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Retour</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>{submitting ? 'Installation en cours...' : 'Finaliser et verrouiller l’installation'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

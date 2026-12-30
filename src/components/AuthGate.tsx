import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  ShieldCheck,
  Layers,
  Package,
  Globe2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Smartphone,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Copy,
} from 'lucide-react';

interface AuthGateProps {
  loading: boolean;
  onNativeLoginSuccess?: (payload: {
    token: string;
    employee: { id: number; email: string; firstName: string; lastName: string; roleName: string };
  }) => void;
}

interface PendingTwoFactorState {
  challengeToken: string;
  enrollmentRequired: boolean;
  secret?: string;
  otpauthUri?: string;
  issuerName?: string;
  employeeName?: string;
}

export const AuthGate: React.FC<AuthGateProps> = ({ loading, onNativeLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingInNative, setSigningInNative] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 2FA TOTP challenge state
  const [pending2fa, setPending2fa] = useState<PendingTwoFactorState | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [totpCode, setTotpCode] = useState('');
  const [useRecoveryMode, setUseRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState<{
    codes: string[];
    token: string;
    employee: { id: number; email: string; firstName: string; lastName: string; roleName: string };
  } | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  useEffect(() => {
    if (pending2fa?.otpauthUri) {
      QRCode.toDataURL(pending2fa.otpauthUri, { width: 200, margin: 1 })
        .then((url) => setQrDataUrl(url))
        .catch(() => setQrDataUrl(''));
    } else {
      setQrDataUrl('');
    }
  }, [pending2fa?.otpauthUri]);

  const handleNativeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningInNative(true);
    setError(null);
    try {
      const bodyPayload = pending2fa
        ? {
            challengeToken: pending2fa.challengeToken,
            ...(useRecoveryMode ? { recoveryCode: recoveryCode.trim() } : { totpCode: totpCode.trim() }),
          }
        : { email: email.trim(), password };

      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();

      if (res.ok && data?.requires2fa && data?.challengeToken) {
        setPending2fa({
          challengeToken: data.challengeToken,
          enrollmentRequired: Boolean(data.enrollmentRequired),
          secret: data.secret,
          otpauthUri: data.otpauthUri,
          issuerName: data.issuerName,
          employeeName: data.employeeName,
        });
        setTotpCode('');
        setRecoveryCode('');
        setUseRecoveryMode(false);
        return;
      }

      if (!res.ok || !data?.ok || !data?.token) {
        throw new Error(data?.error || 'Email ou mot de passe incorrect.');
      }

      setPassword('');
      setPending2fa(null);

      if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length > 0) {
        setIssuedRecovery({
          codes: data.recoveryCodes,
          token: data.token,
          employee: data.employee,
        });
        return;
      }

      onNativeLoginSuccess?.({
        token: data.token,
        employee: data.employee,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Échec de connexion administrateur.';
      setError(msg);
    } finally {
      setSigningInNative(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningInGoogle(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Échec de la connexion Google.';
      if (msg.includes('unauthorized-domain')) {
        setError(
          'Connexion Google non autorisée sur ce domaine. Utilisez votre email et mot de passe administrateur ci-dessus.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setSigningInGoogle(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
          <div className="h-6 w-48 bg-slate-200 rounded animate-pulse mb-4" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse mb-2" />
          <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse mb-6" />
          <div className="h-11 w-full bg-slate-200 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col lg:flex-row">
      {/* Colonne gauche institutionnelle sombre */}
      <div className="lg:w-5/12 bg-[#162032] text-white p-10 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-12">
            <div className="w-9 h-9 rounded-md bg-blue-600 flex items-center justify-center font-bold text-white text-sm tracking-tight">
              LD
            </div>
            <span className="font-semibold text-lg tracking-tight text-white">
              Logiciel e-commerce dropshipping
            </span>
          </div>

          <h1 className="text-3xl lg:text-4xl font-bold leading-tight text-white mb-5 max-w-md" style={{ textWrap: 'balance' }}>
            Pilotez votre catalogue, vos fournisseurs et vos commandes en un seul back-office.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed max-w-md mb-10">
            Architecture professionnelle multi-fournisseurs, multilingue et modulaire inspirée des standards e-commerce européens, connectée à PostgreSQL.
          </p>

          <div className="space-y-4 border-t border-slate-700/80 pt-8">
            <div className="flex items-start gap-3">
              <Package className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-white">Catalogue multilingue & déclinaisons EAN-13</p>
                <p className="text-xs text-slate-400">Stock interne, stock virtuel fournisseur, stock tampon et règles de marge automatiques.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-white">OMS centralisé & stockage photos Cellar S3</p>
                <p className="text-xs text-slate-400">Commandes unifiées, suivi colis, facturation PDF et médias externes prêts pour gros catalogues.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Globe2 className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-white">Assistance IA & SEO intégrée au back-office</p>
                <p className="text-xs text-slate-400">Optimisation SEO multilingue produits & catégories, mapping et réponses SAV.</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 mt-10">
          Accès administrateur sécurisé (identifiants chiffrés serveur, double authentification TOTP et SSO Google).
        </p>
      </div>

      {/* Colonne droite formulaire de connexion */}
      <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8 lg:p-10">
          {issuedRecovery ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase">
                <CheckCircle2 className="w-4 h-4" />
                <span>2FA activée avec succès</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">Enregistrez vos 8 codes de secours</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Conservez ces codes en lieu sûr : chacun permet de vous connecter une fois si vous perdez votre téléphone. Ils ne seront plus affichés.
              </p>
              <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-slate-900">
                {issuedRecovery.codes.map((c) => (
                  <div key={c} className="px-2 py-1 bg-white border border-slate-200 rounded text-center">
                    {c}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(issuedRecovery.codes.join('\n')).catch(() => {});
                  setCopiedRecovery(true);
                }}
                className="w-full py-2 border border-slate-300 rounded-md text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedRecovery ? 'Codes copiés !' : 'Copier les codes de secours'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onNativeLoginSuccess?.({
                    token: issuedRecovery.token,
                    employee: issuedRecovery.employee,
                  })
                }
                className="w-full h-11 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                J’ai sauvegardé mes codes, accéder au Back-Office
              </button>
            </div>
          ) : pending2fa ? (
            <form onSubmit={handleNativeLogin} className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-blue-700 text-xs font-semibold">
                  <Smartphone className="w-4 h-4" />
                  <span>Double authentification (2FA)</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPending2fa(null);
                    setError(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Retour
                </button>
              </div>

              <h2 className="text-xl font-bold text-slate-900">
                {pending2fa.enrollmentRequired
                  ? 'Configuration Authenticator requise'
                  : `Vérification — ${pending2fa.employeeName || email}`}
              </h2>

              {error && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              {pending2fa.enrollmentRequired && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 text-center">
                  <p className="text-xs text-slate-700 text-left">
                    Scannez ce QR Code avec <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong> ou <strong>Authy</strong>, puis saisissez le code à 6 chiffres généré :
                  </p>
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="QR Code 2FA TOTP"
                      className="w-40 h-40 mx-auto rounded border border-slate-200 bg-white p-1.5"
                    />
                  )}
                  {pending2fa.secret && (
                    <div className="text-[11px] text-slate-600">
                      Clé manuelle : <code className="font-mono font-bold text-slate-900 select-all">{pending2fa.secret}</code>
                    </div>
                  )}
                </div>
              )}

              {!useRecoveryMode ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code à 6 chiffres (application Authenticator)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    required
                    maxLength={8}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2.5 text-center text-lg tracking-[0.35em] font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code de secours (ex: A1B2C-D3E4F)
                  </label>
                  <input
                    type="text"
                    autoFocus
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="XXXXX-XXXXX"
                    className="w-full px-3 py-2.5 text-center text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={signingInNative}
                className="w-full h-11 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{signingInNative ? 'Vérification...' : 'Valider le code 2FA'}</span>
              </button>

              {!pending2fa.enrollmentRequired && (
                <button
                  type="button"
                  onClick={() => {
                    setUseRecoveryMode((v) => !v);
                    setError(null);
                  }}
                  className="w-full text-center text-xs text-blue-700 hover:underline cursor-pointer"
                >
                  {useRecoveryMode ? 'Utiliser un code à 6 chiffres Authenticator' : 'Téléphone indisponible ? Utiliser un code de secours'}
                </button>
              )}
            </form>
          ) : (
            <>
              <div className="flex items-center gap-2 text-blue-700 text-xs font-medium mb-3">
                <ShieldCheck className="w-4 h-4" />
                <span>Espace d’administration sécurisé</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">Connexion au Back-Office</h2>
              <p className="text-sm text-slate-600 mb-6">
                Connectez-vous avec votre compte administrateur ou votre compte Google autorisé.
              </p>

              {error && (
                <div className="mb-5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              {/* Connexion Email + Mot de passe (Autonome Clever Cloud / Production) */}
              <form onSubmit={handleNativeLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Adresse email administrateur
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@votre-boutique.fr"
                      autoComplete="username"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Votre mot de passe"
                      autoComplete="current-password"
                      className="w-full pl-9 pr-9 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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

                <button
                  type="submit"
                  disabled={signingInNative || signingInGoogle}
                  className="w-full h-11 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>{signingInNative ? 'Vérification en cours...' : 'Se connecter au Back-Office'}</span>
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium text-slate-400 uppercase">ou</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingInGoogle || signingInNative}
                className="w-full h-10 px-4 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/>
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10.1 0 12s.5 3.8 1.3 5.4l4-3.1z"/>
                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/>
                </svg>
                <span>{signingInGoogle ? 'Connexion Google...' : 'Continuer avec Google'}</span>
              </button>

              <p className="mt-6 text-xs text-slate-500 leading-relaxed">
                Votre session est vérifiée côté serveur à chaque requête API et protégée par signature cryptographique.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { ShieldCheck, Layers, Package, Globe2 } from 'lucide-react';

interface AuthGateProps {
  loading: boolean;
}

export const AuthGate: React.FC<AuthGateProps> = ({ loading }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Échec de la connexion Google.';
      setError(msg);
    } finally {
      setSigningIn(false);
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
                <p className="text-sm font-medium text-white">OMS centralisé & connecteurs API versionnés</p>
                <p className="text-xs text-slate-400">Commandes marketplaces unifiées, suivi colis et socle prêt pour Sunsky Online, Amazon, Cdiscount, eBay et TikTok Shop.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Globe2 className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-white">Assistance IA intégrée au back-office</p>
                <p className="text-xs text-slate-400">Optimisation SEO multilingue, mapping de catégories et réponses SAV en un clic.</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 mt-10">
          Accès administrateur sécurisé par authentification Google Firebase.
        </p>
      </div>

      {/* Colonne droite formulaire de connexion */}
      <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8 lg:p-10">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-medium mb-3">
            <ShieldCheck className="w-4 h-4" />
            <span>Espace d’administration sécurisé</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Connexion au Back-Office</h2>
          <p className="text-sm text-slate-600 mb-8">
            Connectez-vous avec votre compte Google administrateur pour accéder à votre base PostgreSQL et gérer votre boutique.
          </p>

          {error && (
            <div className="mb-5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="w-full h-11 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/>
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"/>
              <path fill="#FBBC05" d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10.1 0 12s.5 3.8 1.3 5.4l4-3.1z"/>
              <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/>
            </svg>
            <span>{signingIn ? 'Connexion en cours...' : 'Se connecter avec Google'}</span>
          </button>

          <p className="mt-6 text-xs text-slate-500 leading-relaxed">
            Votre jeton d’authentification est vérifié côté serveur à chaque requête API et n’est jamais stocké dans le navigateur.
          </p>
        </div>
      </div>
    </div>
  );
};

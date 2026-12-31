import React, { useMemo, useState } from 'react';
import {
  Building2,
  FileText,
  Sparkles,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Scale,
  CalendarClock,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { AccountingEntry, BootstrapData } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';

interface CorporateContractItem {
  id: string;
  category: 'kbis_statuts' | 'bail_loyer' | 'assurance' | 'contrat_fournisseur' | 'fiscal_social';
  title: string;
  counterparty: string;
  renewalDate: string;
  amountEur: number;
  status: 'actif' | 'a_renouveler' | 'clos';
  notes: string;
}

const DEFAULT_CONTRACTS: CorporateContractItem[] = [
  {
    id: 'corp-1',
    category: 'kbis_statuts',
    title: 'Extrait Kbis & Statuts à jour',
    counterparty: 'Greffe du Tribunal de Commerce',
    renewalDate: '2027-01-15',
    amountEur: 0,
    status: 'actif',
    notes: 'Document officiel société requis pour Amazon, Cdiscount, Stripe & myPOS.',
  },
  {
    id: 'corp-2',
    category: 'assurance',
    title: 'Assurance RC Professionnelle E-commerce',
    counterparty: 'AXA Pro / Hiscox',
    renewalDate: '2027-03-01',
    amountEur: 490,
    status: 'actif',
    notes: 'Couverture produits importés UE & dropshipping.',
  },
  {
    id: 'corp-3',
    category: 'fiscal_social',
    title: 'Déclaration TVA CA3 & Guichet Unique OSS UE',
    counterparty: 'DGFiP / Impots.gouv.fr',
    renewalDate: '2026-12-24',
    amountEur: 0,
    status: 'a_renouveler',
    notes: 'Échéance mensuelle CA3 + trimestrielle OSS UE.',
  },
];

export const EbpCorporateAndAiTab: React.FC<{
  data: BootstrapData;
  entries: AccountingEntry[];
  canWrite: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ data, entries, canWrite, onToast }) => {
  const [contracts, setContracts] = useState<CorporateContractItem[]>(DEFAULT_CONTRACTS);
  const [newContract, setNewContract] = useState({
    category: 'contrat_fournisseur' as CorporateContractItem['category'],
    title: '',
    counterparty: '',
    renewalDate: new Date().toISOString().slice(0, 10),
    amountEur: 0,
    notes: '',
  });

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // Balance Générale & Grand Livre calculés en direct sur les écritures PostgreSQL
  const balanceRows = useMemo(() => {
    const map = new Map<string, { account: string; label: string; debit: number; credit: number; count: number }>();
    for (const e of entries) {
      const prev = map.get(e.accountNumber) || {
        account: e.accountNumber,
        label: e.label || e.accountNumber,
        debit: 0,
        credit: 0,
        count: 0,
      };
      prev.debit += Number(e.debit || 0);
      prev.credit += Number(e.credit || 0);
      prev.count += 1;
      map.set(e.accountNumber, prev);
    }
    return Array.from(map.values()).sort((a, b) => a.account.localeCompare(b.account));
  }, [entries]);

  // TVA OSS UE (ventilation par pays client sur les commandes)
  const ossByCountry = useMemo(() => {
    const map = new Map<string, { iso: string; orders: number; ht: number; vat: number; ttc: number }>();
    for (const o of data.orders) {
      const iso = (o.shippingAddress?.countryIso || 'FR').toUpperCase();
      const prev = map.get(iso) || { iso, orders: 0, ht: 0, vat: 0, ttc: 0 };
      prev.orders += 1;
      prev.ht += Number(o.subtotalHt || 0);
      prev.vat += Number(o.taxTotal || 0);
      prev.ttc += Number(o.totalTtc || 0);
      map.set(iso, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.ttc - a.ttc);
  }, [data.orders]);

  const anomalies = useMemo(() => {
    const list: string[] = [];
    const totalDebit = entries.reduce((a, b) => a + Number(b.debit || 0), 0);
    const totalCredit = entries.reduce((a, b) => a + Number(b.credit || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.05) {
      list.push(
        `Écart Débit / Crédit détecté dans la balance : ${formatEur(Math.abs(totalDebit - totalCredit))}.`
      );
    }
    const unpointed = entries.filter((e) => !e.isPointed).length;
    if (unpointed > 0) {
      list.push(`${unpointed} écriture(s) comptable(s) non encore pointée(s) / lettrée(s).`);
    }
    const missingVat = data.orders.filter((o) => Number(o.totalTtc || 0) > 0 && Number(o.taxTotal || 0) === 0).length;
    if (missingVat > 0) {
      list.push(`${missingVat} commande(s) sans TVA calculée (vérifier exonération export / auto-entrepreneur).`);
    }
    return list;
  }, [entries, data.orders]);

  const handleAskAccountingAi = async (preset?: string) => {
    const q = (preset || aiQuestion).trim();
    if (!q) return;
    setAiLoading(true);
    try {
      const ctx = `Société ${data.company.companyName} (SIRET ${data.company.siret}, TVA ${data.company.vatNumber}). ${entries.length} écritures comptables, ${data.orders.length} commandes, ${ossByCountry.length} pays facturés. Anomalies: ${anomalies.join(' | ') || 'Aucune'}.`;
      const res = await apiFetch<{ answer: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          question: `[Expert-Comptable & Gestion Administrative FR/UE] ${q}`,
          contextSummary: ctx,
        }),
      });
      setAiAnswer(res.answer || '');
      if (!preset) setAiQuestion('');
    } catch (err: any) {
      onToast(err?.message || 'Erreur Assistant Comptable IA.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddContract = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContract.title.trim()) return;
    setContracts((prev) => [
      {
        id: `corp-${Date.now()}`,
        ...newContract,
        title: newContract.title.trim(),
        counterparty: newContract.counterparty.trim() || 'Partenaire',
        status: 'actif',
      },
      ...prev,
    ]);
    setNewContract({
      category: 'contrat_fournisseur',
      title: '',
      counterparty: '',
      renewalDate: new Date().toISOString().slice(0, 10),
      amountEur: 0,
      notes: '',
    });
    onToast('Document / contrat société ajouté au coffre-fort administratif.');
  };

  return (
    <div className="space-y-5">
      {/* Assistant Comptable IA & Contrôle d'anomalies */}
      <div className="bg-white border border-indigo-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-700" />
              <span>Assistant Expert-Comptable IA & Détection d’anomalies</span>
            </h3>
            <p className="text-xs text-slate-500">
              Posez vos questions PCG France, TVA CA3/OSS UE, amortissements, dropshipping Chine (IOSS) ou lancez un contrôle de cohérence.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() =>
              handleAskAccountingAi(
                'Analyse mes écritures, anomalies détectées et ventilation TVA OSS UE, puis donne-moi 4 actions prioritaires avant clôture mensuelle.'
              )
            }
            className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Auditer ma comptabilité avec l’IA</span>
          </button>
        </div>

        {anomalies.length > 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-md p-3 space-y-1 text-xs text-amber-900">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Points de vigilance détectés automatiquement ({anomalies.length})</span>
            </div>
            {anomalies.map((a, idx) => (
              <div key={idx}>• {a}</div>
            ))}
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Balance équilibrée et aucune anomalie comptable critique détectée.</span>
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            placeholder="Ex : Quel compte PCG utiliser pour les commissions Amazon / Cdiscount ou les frais douane IOSS ?"
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
          />
          <button
            type="button"
            disabled={aiLoading || !aiQuestion.trim()}
            onClick={() => handleAskAccountingAi()}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
          >
            Demander
          </button>
        </div>

        {aiAnswer && (
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
            {aiAnswer}
          </div>
        )}
      </div>

      {/* Balance Générale / Grand Livre + TVA OSS UE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-blue-700" />
              <span>Balance Générale & Synthèse Grand Livre ({balanceRows.length} comptes)</span>
            </span>
          </div>
          <div className="max-h-[300px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 sticky top-0">
                <tr>
                  <th className="py-2 px-3">Compte PCG</th>
                  <th className="py-2 px-3 text-right">Débit</th>
                  <th className="py-2 px-3 text-right">Crédit</th>
                  <th className="py-2 px-3 text-right">Solde</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {balanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-400 font-sans">
                      Synchronisez vos commandes pour alimenter la Balance Générale.
                    </td>
                  </tr>
                ) : (
                  balanceRows.map((r) => (
                    <tr key={r.account} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-900">{r.account}</td>
                      <td className="py-2 px-3 text-right">{formatEur(r.debit)}</td>
                      <td className="py-2 px-3 text-right">{formatEur(r.credit)}</td>
                      <td className="py-2 px-3 text-right font-bold text-blue-800">
                        {formatEur(r.debit - r.credit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-emerald-700" />
              <span>TVA Guichet Unique OSS UE (Ventilation par pays)</span>
            </span>
          </div>
          <div className="max-h-[300px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 sticky top-0">
                <tr>
                  <th className="py-2 px-3">Pays UE</th>
                  <th className="py-2 px-3 text-center">Cmd</th>
                  <th className="py-2 px-3 text-right">Base HT</th>
                  <th className="py-2 px-3 text-right">TVA collectée</th>
                  <th className="py-2 px-3 text-right">TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {ossByCountry.map((c) => (
                  <tr key={c.iso} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-bold text-slate-900">{c.iso}</td>
                    <td className="py-2 px-3 text-center">{c.orders}</td>
                    <td className="py-2 px-3 text-right">{formatEur(c.ht)}</td>
                    <td className="py-2 px-3 text-right text-emerald-700 font-semibold">{formatEur(c.vat)}</td>
                    <td className="py-2 px-3 text-right">{formatEur(c.ttc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Coffre-fort Administratif Société, Contrats & Échéances */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-700" />
              <span>Gestion Administrative Société, Contrats & Échéancier Fiscal/Social</span>
            </h3>
            <p className="text-xs text-slate-500">
              Centralisez vos documents juridiques (Kbis, Statuts), assurances, baux, contrats fournisseurs et échéances URSSAF / TVA / IS.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddContract} className="grid grid-cols-1 md:grid-cols-6 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
          <select
            value={newContract.category}
            onChange={(e) => setNewContract({ ...newContract, category: e.target.value as any })}
            className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          >
            <option value="kbis_statuts">Kbis / Statuts</option>
            <option value="bail_loyer">Bail / Loyer</option>
            <option value="assurance">Assurance RC Pro</option>
            <option value="contrat_fournisseur">Contrat Fournisseur / MP</option>
            <option value="fiscal_social">Échéance Fiscale / URSSAF</option>
          </select>
          <input
            type="text"
            required
            value={newContract.title}
            onChange={(e) => setNewContract({ ...newContract, title: e.target.value })}
            placeholder="Intitulé du document / contrat..."
            className="md:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          />
          <input
            type="text"
            value={newContract.counterparty}
            onChange={(e) => setNewContract({ ...newContract, counterparty: e.target.value })}
            placeholder="Organisme / Partenaire..."
            className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          />
          <input
            type="date"
            value={newContract.renewalDate}
            onChange={(e) => setNewContract({ ...newContract, renewalDate: e.target.value })}
            className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
          />
          <button
            type="submit"
            disabled={!canWrite}
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter</span>
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs">
          {contracts.map((c) => (
            <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">{c.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {c.counterparty} · Échéance : <span className="font-mono">{formatDateFr(c.renewalDate)}</span>
                    {c.amountEur > 0 ? ` · ${formatEur(c.amountEur)}/an` : ''}
                  </div>
                  {c.notes && <div className="text-[11px] text-slate-600 mt-0.5">{c.notes}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                    c.status === 'a_renouveler'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  <CalendarClock className="w-3 h-3" />
                  <span>{c.status === 'a_renouveler' ? 'À renouveler' : 'Actif'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setContracts((prev) => prev.filter((x) => x.id !== c.id))}
                  className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

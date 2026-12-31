import React, { useState } from 'react';
import {
  BootstrapData,
  Customer,
  CustomerBankRib,
  CustomerBillingAddress,
  MARKETPLACE_LABELS,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import {
  Plus,
  Trash2,
  X,
  MapPin,
  Landmark,
  KeyRound,
  User as UserIcon,
  Eye,
  EyeOff,
  Copy,
  RefreshCw,
  Mail,
  Star,
} from 'lucide-react';

export type CustomerModalTab = 'identity' | 'addresses' | 'ribs' | 'security';

const emptyBilling = (c?: Partial<Customer>): CustomerBillingAddress => ({
  firstName: c?.firstName || '',
  lastName: c?.lastName || '',
  company: c?.company || '',
  phone: c?.phone || '',
  address: '',
  postalCode: '',
  city: '',
  countryIso: c?.countryIso || 'FR',
});

interface CustomerEditModalProps {
  customer: Partial<Customer>;
  initialTab?: CustomerModalTab;
  data: BootstrapData;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const CustomerEditModal: React.FC<CustomerEditModalProps> = ({
  customer,
  initialTab = 'identity',
  data,
  onClose,
  onSaved,
  onToast,
}) => {
  const [modalCustomer, setModalCustomer] = useState<Partial<Customer>>(() => ({
    ...customer,
    hasSeparateBillingAddress: Boolean(customer.hasSeparateBillingAddress),
    billingAddress: customer.billingAddress || null,
    bankRibs: Array.isArray(customer.bankRibs) ? customer.bankRibs : [],
  }));
  const [modalTab, setModalTab] = useState<CustomerModalTab>(initialTab);
  const [saving, setSaving] = useState(false);

  const [newRib, setNewRib] = useState<{
    label: string;
    accountHolder: string;
    bankName: string;
    iban: string;
    bic: string;
    isDefault: boolean;
  }>({
    label: '',
    accountHolder: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
    bankName: '',
    iban: '',
    bic: '',
    isDefault: !(customer.bankRibs && customer.bankRibs.length > 0),
  });

  const [pwdInput, setPwdInput] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [sendPwdEmail, setSendPwdEmail] = useState(true);
  const [pwdSaving, setPwdSaving] = useState(false);

  const generateLocalStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const arr = new Uint32Array(12);
    window.crypto.getRandomValues(arr);
    const out = Array.from(arr, (n) => chars[n % chars.length]).join('');
    setPwdInput(out);
    setShowPwd(true);
  };

  const handleAddRib = () => {
    if (!newRib.label.trim() || !newRib.accountHolder.trim() || newRib.iban.replace(/\s+/g, '').length < 8) {
      onToast('Veuillez renseigner au minimum un libellé, un titulaire et un IBAN valide.', 'error');
      return;
    }
    const existing = Array.isArray(modalCustomer.bankRibs) ? modalCustomer.bankRibs : [];
    const created: CustomerBankRib = {
      id: `rib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: newRib.label.trim(),
      accountHolder: newRib.accountHolder.trim(),
      bankName: newRib.bankName.trim(),
      iban: newRib.iban.trim().toUpperCase(),
      bic: newRib.bic.trim().toUpperCase(),
      isDefault: newRib.isDefault || existing.length === 0,
      createdAt: new Date().toISOString(),
    };
    const nextRibs = created.isDefault
      ? [...existing.map((r) => ({ ...r, isDefault: false })), created]
      : [...existing, created];
    setModalCustomer({ ...modalCustomer, bankRibs: nextRibs });
    setNewRib({
      label: '',
      accountHolder: `${modalCustomer.firstName || ''} ${modalCustomer.lastName || ''}`.trim(),
      bankName: '',
      iban: '',
      bic: '',
      isDefault: false,
    });
    onToast(`RIB « ${created.label} » ajouté (cliquez sur Enregistrer pour sauvegarder la fiche).`);
  };

  const handleRemoveRib = (ribId: string) => {
    const nextRibs = (modalCustomer.bankRibs || []).filter((r) => r.id !== ribId);
    setModalCustomer({ ...modalCustomer, bankRibs: nextRibs });
  };

  const handleSetDefaultRib = (ribId: string) => {
    const nextRibs = (modalCustomer.bankRibs || []).map((r) => ({ ...r, isDefault: r.id === ribId }));
    setModalCustomer({ ...modalCustomer, bankRibs: nextRibs });
  };

  const handleApplyCustomerPassword = async (mode: 'custom' | 'generate') => {
    if (!modalCustomer?.id) return;
    if (mode === 'custom' && pwdInput.trim().length < 6) {
      onToast('Le mot de passe doit contenir au moins 6 caractères.', 'error');
      return;
    }
    setPwdSaving(true);
    try {
      const res = await apiFetch<{
        updated: boolean;
        generatedPassword?: string;
        emailSent: boolean;
        emailTarget: string;
        passwordUpdatedAt: string;
      }>(`/api/customers/${modalCustomer.id}/password`, {
        method: 'POST',
        body: JSON.stringify({
          mode,
          password: mode === 'custom' ? pwdInput.trim() : undefined,
          sendEmail: sendPwdEmail,
        }),
      });
      if (res.generatedPassword) {
        setPwdInput(res.generatedPassword);
        setShowPwd(true);
      }
      setModalCustomer((prev) => ({
        ...prev,
        hasPassword: true,
        passwordUpdatedAt: res.passwordUpdatedAt,
      }));
      onToast(
        res.emailSent
          ? `Mot de passe mis à jour et envoyé par email à ${res.emailTarget}.`
          : 'Mot de passe mis à jour (sans envoi email).'
      );
      await onSaved();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const hasSep = Boolean(modalCustomer.hasSeparateBillingAddress);
      const payload: Record<string, any> = {
        firstName: modalCustomer.firstName || '',
        lastName: modalCustomer.lastName || '',
        email: modalCustomer.email || '',
        phone: modalCustomer.phone || '',
        company: modalCustomer.company || '',
        marketplaceSource: modalCustomer.marketplaceSource || 'boutique_directe',
        marketplaceCustomerId: modalCustomer.marketplaceCustomerId || '',
        address: modalCustomer.address || '',
        postalCode: modalCustomer.postalCode || '',
        city: modalCustomer.city || '',
        countryIso: modalCustomer.countryIso || 'FR',
        hasSeparateBillingAddress: hasSep,
        billingAddress: hasSep ? modalCustomer.billingAddress || emptyBilling(modalCustomer) : null,
        bankRibs: Array.isArray(modalCustomer.bankRibs) ? modalCustomer.bankRibs : [],
        notes: modalCustomer.notes || '',
        isActive: modalCustomer.isActive !== false,
      };
      if (pwdInput.trim().length >= 6) {
        payload.newPassword = pwdInput.trim();
        payload.sendPasswordEmail = sendPwdEmail;
      }

      if (modalCustomer.id) {
        await apiFetch(`/api/customers/${modalCustomer.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(
          payload.newPassword && sendPwdEmail
            ? 'Fiche client mise à jour et mot de passe envoyé par email.'
            : 'Fiche client mise à jour.'
        );
      } else {
        await apiFetch('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast(
          payload.newPassword && sendPwdEmail
            ? 'Fiche client créée et mot de passe envoyé par email.'
            : 'Fiche client créée.'
        );
      }
      await onSaved();
      onClose();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full overflow-hidden my-auto shadow-xl"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {modalCustomer.id ? `Modifier le client — ${modalCustomer.firstName} ${modalCustomer.lastName}` : 'Créer un nouveau client'}
            </h3>
            <p className="text-[11px] text-slate-500">
              Source : {MARKETPLACE_LABELS[modalCustomer.marketplaceSource || 'boutique_directe'] || modalCustomer.marketplaceSource}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Onglets de la fiche client */}
        <div className="px-5 pt-2.5 border-b border-slate-200 flex flex-wrap gap-1 bg-white">
          {(
            [
              { id: 'identity', label: 'Identité & Source', icon: UserIcon },
              { id: 'addresses', label: 'Adresses (Livraison / Facturation)', icon: MapPin },
              { id: 'ribs', label: `RIB bancaire (${modalCustomer.bankRibs?.length || 0})`, icon: Landmark },
              { id: 'security', label: 'Accès & Mot de passe', icon: KeyRound },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setModalTab(t.id)}
                className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                  modalTab === t.id
                    ? 'border-blue-700 text-blue-700 bg-blue-50/40'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto text-xs">
          {/* ONGLET 1 : IDENTITÉ & SOURCE */}
          {modalTab === 'identity' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Prénom *</label>
                <input
                  required
                  name="admin-customer-first-name"
                  autoComplete="off"
                  value={modalCustomer.firstName || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, firstName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Nom *</label>
                <input
                  required
                  name="admin-customer-last-name"
                  autoComplete="off"
                  value={modalCustomer.lastName || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, lastName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Email *</label>
                <input
                  required
                  type="email"
                  name="admin-customer-email"
                  autoComplete="off"
                  value={modalCustomer.email || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Téléphone</label>
                <input
                  type="tel"
                  inputMode="tel"
                  name="admin-customer-phone"
                  autoComplete="off"
                  value={modalCustomer.phone && !modalCustomer.phone.includes('@') ? modalCustomer.phone : ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Société</label>
                <input
                  name="admin-customer-company"
                  autoComplete="off"
                  value={modalCustomer.company || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, company: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Source d’origine (Site, Sur place, Marketplace)</label>
                <select
                  value={modalCustomer.marketplaceSource || 'boutique_directe'}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, marketplaceSource: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white font-medium"
                >
                  {Object.entries(MARKETPLACE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 font-medium mb-1">Identifiant client externe (Marketplace)</label>
                <input
                  placeholder="Ex: AMZ-BUYER-88412"
                  value={modalCustomer.marketplaceCustomerId || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, marketplaceCustomerId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 font-medium mb-1">Notes internes client</label>
                <textarea
                  rows={2}
                  value={modalCustomer.notes || ''}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 font-medium text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={modalCustomer.isActive !== false}
                  onChange={(e) => setModalCustomer({ ...modalCustomer, isActive: e.target.checked })}
                />
                <span>Compte client activé</span>
              </label>
            </div>
          )}

          {/* ONGLET 2 : ADRESSE DE LIVRAISON + ADRESSE DE FACTURATION SÉPARÉE */}
          {modalTab === 'addresses' && (
            <div className="space-y-4">
              <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-3">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-700" />
                  <span>Adresse de livraison principale</span>
                </h4>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Adresse complète (rue, bâtiment, étage)</label>
                  <input
                    name="admin-customer-address"
                    autoComplete="off"
                    value={modalCustomer.address || ''}
                    onChange={(e) => setModalCustomer({ ...modalCustomer, address: e.target.value })}
                    placeholder="Ex: 14 Rue de la Paix"
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Code postal</label>
                    <input
                      name="admin-customer-postal"
                      autoComplete="off"
                      value={modalCustomer.postalCode || ''}
                      onChange={(e) => setModalCustomer({ ...modalCustomer, postalCode: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Ville</label>
                    <input
                      name="admin-customer-city"
                      autoComplete="off"
                      value={modalCustomer.city || ''}
                      onChange={(e) => setModalCustomer({ ...modalCustomer, city: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Pays</label>
                    <select
                      value={modalCustomer.countryIso || 'FR'}
                      onChange={(e) => setModalCustomer({ ...modalCustomer, countryIso: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white font-mono"
                    >
                      {data.countries.map((co) => (
                        <option key={co.id} value={co.isoCode}>{co.isoCode} — {co.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md border border-indigo-200 bg-indigo-50/50">
                <div>
                  <p className="font-semibold text-indigo-950">Adresse de facturation</p>
                  <p className="text-[11px] text-indigo-800/80">
                    {modalCustomer.hasSeparateBillingAddress
                      ? 'Une adresse de facturation distincte est activée pour ce client et ses documents PDF.'
                      : 'Non renseignée : l’adresse de livraison fait automatiquement office d’adresse de facturation.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !modalCustomer.hasSeparateBillingAddress;
                    setModalCustomer({
                      ...modalCustomer,
                      hasSeparateBillingAddress: next,
                      billingAddress: next
                        ? modalCustomer.billingAddress || emptyBilling(modalCustomer)
                        : null,
                    });
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    modalCustomer.hasSeparateBillingAddress
                      ? 'bg-white border border-red-200 text-red-700 hover:bg-red-50'
                      : 'bg-indigo-700 hover:bg-indigo-800 text-white'
                  }`}
                >
                  {modalCustomer.hasSeparateBillingAddress
                    ? 'Utiliser l’adresse de livraison'
                    : '+ Ajouter adresse de facturation'}
                </button>
              </div>

              {modalCustomer.hasSeparateBillingAddress && (
                <div className="p-4 border border-indigo-200 rounded-md bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-indigo-900">Coordonnées complètes de facturation</h4>
                    <button
                      type="button"
                      onClick={() =>
                        setModalCustomer({
                          ...modalCustomer,
                          billingAddress: {
                            firstName: modalCustomer.firstName || '',
                            lastName: modalCustomer.lastName || '',
                            company: modalCustomer.company || '',
                            phone: modalCustomer.phone || '',
                            address: modalCustomer.address || '',
                            postalCode: modalCustomer.postalCode || '',
                            city: modalCustomer.city || '',
                            countryIso: modalCustomer.countryIso || 'FR',
                          },
                        })
                      }
                      className="text-[11px] text-indigo-700 hover:underline font-medium cursor-pointer"
                    >
                      Pré-remplir depuis la livraison
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Prénom (Facturation)</label>
                      <input
                        name="admin-customer-billing-first-name"
                        autoComplete="off"
                        value={modalCustomer.billingAddress?.firstName || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), firstName: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Nom (Facturation)</label>
                      <input
                        name="admin-customer-billing-last-name"
                        autoComplete="off"
                        value={modalCustomer.billingAddress?.lastName || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), lastName: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Société / Raison sociale</label>
                      <input
                        name="admin-customer-billing-company"
                        autoComplete="off"
                        value={modalCustomer.billingAddress?.company || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), company: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Téléphone (Facturation)</label>
                      <input
                        type="tel"
                        inputMode="tel"
                        name="admin-customer-billing-phone"
                        autoComplete="off"
                        value={
                          modalCustomer.billingAddress?.phone && !modalCustomer.billingAddress.phone.includes('@')
                            ? modalCustomer.billingAddress.phone
                            : ''
                        }
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), phone: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-slate-600 font-medium mb-1">Adresse de facturation *</label>
                      <input
                        required={Boolean(modalCustomer.hasSeparateBillingAddress)}
                        name="admin-customer-billing-address"
                        autoComplete="off"
                        value={modalCustomer.billingAddress?.address || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), address: e.target.value },
                          })
                        }
                        placeholder="Numéro, rue, siège social..."
                        className="w-full px-3 py-2 border border-slate-300 rounded"
                      />
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <input
                        name="admin-customer-billing-postal"
                        autoComplete="off"
                        placeholder="Code postal"
                        value={modalCustomer.billingAddress?.postalCode || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), postalCode: e.target.value },
                          })
                        }
                        className="px-2.5 py-2 border border-slate-300 rounded"
                      />
                      <input
                        name="admin-customer-billing-city"
                        autoComplete="off"
                        placeholder="Ville"
                        value={modalCustomer.billingAddress?.city || ''}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), city: e.target.value },
                          })
                        }
                        className="px-2.5 py-2 border border-slate-300 rounded"
                      />
                      <select
                        value={modalCustomer.billingAddress?.countryIso || 'FR'}
                        onChange={(e) =>
                          setModalCustomer({
                            ...modalCustomer,
                            billingAddress: { ...(modalCustomer.billingAddress || emptyBilling(modalCustomer)), countryIso: e.target.value },
                          })
                        }
                        className="px-2.5 py-2 border border-slate-300 rounded bg-white font-mono"
                      >
                        {data.countries.map((co) => (
                          <option key={co.id} value={co.isoCode}>{co.isoCode} — {co.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ONGLET 3 : RIB BANCAIRE */}
          {modalTab === 'ribs' && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-900">
                Enregistrez autant de RIB bancaires que nécessaire avec un libellé explicite. Ils seront immédiatement disponibles dans le détail des commandes lors d’un statut de remboursement par virement bancaire.
              </div>

              {(modalCustomer.bankRibs || []).length > 0 ? (
                <div className="space-y-2">
                  {(modalCustomer.bankRibs || []).map((rib) => (
                    <div key={rib.id} className="p-3 border border-slate-200 rounded-md flex items-start justify-between gap-3 bg-white">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{rib.label}</span>
                          {rib.isDefault && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              Par défaut
                            </span>
                          )}
                        </div>
                        <p className="text-slate-700">
                          Titulaire : <strong>{rib.accountHolder}</strong>
                          {rib.bankName ? ` · Banque : ${rib.bankName}` : ''}
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 break-all">
                          IBAN : {rib.iban} {rib.bic ? ` · BIC : ${rib.bic}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!rib.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultRib(rib.id)}
                            className="p-1.5 text-slate-400 hover:text-amber-600 rounded cursor-pointer"
                            title="Définir comme RIB par défaut"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveRib(rib.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Retirer ce RIB"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center py-4 text-slate-400 border border-dashed border-slate-200 rounded">
                  Aucun RIB bancaire enregistré pour ce client.
                </p>
              )}

              <div className="p-4 border border-slate-200 rounded-md bg-slate-50 space-y-3">
                <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-blue-700" />
                  <span>Ajouter un RIB bancaire</span>
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Libellé du RIB *</label>
                    <input
                      placeholder="Ex: Compte perso BNP, Compte pro Qonto"
                      value={newRib.label}
                      onChange={(e) => setNewRib({ ...newRib, label: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Titulaire du compte *</label>
                    <input
                      placeholder="Nom / Raison sociale"
                      value={newRib.accountHolder}
                      onChange={(e) => setNewRib({ ...newRib, accountHolder: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-slate-600 font-medium mb-1">IBAN *</label>
                    <input
                      placeholder="FR76 3000 4000 0312 3456 7890 143"
                      value={newRib.iban}
                      onChange={(e) => setNewRib({ ...newRib, iban: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">BIC / SWIFT</label>
                    <input
                      placeholder="BNPAFRPPXXX"
                      value={newRib.bic}
                      onChange={(e) => setNewRib({ ...newRib, bic: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Établissement bancaire</label>
                    <input
                      placeholder="BNP Paribas, Crédit Agricole..."
                      value={newRib.bankName}
                      onChange={(e) => setNewRib({ ...newRib, bankName: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRib.isDefault}
                      onChange={(e) => setNewRib({ ...newRib, isDefault: e.target.checked })}
                    />
                    <span>Définir comme RIB principal</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddRib}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter ce RIB à la fiche</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ONGLET 4 : ACCÈS & MOT DE PASSE CLIENT */}
          {modalTab === 'security' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-900">État du mot de passe vitrine</p>
                  <p className="text-[11px] text-slate-500">
                    {modalCustomer.hasPassword
                      ? `Un mot de passe sécurisé (chiffré) est défini${modalCustomer.passwordUpdatedAt ? ` · Mis à jour le ${formatDateFr(modalCustomer.passwordUpdatedAt)}` : ''}.`
                      : 'Aucun mot de passe défini pour le moment sur ce compte.'}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    modalCustomer.hasPassword
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {modalCustomer.hasPassword ? 'Protégé' : 'Sans mot de passe'}
                </span>
              </div>

              <div className="space-y-3 p-4 border border-slate-200 rounded-md">
                <label className="block text-slate-700 font-semibold">
                  Créer ou modifier le mot de passe du client
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      value={pwdInput}
                      onChange={(e) => setPwdInput(e.target.value)}
                      placeholder="Saisissez un nouveau mot de passe (min. 6 caractères)..."
                      className="w-full px-3 py-2 pr-16 border border-slate-300 rounded font-mono"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowPwd(!showPwd)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title={showPwd ? 'Masquer' : 'Afficher'}
                      >
                        {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      {pwdInput && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(pwdInput);
                            onToast('Mot de passe copié dans le presse-papiers.');
                          }}
                          className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer"
                          title="Copier le mot de passe"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={generateLocalStrongPassword}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 rounded font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Générer</span>
                  </button>
                </div>

                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendPwdEmail}
                    onChange={(e) => setSendPwdEmail(e.target.checked)}
                  />
                  <Mail className="w-3.5 h-3.5 text-blue-700" />
                  <span>Envoyer automatiquement le mot de passe par email au client ({modalCustomer.email || 'email'})</span>
                </label>

                {modalCustomer.id ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={pwdSaving || !pwdInput.trim()}
                      onClick={() => handleApplyCustomerPassword('custom')}
                      className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {pwdSaving ? 'Application...' : 'Appliquer ce mot de passe'}
                    </button>
                    <button
                      type="button"
                      disabled={pwdSaving}
                      onClick={() => handleApplyCustomerPassword('generate')}
                      className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Générer côté serveur & {sendPwdEmail ? 'envoyer par email' : 'enregistrer'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Le mot de passe saisi sera enregistré et chiffré automatiquement lors de la création de la fiche client.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer">
            Annuler
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50 cursor-pointer">
            {saving ? 'Enregistrement...' : 'Enregistrer la fiche client'}
          </button>
        </div>
      </form>
    </div>
  );
};

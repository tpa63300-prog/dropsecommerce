# Feuille de Route — Logiciel E-commerce / Dropshipping OMS

> **Règle de gestion convenue avec le propriétaire :**
> - Mot-clé déclencheur : dès que le propriétaire écrit **`roadmap`**, lister clairement **ce qui est fait et validé** puis **ce qui reste à faire**.
> - Lorsqu’une étape est **intégrée ET validée ensemble**, la **supprimer** de la section « Reste à faire » et l’archiver en une ligne dans la section « Fait et validé ».

---

## ✅ Fait et validé
- **[P3-1] Extension du Centre Tâches CRON (v2.1.0)** : déclencheur interne automatique optionnel (sans crontab externe) + extension aux tâches Fournisseurs Dropshipping (stocks/marges), Flux Google/Sitemap, et passerelles prêtes pour Relances paniers abandonnés & Alertes retour en stock. *(1 / 11)*
- **[P3-2] Sauvegarde 1-clic & Import / Export CSV complet (`system_backup_restore` v2.0.0)** : vrai dump SQL INSERT PostgreSQL + snapshot JSON complet, stockage disque serveur retéléchargeable, restauration sélective multi-tables, exports CSV/Excel 1-clic (Produits, Clients, Commandes, Fournisseurs, Écritures comptables) et import CSV Produits & Clients. *(2 / 11)*
- **[P1-1] Envoi réel d’emails natif (SMTP Nodemailer + APIs Brevo / Resend / Mailgun)** : moteur transactionnel serveur avec secrets masqués, interface admin complète + bouton d’email de test + journal des envois, connecté aux vérifications email, mots de passe oubliés, confirmations de commande, changements de statut/suivi colis et réponses SAV (mode aperçu conservé tant qu’aucun fournisseur n’est activé). *(3 / 11)*
- **[P1-2] Passerelles de paiement réelles + Webhooks sécurisés (`pay_stripe` v2.2.0, `pay_paypal` v3.3.0, `pay_mollie` v2.2.0 + `mypos_payment` v2.0.0)** : création réelle de sessions Stripe Checkout, commandes/captures PayPal REST v2 et paiements Mollie API v2, tests de connexion API live, vérification serveur au retour client et webhooks cryptographiquement vérifiés (`/api/webhooks/modules/pay_stripe`, `pay_paypal`, `pay_mollie`, `mypos_payment`). *(4 / 11)*
- **[P1-3] Conformité légale obligatoire au tunnel de commande (Droit FR / UE)** : case CGV obligatoire distincte du RGPD validée côté client et côté serveur avec lecteur légal intégré sans perte du panier + 4 pages légales pré-remplies et éditables en admin (Mentions légales, CGV, Droit de rétractation 14 jours, Politique RGPD) publiées en pied de page. *(5 / 11)*
- **[P1-4] Documents officiels PDF téléchargeables côté Client & Invité** : génération réelle de PDF A4 (Facture, Bon de commande, Bon de livraison, Avoir) téléchargeables en 1 clic depuis *Mon Compte → Mes commandes* et depuis le *Suivi de commande Invité*, avec facturation automatique à la validation du paiement. *(6 / 11)*
- **[P2-3] Liste d’envies / Produits Favoris (Wishlist) Invité & Compte Client** : bouton cœur sur toutes les cartes et fiches produits, raccourci compteur dans le header, onglet dédié *Favoris* accessible sans connexion (stockage local invité) et en compte client (persistance PostgreSQL avec fusion automatique à la connexion). *(7 / 11)*
- **[P2-1] Demande de retour / SAV en libre-service côté Client & Invité (RMA)** : bouton « Demander un retour / SAV » + suivi des dossiers RMA en temps réel sur chaque commande dans *Mon Compte* et dans le *Suivi Invité*, sélection des articles/quantités, motif, solution souhaitée, photo justificative optionnelle, création automatique en base du dossier RMA (`sav_rma_returns`) + ticket lié (`sav_tickets`) dans le Centre SAV admin et envoi réel d’un email de confirmation client. *(8 / 11)*
- **[P2-2] Alerte « Prévenez-moi dès le retour en stock »** : formulaire d’inscription email sur les fiches produits en rupture de stock côté vitrine, gestion complète dans *Catalogue → Alertes retour en stock* (compteurs, filtres, envoi manuel ou groupé, suppression) et déclenchement automatique réel des emails de notification dès qu’un produit repasse en stock (mise à jour produit + tâche CRON `back_in_stock_alerts`). *(9 / 11)*
- **[P2-4] Relance automatique des paniers abandonnés (natif)** : capture en temps réel des paniers vitrine (client connecté ou email saisi au checkout) en base PostgreSQL, marquage automatique « Récupéré » dès validation de commande, restauration en 1 clic par lien sécurisé (`?recoverCart=...`), tableau de bord natif dans *Commandes → Paniers abandonnés* (KPIs, scénario CRON configurable, délai, objet/corps d’email, code promo incitatif, relance manuelle ou groupée via envoi email réel) et raccordement natif à la tâche CRON `abandoned_cart_reminders`. *(10 / 11)*

---

## ⏳ Reste à faire

## Priorité 3 — Finitions Pro & Commercialisation SaaS

### [P3-3] Assistant d’installation propre + Accès Admin sécurisé (Phase Finale)
- *Plan détaillé déjà enregistré dans `/docs/INSTALLER_PLAN.md`.*
- Assistant étape par étape (6 étapes) au premier lancement : langue/société, compte admin, URL secrète du back-office générée automatiquement (`/bo-xxxxxx`), choix du thème, installation propre avec majorité des modules désactivés, page de connexion admin sécurisée (anti brute-force).
- À construire uniquement lorsque le développement fonctionnel sera déclaré 100 % terminé.

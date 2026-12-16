# Plan du Système d’Installation Propre (Phase Finale)

> À implémenter lorsque le développement fonctionnel du logiciel sera considéré comme terminé par le propriétaire du projet.

## 1. Principe de l’assistant `/install` (auto-verrouillé)
- Au premier démarrage sur une base vierge (`isInstalled = false` ou aucun super-administrateur présent), toute requête redirige automatiquement vers `/install`.
- Une fois l’installation finalisée, le verrou permanent (`isInstalled = true`) est persisté en base PostgreSQL et la route `/install` est définitivement désactivée côté serveur (renvoie `404` / redirige vers la boutique) pour empêcher toute réinstallation non autorisée.
- Séparation stricte entre :
  - **Seed minimal de production (installation propre)** : uniquement les statuts essentiels, langues/devises de base, règles fiscales de base, zéro fausse commande / zéro faux client.
  - **Mode Démonstration optionnel** : case à cocher facultative pour installer quelques produits exemples.

## 2. Les 6 étapes de l’assistant d’installation
1. **Diagnostic & Base de données** : vérification automatique de PostgreSQL, des variables serveur et initialisation propre du schéma.
2. **Identité de la boutique** : nom commercial, raison sociale, pays, devise par défaut, langue principale, email de contact, logo (optionnel) et choix *Boutique vierge (recommandé)* vs *Produits exemples*.
3. **Choix du thème visuel** : sélection parmi les thèmes Vitrine avec aperçu immédiat.
4. **Compte Super-Administrateur & URL secrète Back-Office** :
   - Email + mot de passe fort du fondateur (hachage `scrypt` côté serveur).
   - Génération automatique d’un chemin d’administration aléatoire et personnalisable (ex. `/bo-8x4k9m`), enregistré en base ; les chemins standards comme `/admin` renvoient une `404`.
5. **Installation propre des modules (majorité désactivée par défaut)** :
   - **Socle activé par défaut** : Catalogue, Commandes, Clients, Paiement de base, Expédition de base, RGPD.
   - **Modules avancés installés mais désactivés** : Dropshipping multi-fournisseurs, Marketplaces, Studio Vidéo IA, Relances, SEO avancé, Fidélité, Multi-devises, etc. (activables en 1 clic ensuite ou par pack/licence SaaS).
6. **Récapitulatif & Lancement** : affichage du lien secret Back-Office avec bouton « Copier », envoi récapitulatif par email, verrouillage définitif de `/install`, et accès direct vers la boutique ou la connexion Admin.

## 3. Page de connexion Admin sécurisée (`/bo-xxxxxx`)
- Accessible uniquement via l’URL secrète générée lors de l’installation.
- Protection anti-force brute (blocage temporaire après 5 échecs + journalisation IP dans les logs employés).
- Sessions sécurisées côté serveur avec expiration d’inactivité et déconnexion globale.
- Double authentification (2FA par code email ou appli Authenticator) en option + récupération « Mot de passe oublié » dédiée aux administrateurs.

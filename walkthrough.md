# Security Summary

## Hardening Controls Implemented
1. **Storefront Customer Profile & Wishlist Verification (`src/server/extendedRoutes.ts`)**:
   - Enforced strict authentication on `POST /api/storefront/wishlist/sync` and `PUT /api/storefront/customer-profile`: when an account has a `passwordHash`, a valid password or active verification is required; when passwordless, verified email status or verified order reference ownership is enforced before reading or updating customer data.
2. **Dedicated Persistent AES Backup Key (`src/server/adminModulesRoutes.ts`)**:
   - Removed the static fallback encryption secret for encrypted backups and replaced it with a per-workspace 32-byte cryptographically random secret generated via `crypto.randomBytes(32)` and stored in `companySettings.workspaceModulesConfig._backupEncryptionKey` (when `BACKUP_ENCRYPTION_KEY` env var is unset).
3. **EBP Accounting & Search RBAC Isolation + Period Immutability (`src/server/advancedRoutes.ts`, `src/middleware/auth.ts`, `src/components/SettingsView.tsx`, `src/App.tsx`)**:
   - Added dedicated `'accounting'` permission section to RBAC and enforced `enforceAccountingPermission(req, res, action)` across every `/api/accounting/*` endpoint (`read`, `write`, `delete`), separating financial data access from general settings.
   - Filtered `GET /api/search` queries through `hasPermission(req, ...)` checks so employees only receive results from permitted sections (`catalog`, `suppliers`, `orders`, `customers`) and expanded catalog matching to `supplierSku`, `mpn`, `supplierMpn`, and French product names.
   - Enforced period locking (`PUT /api/accounting/period-lock`, `closedUntil`) and immutability checks on exported (`status === 'exporte'`) or closed-period entries across `POST`, `PUT`, and `DELETE`, plus balanced double-entry validation (`|Debit - Credit| < 0.01`) in `POST /api/accounting/entries/piece`.
4. **Public HTTPS Probe Safeguards in Weekly Module API Monitor (`src/server/moduleApiMonitor.ts`)**:
   - Added `validateSafePublicProbeUrl` DNS and IP resolution checks preventing probes to private, loopback, link-local, or non-HTTP(S) targets (`redirect: 'manual'`, strict timeouts).

## PoC Verification
- Verified TypeScript compilation and ESLint clean build.
- Verified PostgreSQL startup migration (`runProductionMigrations()`) applies `products.supplier_sku` and performance indexes unconditionally.
- Verified `/api/accounting/overview` enforces RBAC access control, `PUT /api/storefront/customer-profile` rejects unverified email-only requests, and `moduleApiMonitor.ts` checks real endpoints without synthesizing placeholder updates.

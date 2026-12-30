import express from 'express';
import { z } from 'zod';
import { eq, desc, asc, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  orders,
  orderItems,
  orderStatuses,
  orderHistory,
  carriers,
  customers,
  products,
  productVariants,
  productImages,
  pickingWaves,
  type WaveCartSlot,
  type WavePickLine,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

function compareDepotLocation(a: string, b: string): number {
  const la = (a || '').trim();
  const lb = (b || '').trim();
  if (!la && lb) return 1;
  if (la && !lb) return -1;
  return la.localeCompare(lb, 'fr', { numeric: true, sensitivity: 'base' });
}

function recalcWaveMetrics(
  cartSlots: WaveCartSlot[],
  pickLines: WavePickLine[]
): { cartSlots: WaveCartSlot[]; pickLines: WavePickLine[]; totalUnits: number; pickedUnits: number } {
  // Recompute slot pickedCount strictly from allocated lines
  const pickedPerOrder = new Map<number, number>();
  const hasShortagePerOrder = new Set<number>();
  let totalUnits = 0;
  let pickedUnits = 0;

  for (const line of pickLines) {
    totalUnits += Number(line.totalQty || 0);
    pickedUnits += Number(line.pickedQty || 0);
    for (const s of line.slots) {
      pickedPerOrder.set(s.orderId, (pickedPerOrder.get(s.orderId) || 0) + Number(s.qtyPicked || 0));
      if (line.shortageQty > 0 && s.qtyPicked < s.qtyNeeded) {
        hasShortagePerOrder.add(s.orderId);
      }
    }
  }

  const nextSlots: WaveCartSlot[] = cartSlots.map((slot) => {
    const pCount = pickedPerOrder.get(slot.orderId) || 0;
    const isShort = hasShortagePerOrder.has(slot.orderId);
    const status: WaveCartSlot['status'] =
      isShort
        ? 'anomalie'
        : pCount >= slot.itemsCount && slot.itemsCount > 0
          ? 'pret'
          : pCount > 0
            ? 'en_cours'
            : 'en_attente';
    return {
      ...slot,
      pickedCount: pCount,
      status,
    };
  });

  return { cartSlots: nextSlots, pickLines, totalUnits, pickedUnits };
}

export function createWavePickingAdminRouter(
  enforcePermission: (req: AuthRequest, res: express.Response, mod: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  // 1. Commandes éligibles à une vague de préparation (filtrées ou toutes non expédiées/annulées)
  router.get('/wave-picking/eligible-orders', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const includeAll = req.query.includeAll === '1';
      const [
        allOrders,
        allItems,
        allStatuses,
        allCarriers,
        allCustomers,
        allProducts,
        allVariants,
        allImages,
        activeWaves,
      ] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(250),
        db.select().from(orderItems),
        db.select().from(orderStatuses).orderBy(asc(orderStatuses.sortOrder)),
        db.select().from(carriers),
        db.select().from(customers),
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productImages).orderBy(asc(productImages.position)),
        db.select().from(pickingWaves).where(eq(pickingWaves.status, 'en_cours')),
      ]);

      const statusById = new Map(allStatuses.map((s) => [s.id, s]));
      const carrierById = new Map(allCarriers.map((c) => [c.id, c]));
      const customerById = new Map(allCustomers.map((c) => [c.id, c]));
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const variantById = new Map(allVariants.map((v) => [v.id, v]));

      const firstImgByProduct = new Map<number, string>();
      for (const img of allImages) {
        if (!firstImgByProduct.has(img.productId)) {
          firstImgByProduct.set(img.productId, img.url);
        }
      }

      const itemsByOrder = new Map<number, typeof allItems>();
      for (const it of allItems) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }

      const activeWaveByOrderId = new Map<number, string>();
      for (const w of activeWaves) {
        for (const oid of w.orderIds || []) {
          activeWaveByOrderId.set(oid, w.waveNumber);
        }
      }

      const eligible = [];
      for (const ord of allOrders) {
        const st = ord.statusId ? statusById.get(ord.statusId) : null;
        const stName = st?.name || 'Nouvelle';
        const stLower = stName.toLowerCase();
        const isTerminalOrShipped =
          /expédi|expedi|livr|annul|rembours|erreur|refus/.test(stLower);
        if (!includeAll && isTerminalOrShipped) continue;

        const items = itemsByOrder.get(ord.id) || [];
        if (items.length === 0) continue;

        const cust = ord.customerId ? customerById.get(ord.customerId) : null;
        const addr = (ord.shippingAddress || {}) as Record<string, any>;
        const customerName = cust
          ? `${cust.firstName} ${cust.lastName}`.trim()
          : `${addr.firstName || ''} ${addr.lastName || ''}`.trim() || 'Client';
        const carrier = ord.carrierId ? carrierById.get(ord.carrierId) : null;

        const enrichedLines = items.map((it) => {
          const prod = it.productId ? productById.get(it.productId) : null;
          const variant = it.variantId ? variantById.get(it.variantId) : null;
          return {
            productId: it.productId,
            variantId: it.variantId,
            sku: variant?.sku || prod?.sku || it.sku,
            supplierSku: variant?.supplierSku || prod?.supplierSku || '',
            ean13: variant?.ean13 || prod?.ean13 || '',
            mpn: variant?.manufacturerCode || prod?.manufacturerCode || '',
            productName: it.productName,
            variantLabel: it.variantLabel || variant?.label || '',
            depotLocation: prod?.depotLocation || '',
            stockInternal: Number(variant ? variant.internalStock : prod?.internalStock ?? 0),
            imageUrl: (it.productId ? firstImgByProduct.get(it.productId) : '') || '',
            quantity: Number(it.quantity || 1),
          };
        });

        eligible.push({
          id: ord.id,
          reference: ord.reference,
          createdAt: ord.createdAt,
          statusId: ord.statusId,
          statusName: stName,
          statusColor: st?.color || '#64748B',
          customerName,
          shippingCity: String(addr.city || cust?.city || ''),
          shippingPostalCode: String(addr.postalCode || cust?.postalCode || ''),
          shippingCountryIso: String(addr.countryIso || cust?.countryIso || 'FR'),
          carrierId: ord.carrierId,
          carrierName: carrier?.name || 'Transporteur standard',
          totalTtc: Number(ord.totalTtc || 0),
          unitsCount: enrichedLines.reduce((sum, l) => sum + l.quantity, 0),
          activeWaveNumber: activeWaveByOrderId.get(ord.id) || null,
          lines: enrichedLines,
        });
      }

      res.json({
        orders: eligible,
        statuses: allStatuses,
      });
    } catch (e) {
      console.error('Wave eligible orders error:', e);
      res.status(500).json({ error: 'Erreur chargement des commandes éligibles.' });
    }
  });

  // 2. Liste des vagues de préparation & stats productivité
  router.get('/wave-picking/waves', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const rows = await db
        .select()
        .from(pickingWaves)
        .orderBy(desc(pickingWaves.createdAt))
        .limit(60);

      const todayPrefix = new Date().toISOString().slice(0, 10);
      let wavesCompletedToday = 0;
      let unitsPickedToday = 0;
      let ordersPreparedToday = 0;
      for (const w of rows) {
        const day = (w.completedAt || w.updatedAt || w.createdAt)?.toISOString().slice(0, 10);
        if (day === todayPrefix) {
          unitsPickedToday += Number(w.pickedUnits || 0);
          if (w.status === 'tri_termine' || w.status === 'expediee') {
            wavesCompletedToday += 1;
            ordersPreparedToday += Number(w.totalOrders || 0);
          }
        }
      }

      res.json({
        waves: rows,
        stats: {
          wavesCompletedToday,
          unitsPickedToday,
          ordersPreparedToday,
          activeWavesCount: rows.filter((w) => w.status === 'en_cours').length,
        },
      });
    } catch (e) {
      console.error('List picking waves error:', e);
      res.status(500).json({ error: 'Erreur chargement des vagues de préparation.' });
    }
  });

  // 3. Créer une nouvelle vague de préparation groupée par chariot (1 à 50 commandes)
  router.post('/wave-picking/waves', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const s = z
      .object({
        orderIds: z.array(z.number().int().positive()).min(1).max(50),
        cartName: z.string().trim().min(1).max(80).default('Chariot #1'),
        assignedPicker: z.string().trim().min(1).max(100).optional(),
        notes: z.string().max(400).default(''),
      })
      .safeParse(req.body);
    if (!s.success) {
      return res.status(400).json({ error: 'Sélectionnez entre 1 et 50 commandes pour lancer la vague.' });
    }

    try {
      const uniqueIds = Array.from(new Set(s.data.orderIds));
      const [ordRows, itemRows, carrierRows, custRows, prodRows, varRows, imgRows] = await Promise.all([
        db.select().from(orders).where(inArray(orders.id, uniqueIds)),
        db.select().from(orderItems).where(inArray(orderItems.orderId, uniqueIds)),
        db.select().from(carriers),
        db.select().from(customers),
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productImages).orderBy(asc(productImages.position)),
      ]);

      if (ordRows.length === 0) {
        return res.status(404).json({ error: 'Aucune commande valide trouvée.' });
      }

      const carrierById = new Map(carrierRows.map((c) => [c.id, c]));
      const customerById = new Map(custRows.map((c) => [c.id, c]));
      const prodById = new Map(prodRows.map((p) => [p.id, p]));
      const varById = new Map(varRows.map((v) => [v.id, v]));
      const firstImgByProduct = new Map<number, string>();
      for (const img of imgRows) {
        if (!firstImgByProduct.has(img.productId)) firstImgByProduct.set(img.productId, img.url);
      }

      // Trier les commandes par transporteur puis référence pour faciliter l'étiquetage final
      const sortedOrders = [...ordRows].sort((a, b) => {
        const ca = (a.carrierId ? carrierById.get(a.carrierId)?.name : '') || '';
        const cb = (b.carrierId ? carrierById.get(b.carrierId)?.name : '') || '';
        if (ca !== cb) return ca.localeCompare(cb, 'fr');
        return a.reference.localeCompare(b.reference, 'fr');
      });

      const itemsByOrder = new Map<number, typeof itemRows>();
      for (const it of itemRows) {
        const arr = itemsByOrder.get(it.orderId) || [];
        arr.push(it);
        itemsByOrder.set(it.orderId, arr);
      }

      const cartSlots: WaveCartSlot[] = [];
      const lineMap = new Map<string, WavePickLine>();

      sortedOrders.forEach((ord, idx) => {
        const slotIndex = idx + 1;
        const ordIts = itemsByOrder.get(ord.id) || [];
        const cust = ord.customerId ? customerById.get(ord.customerId) : null;
        const addr = (ord.shippingAddress || {}) as Record<string, any>;
        const customerName = cust
          ? `${cust.firstName} ${cust.lastName}`.trim()
          : `${addr.firstName || ''} ${addr.lastName || ''}`.trim() || 'Client';
        const carrierName = (ord.carrierId ? carrierById.get(ord.carrierId)?.name : '') || 'Standard';

        const totalOrderUnits = ordIts.reduce((sum, it) => sum + Number(it.quantity || 1), 0);
        cartSlots.push({
          slotIndex,
          orderId: ord.id,
          orderRef: ord.reference,
          customerName,
          carrierName,
          shippingMethod: carrierName,
          itemsCount: totalOrderUnits,
          pickedCount: 0,
          status: 'en_attente',
        });

        for (const it of ordIts) {
          const prod = it.productId ? prodById.get(it.productId) : null;
          const variant = it.variantId ? varById.get(it.variantId) : null;
          const sku = variant?.sku || prod?.sku || it.sku || `ITEM-${it.id}`;
          const lineKey = `${it.productId || 0}:${it.variantId || 0}:${sku}`;
          const qty = Math.max(1, Number(it.quantity || 1));

          const existing = lineMap.get(lineKey);
          if (existing) {
            existing.totalQty += qty;
            const slotHit = existing.slots.find((sl) => sl.orderId === ord.id);
            if (slotHit) {
              slotHit.qtyNeeded += qty;
            } else {
              existing.slots.push({
                slotIndex,
                orderId: ord.id,
                orderRef: ord.reference,
                qtyNeeded: qty,
                qtyPicked: 0,
              });
            }
          } else {
            lineMap.set(lineKey, {
              lineKey,
              productId: it.productId || null,
              variantId: it.variantId || null,
              sku,
              supplierSku: variant?.supplierSku || prod?.supplierSku || '',
              ean13: variant?.ean13 || prod?.ean13 || '',
              mpn: variant?.manufacturerCode || prod?.manufacturerCode || '',
              productName: it.productName,
              variantLabel: it.variantLabel || variant?.label || '',
              depotLocation: prod?.depotLocation || '',
              imageUrl: (it.productId ? firstImgByProduct.get(it.productId) : '') || '',
              stockInternal: Number(variant ? variant.internalStock : prod?.internalStock ?? 0),
              totalQty: qty,
              pickedQty: 0,
              shortageQty: 0,
              shortageReason: '',
              slots: [
                {
                  slotIndex,
                  orderId: ord.id,
                  orderRef: ord.reference,
                  qtyNeeded: qty,
                  qtyPicked: 0,
                },
              ],
            });
          }
        }
      });

      // Tri optimal par allée / emplacement dépôt puis SKU
      const pickLines = Array.from(lineMap.values()).sort((a, b) => {
        const cmp = compareDepotLocation(a.depotLocation, b.depotLocation);
        if (cmp !== 0) return cmp;
        return a.sku.localeCompare(b.sku, 'fr');
      });

      const totalUnits = pickLines.reduce((sum, l) => sum + l.totalQty, 0);
      const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      const rand = Math.floor(1000 + Math.random() * 9000);
      const waveNumber = `CH-${stamp}-${rand}`;
      const actor = req.employee?.name || req.dbUser?.displayName || 'Admin';

      const [created] = await db
        .insert(pickingWaves)
        .values({
          waveNumber,
          status: 'en_cours',
          assignedPicker: s.data.assignedPicker || actor,
          cartName: s.data.cartName,
          totalOrders: sortedOrders.length,
          totalUnits,
          pickedUnits: 0,
          orderIds: sortedOrders.map((o) => o.id),
          cartSlots,
          pickLines,
          notes: s.data.notes,
          createdBy: actor,
        })
        .returning();

      await logEmployeeAction(
        req,
        'create',
        'picking_wave',
        `Vague ${waveNumber} créée (${sortedOrders.length} commandes, ${totalUnits} unités sur ${s.data.cartName})`
      );
      res.status(201).json(created);
    } catch (e) {
      console.error('Create picking wave error:', e);
      res.status(500).json({ error: 'Erreur lors de la création de la vague chariot.' });
    }
  });

  // 4. Scanner un code-barres (EAN-13, SKU, SKU fournisseur, MPN) ou cliquer +/- sur une ligne
  router.post('/wave-picking/waves/:id/scan', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID vague invalide.' });

    const s = z
      .object({
        barcode: z.string().trim().max(120).optional(),
        lineKey: z.string().trim().max(200).optional(),
        qtyDelta: z.number().int().min(-50).max(50).default(1),
      })
      .safeParse(req.body);
    if (!s.success || (!s.data.barcode && !s.data.lineKey)) {
      return res.status(400).json({ error: 'Scannez un code-barres ou sélectionnez un article.' });
    }

    try {
      const [wave] = await db.select().from(pickingWaves).where(eq(pickingWaves.id, id)).limit(1);
      if (!wave) return res.status(404).json({ error: 'Vague introuvable.' });

      const pickLines: WavePickLine[] = Array.isArray(wave.pickLines) ? structuredClone(wave.pickLines) : [];
      const needle = (s.data.barcode || '').trim().toLowerCase();

      const matchesLine = (ln: WavePickLine) => {
        if (s.data.lineKey) return ln.lineKey === s.data.lineKey;
        return (
          (ln.ean13 && ln.ean13.toLowerCase() === needle) ||
          (ln.sku && ln.sku.toLowerCase() === needle) ||
          (ln.supplierSku && ln.supplierSku.toLowerCase() === needle) ||
          (ln.mpn && ln.mpn.toLowerCase() === needle)
        );
      };

      let lineIdx = -1;
      if (s.data.qtyDelta > 0) {
        lineIdx = pickLines.findIndex((ln) => matchesLine(ln) && ln.pickedQty < ln.totalQty);
        if (lineIdx === -1) {
          const alreadyDone = pickLines.find((ln) => matchesLine(ln));
          if (alreadyDone) {
            return res.status(409).json({
              error: `Article « ${alreadyDone.productName} » déjà entièrement prélevé (${alreadyDone.pickedQty}/${alreadyDone.totalQty}) !`,
            });
          }
        }
      } else {
        lineIdx = pickLines.findIndex((ln) => matchesLine(ln) && ln.pickedQty > 0);
      }

      if (lineIdx === -1) {
        return res.status(404).json({
          error: `Aucun article de cette vague ne correspond à « ${s.data.barcode || s.data.lineKey} ».`,
        });
      }

      const targetLine = pickLines[lineIdx];
      const delta = s.data.qtyDelta;
      const allocatedSlots: Array<{ slotIndex: number; orderRef: string; qtyDelta: number }> = [];

      if (delta > 0) {
        let remaining = Math.min(delta, targetLine.totalQty - targetLine.pickedQty);
        for (const sl of targetLine.slots) {
          if (remaining <= 0) break;
          const free = sl.qtyNeeded - sl.qtyPicked;
          if (free > 0) {
            const add = Math.min(remaining, free);
            sl.qtyPicked += add;
            remaining -= add;
            allocatedSlots.push({ slotIndex: sl.slotIndex, orderRef: sl.orderRef, qtyDelta: add });
          }
        }
        targetLine.pickedQty = targetLine.slots.reduce((sum, sl) => sum + sl.qtyPicked, 0);
      } else if (delta < 0) {
        let remaining = Math.min(Math.abs(delta), targetLine.pickedQty);
        for (let i = targetLine.slots.length - 1; i >= 0; i--) {
          if (remaining <= 0) break;
          const sl = targetLine.slots[i];
          if (sl.qtyPicked > 0) {
            const sub = Math.min(remaining, sl.qtyPicked);
            sl.qtyPicked -= sub;
            remaining -= sub;
            allocatedSlots.push({ slotIndex: sl.slotIndex, orderRef: sl.orderRef, qtyDelta: -sub });
          }
        }
        targetLine.pickedQty = targetLine.slots.reduce((sum, sl) => sum + sl.qtyPicked, 0);
      }

      const metrics = recalcWaveMetrics(wave.cartSlots || [], pickLines);
      const [updated] = await db
        .update(pickingWaves)
        .set({
          cartSlots: metrics.cartSlots,
          pickLines: metrics.pickLines,
          totalUnits: metrics.totalUnits,
          pickedUnits: metrics.pickedUnits,
          updatedAt: new Date(),
        })
        .where(eq(pickingWaves.id, id))
        .returning();

      res.json({
        wave: updated,
        matchedLine: targetLine,
        allocatedSlots,
      });
    } catch (e) {
      console.error('Wave scan error:', e);
      res.status(500).json({ error: 'Erreur lors du bip/scan sur la vague.' });
    }
  });

  // 5. Signaler une rupture ou anomalie de prélèvement sur une ligne
  router.post('/wave-picking/waves/:id/shortage', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID vague invalide.' });

    const s = z
      .object({
        lineKey: z.string().min(1),
        shortageQty: z.number().int().min(0).max(500),
        shortageReason: z.string().max(240).default('Rupture constatée en rayon'),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données rupture invalides.' });

    try {
      const [wave] = await db.select().from(pickingWaves).where(eq(pickingWaves.id, id)).limit(1);
      if (!wave) return res.status(404).json({ error: 'Vague introuvable.' });

      const pickLines: WavePickLine[] = Array.isArray(wave.pickLines) ? structuredClone(wave.pickLines) : [];
      const line = pickLines.find((l) => l.lineKey === s.data.lineKey);
      if (!line) return res.status(404).json({ error: 'Ligne article introuvable.' });

      line.shortageQty = Math.min(s.data.shortageQty, Math.max(0, line.totalQty - line.pickedQty));
      line.shortageReason = line.shortageQty > 0 ? s.data.shortageReason : '';

      const metrics = recalcWaveMetrics(wave.cartSlots || [], pickLines);
      const [updated] = await db
        .update(pickingWaves)
        .set({
          cartSlots: metrics.cartSlots,
          pickLines: metrics.pickLines,
          updatedAt: new Date(),
        })
        .where(eq(pickingWaves.id, id))
        .returning();

      await logEmployeeAction(
        req,
        'update',
        'picking_wave_shortage',
        `Rupture signalée sur vague ${wave.waveNumber} (${line.sku} : ${line.shortageQty} manquant(s) — ${line.shortageReason})`
      );
      res.json(updated);
    } catch (e) {
      console.error('Wave shortage error:', e);
      res.status(500).json({ error: 'Erreur signalement rupture.' });
    }
  });

  // 6. Clôturer une vague et passer en lot les commandes prêtes au statut cible
  router.post('/wave-picking/waves/:id/complete', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID vague invalide.' });

    const s = z
      .object({
        targetOrderStatusId: z.number().int().positive().nullable().optional(),
        waveStatus: z.enum(['tri_termine', 'expediee']).default('tri_termine'),
        notes: z.string().max(400).optional(),
      })
      .safeParse(req.body || {});
    if (!s.success) return res.status(400).json({ error: 'Paramètres de clôture invalides.' });

    try {
      const [wave] = await db.select().from(pickingWaves).where(eq(pickingWaves.id, id)).limit(1);
      if (!wave) return res.status(404).json({ error: 'Vague introuvable.' });

      const actor = req.employee?.name || req.dbUser?.displayName || 'Magasinier';
      let transitionedOrdersCount = 0;

      if (s.data.targetOrderStatusId) {
        const [targetStatus] = await db
          .select()
          .from(orderStatuses)
          .where(eq(orderStatuses.id, s.data.targetOrderStatusId))
          .limit(1);
        if (targetStatus) {
          const readyOrderIds = (wave.cartSlots || [])
            .filter((sl) => sl.status !== 'anomalie')
            .map((sl) => sl.orderId);
          if (readyOrderIds.length > 0) {
            await db
              .update(orders)
              .set({ statusId: targetStatus.id, updatedAt: new Date() })
              .where(inArray(orders.id, readyOrderIds));
            await db.insert(orderHistory).values(
              readyOrderIds.map((oid) => ({
                orderId: oid,
                statusId: targetStatus.id,
                statusName: targetStatus.name,
                comment: `Validée via vague chariot ${wave.waveNumber} (${wave.cartName})`,
                emailSent: false,
                pdfAttached: 'none',
                createdBy: actor,
              }))
            );
            transitionedOrdersCount = readyOrderIds.length;
          }
        }
      }

      const [updated] = await db
        .update(pickingWaves)
        .set({
          status: s.data.waveStatus,
          completedAt: wave.completedAt || new Date(),
          notes: typeof s.data.notes === 'string' ? s.data.notes : wave.notes,
          updatedAt: new Date(),
        })
        .where(eq(pickingWaves.id, id))
        .returning();

      await logEmployeeAction(
        req,
        'complete',
        'picking_wave',
        `Vague ${wave.waveNumber} clôturée (${s.data.waveStatus}, ${transitionedOrdersCount} commande(s) basculée(s))`
      );
      res.json({ wave: updated, transitionedOrdersCount });
    } catch (e) {
      console.error('Complete picking wave error:', e);
      res.status(500).json({ error: 'Erreur clôture vague chariot.' });
    }
  });

  // 7. Supprimer / annuler une vague
  router.delete('/wave-picking/waves/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(pickingWaves).where(eq(pickingWaves.id, id)).returning();
      await logEmployeeAction(req, 'delete', 'picking_wave', `Vague supprimée : ${deleted?.waveNumber || id}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression vague.' });
    }
  });

  return router;
}

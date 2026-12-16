import { Router } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  companySettings,
  customers,
  orders,
  savCsatSurveys,
  savQuickReplies,
  savRmaReturns,
  savTickets,
  savWarranties,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { buildSavReplyEmail, sendTransactionalEmail } from './emailService.ts';

type EnforcePermissionFn = (
  req: AuthRequest,
  res: any,
  section: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeActionFn = (
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) => Promise<void>;

const DEFAULT_SAV_TEMPLATES = [
  {
    title: 'Confirmation suivi colis (FR)',
    category: 'suivi',
    langIso: 'fr',
    subject: 'Suivi de votre commande {order_ref}',
    body: 'Bonjour {client_nom},\n\nVotre commande {order_ref} a bien été prise en charge par notre transporteur. Vous pouvez suivre son acheminement en temps réel avec le numéro : {tracking_number}.\n\nNous restons à votre entière disposition.\nCordialement,\nLe Service Client',
    shortcut: '/suivi',
  },
  {
    title: 'Procédure retour RMA acceptée (FR)',
    category: 'retour',
    langIso: 'fr',
    subject: 'Votre demande de retour pour la commande {order_ref}',
    body: 'Bonjour {client_nom},\n\nVotre demande de retour pour la commande {order_ref} est validée. Merci de replacer l’article dans son emballage d’origine avec le bon RMA à l’intérieur du colis. Dès réception et contrôle à notre entrepôt, le remboursement ou l’échange sera traité sous 48h ouvrées.\n\nCordialement,\nLe Service Client',
    shortcut: '/retour',
  },
  {
    title: 'Excuse retard transporteur (FR)',
    category: 'retard',
    langIso: 'fr',
    subject: 'Information livraison — Commande {order_ref}',
    body: 'Bonjour {client_nom},\n\nNous avons constaté un léger retard d’acheminement sur votre colis ({order_ref}). Notre équipe logistique a ouvert une réclamation prioritaire auprès du transporteur afin d’accélérer la livraison.\n\nNous vous tenons informé dès la prochaine mise à jour.\nCordialement,\nLe Service Client',
    shortcut: '/retard',
  },
  {
    title: 'Prise en charge Garantie légale 2 ans (FR)',
    category: 'garantie',
    langIso: 'fr',
    subject: 'Activation garantie légale — Commande {order_ref}',
    body: 'Bonjour {client_nom},\n\nVotre produit est couvert par la garantie légale de conformité de 2 ans. Pour accélérer le remplacement ou la réparation, pourriez-vous nous transmettre une courte photo ou vidéo du défaut constaté ?\n\nBien cordialement,\nLe Service Garantie & SAV',
    shortcut: '/garantie',
  },
  {
    title: 'Order Tracking Update (EN)',
    category: 'suivi',
    langIso: 'en',
    subject: 'Tracking update for your order {order_ref}',
    body: 'Hello {client_nom},\n\nYour order {order_ref} is currently in transit. You can track your parcel using tracking number: {tracking_number}.\n\nBest regards,\nCustomer Care Team',
    shortcut: '/track-en',
  },
  {
    title: 'Actualización de envío (ES)',
    category: 'suivi',
    langIso: 'es',
    subject: 'Seguimiento de su pedido {order_ref}',
    body: 'Hola {client_nom},\n\nSu pedido {order_ref} está en camino. Puede consultar el estado del envío con el número de seguimiento: {tracking_number}.\n\nUn saludo cordial,\nAtención al Cliente',
    shortcut: '/envio-es',
  },
];

async function ensureDefaultTemplatesSeeded() {
  const existing = await db.select({ id: savQuickReplies.id }).from(savQuickReplies).limit(1);
  if (existing.length === 0) {
    await db.insert(savQuickReplies).values(DEFAULT_SAV_TEMPLATES);
  }
}

function addMonthsIso(startIso: string, months: number): string {
  const d = startIso ? new Date(startIso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function createSavAdminRouter(
  enforcePermission: EnforcePermissionFn,
  logEmployeeAction: LogEmployeeActionFn
) {
  const router = Router();

  // GET /api/sav/overview
  router.get('/overview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      await ensureDefaultTemplatesSeeded();
      const [tickets, rmaReturns, quickReplies, warranties, csatSurveys] = await Promise.all([
        db.select().from(savTickets).orderBy(desc(savTickets.updatedAt)),
        db.select().from(savRmaReturns).orderBy(desc(savRmaReturns.createdAt)),
        db.select().from(savQuickReplies).orderBy(desc(savQuickReplies.usageCount), desc(savQuickReplies.id)),
        db.select().from(savWarranties).orderBy(desc(savWarranties.createdAt)),
        db.select().from(savCsatSurveys).orderBy(desc(savCsatSurveys.createdAt)),
      ]);

      const openTickets = tickets.filter((t) => t.status === 'open' || t.status === 'waiting_supplier').length;
      const pendingRma = rmaReturns.filter((r) => ['requested', 'approved', 'label_sent', 'in_transit'].includes(r.status)).length;
      const activeWarranties = warranties.filter((w) => w.status === 'active' || w.status === 'claim_open').length;
      const avgCsat =
        csatSurveys.length > 0
          ? Number((csatSurveys.reduce((acc, s) => acc + s.rating, 0) / csatSurveys.length).toFixed(2))
          : 0;
      const avgResolutionHours =
        csatSurveys.length > 0
          ? Number((csatSurveys.reduce((acc, s) => acc + s.resolvedInHours, 0) / csatSurveys.length).toFixed(1))
          : 0;

      res.json({
        tickets,
        rmaReturns,
        quickReplies,
        warranties,
        csatSurveys,
        stats: {
          totalTickets: tickets.length,
          openTickets,
          pendingRma,
          totalTemplates: quickReplies.length,
          activeWarranties,
          avgCsat,
          avgResolutionHours,
          csatCount: csatSurveys.length,
        },
      });
    } catch (err) {
      console.error('[GET /api/sav/overview]', err);
      res.status(500).json({ error: 'Erreur chargement de l’espace SAV.' });
    }
  });

  // POST /api/sav/tickets
  router.post('/tickets', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      orderId: z.number().int().positive().nullable().optional(),
      orderReference: z.string().max(120).optional().default(''),
      customerId: z.number().int().positive().nullable().optional(),
      customerName: z.string().max(160).optional().default(''),
      customerEmail: z.string().max(180).optional().default(''),
      channel: z.string().max(60).optional().default('boutique_directe'),
      subject: z.string().min(2).max(240),
      category: z.string().max(60).optional().default('question'),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional().default('normal'),
      slaHours: z.number().int().min(1).max(240).optional().default(24),
      initialMessage: z.string().min(1).max(6000),
      internalNotes: z.string().max(4000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données ticket SAV invalides.' });

    try {
      let orderRef = parsed.data.orderReference.trim();
      let custId = parsed.data.customerId ?? null;
      let custName = parsed.data.customerName.trim();
      let custEmail = parsed.data.customerEmail.trim();

      if (parsed.data.orderId) {
        const [ord] = await db.select().from(orders).where(eq(orders.id, parsed.data.orderId)).limit(1);
        if (ord) {
          orderRef = orderRef || ord.reference;
          if (!custId && ord.customerId) custId = ord.customerId;
        }
      }
      if (custId && (!custName || !custEmail)) {
        const [c] = await db.select().from(customers).where(eq(customers.id, custId)).limit(1);
        if (c) {
          custName = custName || `${c.firstName} ${c.lastName}`.trim();
          custEmail = custEmail || c.email;
        }
      }

      const ticketNumber = `SAV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const actor = req.employee?.name || req.employee?.email || 'Équipe SAV';

      const [created] = await db
        .insert(savTickets)
        .values({
          ticketNumber,
          orderId: parsed.data.orderId ?? null,
          orderReference: orderRef,
          customerId: custId,
          customerName: custName || 'Client',
          customerEmail: custEmail,
          channel: parsed.data.channel,
          subject: parsed.data.subject.trim(),
          category: parsed.data.category,
          status: 'open',
          priority: parsed.data.priority,
          assignedTo: actor,
          slaHours: parsed.data.slaHours,
          messages: [
            {
              id: `msg_${Date.now()}`,
              senderType: 'customer',
              senderName: custName || 'Client',
              body: parsed.data.initialMessage.trim(),
              createdAt: new Date().toISOString(),
            },
          ],
          internalNotes: parsed.data.internalNotes,
        })
        .returning();

      await logEmployeeAction(req, 'create', 'sav_ticket', `Ticket ${created.ticketNumber} créé (${created.subject})`);
      res.status(201).json(created);
    } catch (err) {
      console.error('[POST /api/sav/tickets]', err);
      res.status(500).json({ error: 'Erreur création ticket SAV.' });
    }
  });

  // POST /api/sav/tickets/:id/reply
  router.post('/tickets/:id/reply', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID ticket invalide.' });
    const schema = z.object({
      body: z.string().min(1).max(6000),
      senderType: z.enum(['agent', 'customer', 'system']).optional().default('agent'),
      nextStatus: z.enum(['open', 'waiting_customer', 'waiting_supplier', 'resolved', 'closed']).optional(),
      templateId: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Message invalide.' });

    try {
      const [existing] = await db.select().from(savTickets).where(eq(savTickets.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Ticket introuvable.' });

      const actor = req.employee?.name || req.employee?.email || 'Agent SAV';
      const nextMessages = [
        ...(Array.isArray(existing.messages) ? existing.messages : []),
        {
          id: `msg_${Date.now()}`,
          senderType: parsed.data.senderType,
          senderName: parsed.data.senderType === 'customer' ? existing.customerName : actor,
          body: parsed.data.body.trim(),
          createdAt: new Date().toISOString(),
        },
      ];

      const [updated] = await db
        .update(savTickets)
        .set({
          messages: nextMessages,
          status: parsed.data.nextStatus || (parsed.data.senderType === 'agent' ? 'waiting_customer' : 'open'),
          updatedAt: new Date(),
        })
        .where(eq(savTickets.id, id))
        .returning();

      if (parsed.data.templateId) {
        await db
          .update(savQuickReplies)
          .set({ usageCount: sql`${savQuickReplies.usageCount} + 1` })
          .where(eq(savQuickReplies.id, parsed.data.templateId));
      }

      let emailDelivered = false;
      let emailVia = 'none';
      if (parsed.data.senderType === 'agent' && existing.customerEmail && existing.customerEmail.includes('@')) {
        try {
          const [comp] = await db.select().from(companySettings).limit(1);
          const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
          const tpl = buildSavReplyEmail({
            shopName,
            customerName: existing.customerName || 'Client',
            ticketNumber: existing.ticketNumber,
            ticketSubject: existing.subject,
            agentName: actor,
            replyBody: parsed.data.body.trim(),
          });
          const mailRes = await sendTransactionalEmail({
            to: existing.customerEmail,
            subject: tpl.subject,
            text: tpl.text,
            html: tpl.html,
            category: 'sav_reply',
          });
          emailDelivered = mailRes.delivered;
          emailVia = mailRes.via;
        } catch (mailErr) {
          console.error('[POST /api/sav/tickets/:id/reply] Erreur envoi email SAV:', mailErr);
        }
      }

      await logEmployeeAction(req, 'reply', 'sav_ticket', `Réponse envoyée sur ${existing.ticketNumber}`);
      res.json({ ...updated, emailDelivered, emailVia });
    } catch (err) {
      console.error('[POST /api/sav/tickets/:id/reply]', err);
      res.status(500).json({ error: 'Erreur envoi réponse ticket.' });
    }
  });

  // PUT /api/sav/tickets/:id
  router.put('/tickets/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID ticket invalide.' });
    const schema = z.object({
      status: z.enum(['open', 'waiting_customer', 'waiting_supplier', 'resolved', 'closed']).optional(),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      assignedTo: z.string().max(120).optional(),
      internalNotes: z.string().max(4000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    try {
      const [updated] = await db
        .update(savTickets)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(savTickets.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Ticket introuvable.' });
      res.json(updated);
    } catch (err) {
      console.error('[PUT /api/sav/tickets/:id]', err);
      res.status(500).json({ error: 'Erreur mise à jour ticket.' });
    }
  });

  // DELETE /api/sav/tickets/:id
  router.delete('/tickets/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(savTickets).where(eq(savTickets.id, id));
      await logEmployeeAction(req, 'delete', 'sav_ticket', `Suppression ticket SAV #${id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Erreur suppression ticket.' });
    }
  });

  // POST /api/sav/rma
  router.post('/rma', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      orderId: z.number().int().positive().nullable().optional(),
      orderReference: z.string().max(120).optional().default(''),
      customerId: z.number().int().positive().nullable().optional(),
      customerName: z.string().max(160).optional().default(''),
      customerEmail: z.string().max(180).optional().default(''),
      reason: z.string().max(80).optional().default('retractation'),
      resolutionType: z.enum(['refund', 'exchange', 'credit_slip', 'repair']).optional().default('refund'),
      status: z
        .enum(['requested', 'approved', 'label_sent', 'in_transit', 'received', 'refunded', 'exchanged', 'rejected'])
        .optional()
        .default('requested'),
      productSummary: z.string().min(1).max(300),
      quantity: z.number().int().min(1).max(999).optional().default(1),
      returnCarrier: z.string().max(120).optional().default(''),
      returnTrackingNumber: z.string().max(120).optional().default(''),
      refundAmountEur: z.number().min(0).max(999999).optional().default(0),
      customerNotes: z.string().max(3000).optional().default(''),
      internalNotes: z.string().max(3000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données retour RMA invalides.' });

    try {
      let orderRef = parsed.data.orderReference.trim();
      let custId = parsed.data.customerId ?? null;
      let custName = parsed.data.customerName.trim();
      let custEmail = parsed.data.customerEmail.trim();

      if (parsed.data.orderId) {
        const [ord] = await db.select().from(orders).where(eq(orders.id, parsed.data.orderId)).limit(1);
        if (ord) {
          orderRef = orderRef || ord.reference;
          if (!custId && ord.customerId) custId = ord.customerId;
        }
      }
      if (custId && (!custName || !custEmail)) {
        const [c] = await db.select().from(customers).where(eq(customers.id, custId)).limit(1);
        if (c) {
          custName = custName || `${c.firstName} ${c.lastName}`.trim();
          custEmail = custEmail || c.email;
        }
      }

      const rmaNumber = `RMA-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const [created] = await db
        .insert(savRmaReturns)
        .values({
          rmaNumber,
          orderId: parsed.data.orderId ?? null,
          orderReference: orderRef,
          customerId: custId,
          customerName: custName || 'Client',
          customerEmail: custEmail,
          reason: parsed.data.reason,
          resolutionType: parsed.data.resolutionType,
          status: parsed.data.status,
          productSummary: parsed.data.productSummary.trim(),
          quantity: parsed.data.quantity,
          returnCarrier: parsed.data.returnCarrier.trim(),
          returnTrackingNumber: parsed.data.returnTrackingNumber.trim(),
          refundAmountEur: parsed.data.refundAmountEur,
          customerNotes: parsed.data.customerNotes,
          internalNotes: parsed.data.internalNotes,
        })
        .returning();

      await logEmployeeAction(req, 'create', 'sav_rma', `RMA ${created.rmaNumber} créé (${created.orderReference})`);
      res.status(201).json(created);
    } catch (err) {
      console.error('[POST /api/sav/rma]', err);
      res.status(500).json({ error: 'Erreur création retour RMA.' });
    }
  });

  // PUT /api/sav/rma/:id
  router.put('/rma/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID RMA invalide.' });
    const schema = z.object({
      status: z
        .enum(['requested', 'approved', 'label_sent', 'in_transit', 'received', 'refunded', 'exchanged', 'rejected'])
        .optional(),
      resolutionType: z.enum(['refund', 'exchange', 'credit_slip', 'repair']).optional(),
      returnCarrier: z.string().max(120).optional(),
      returnTrackingNumber: z.string().max(120).optional(),
      refundAmountEur: z.number().min(0).max(999999).optional(),
      internalNotes: z.string().max(3000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données RMA invalides.' });

    try {
      const [updated] = await db
        .update(savRmaReturns)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(savRmaReturns.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'RMA introuvable.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Erreur mise à jour RMA.' });
    }
  });

  // DELETE /api/sav/rma/:id
  router.delete('/rma/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(savRmaReturns).where(eq(savRmaReturns.id, id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Erreur suppression RMA.' });
    }
  });

  // POST /api/sav/templates
  router.post('/templates', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      title: z.string().min(2).max(160),
      category: z.string().max(60).optional().default('suivi'),
      langIso: z.string().min(2).max(8).optional().default('fr'),
      subject: z.string().max(240).optional().default(''),
      body: z.string().min(4).max(6000),
      shortcut: z.string().max(40).optional().default(''),
      isActive: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Modèle de réponse invalide.' });

    try {
      const [created] = await db.insert(savQuickReplies).values(parsed.data).returning();
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Erreur création modèle SAV.' });
    }
  });

  // PUT /api/sav/templates/:id
  router.put('/templates/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const schema = z.object({
      title: z.string().min(2).max(160).optional(),
      category: z.string().max(60).optional(),
      langIso: z.string().min(2).max(8).optional(),
      subject: z.string().max(240).optional(),
      body: z.string().min(4).max(6000).optional(),
      shortcut: z.string().max(40).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    try {
      const [updated] = await db
        .update(savQuickReplies)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(savQuickReplies.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Modèle introuvable.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Erreur mise à jour modèle.' });
    }
  });

  // DELETE /api/sav/templates/:id
  router.delete('/templates/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(savQuickReplies).where(eq(savQuickReplies.id, id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Erreur suppression modèle.' });
    }
  });

  // POST /api/sav/warranties
  router.post('/warranties', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      orderId: z.number().int().positive().nullable().optional(),
      orderReference: z.string().max(120).optional().default(''),
      customerId: z.number().int().positive().nullable().optional(),
      customerName: z.string().max(160).optional().default(''),
      productId: z.number().int().positive().nullable().optional(),
      productName: z.string().min(2).max(240),
      serialNumber: z.string().max(120).optional().default(''),
      warrantyType: z
        .enum(['legal_24m', 'extension_12m', 'extension_24m', 'extension_36m', 'manufacturer'])
        .optional()
        .default('legal_24m'),
      durationMonths: z.number().int().min(1).max(120).optional().default(24),
      startDate: z.string().max(30).optional(),
      extensionPriceEur: z.number().min(0).max(99999).optional().default(0),
      claimNotes: z.string().max(3000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données garantie invalides.' });

    try {
      const startDate = parsed.data.startDate || new Date().toISOString().slice(0, 10);
      const endDate = addMonthsIso(startDate, parsed.data.durationMonths);
      const [created] = await db
        .insert(savWarranties)
        .values({
          orderId: parsed.data.orderId ?? null,
          orderReference: parsed.data.orderReference,
          customerId: parsed.data.customerId ?? null,
          customerName: parsed.data.customerName || 'Client',
          productId: parsed.data.productId ?? null,
          productName: parsed.data.productName.trim(),
          serialNumber: parsed.data.serialNumber.trim(),
          warrantyType: parsed.data.warrantyType,
          durationMonths: parsed.data.durationMonths,
          startDate,
          endDate,
          extensionPriceEur: parsed.data.extensionPriceEur,
          status: 'active',
          claimNotes: parsed.data.claimNotes,
        })
        .returning();
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Erreur création garantie.' });
    }
  });

  // PUT /api/sav/warranties/:id
  router.put('/warranties/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const schema = z.object({
      status: z.enum(['active', 'claim_open', 'replaced', 'expired']).optional(),
      serialNumber: z.string().max(120).optional(),
      claimNotes: z.string().max(3000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [updated] = await db
        .update(savWarranties)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(savWarranties.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Garantie introuvable.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Erreur mise à jour garantie.' });
    }
  });

  // DELETE /api/sav/warranties/:id
  router.delete('/warranties/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(savWarranties).where(eq(savWarranties.id, id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Erreur suppression garantie.' });
    }
  });

  // POST /api/sav/csat
  router.post('/csat', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      ticketId: z.number().int().positive().nullable().optional(),
      ticketNumber: z.string().max(80).optional().default(''),
      orderReference: z.string().max(120).optional().default(''),
      customerName: z.string().min(1).max(160),
      channel: z.string().max(60).optional().default('boutique_directe'),
      rating: z.number().int().min(1).max(5),
      npsScore: z.number().int().min(0).max(10).optional().default(9),
      resolvedInHours: z.number().min(0).max(1000).optional().default(4),
      comment: z.string().max(2000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Évaluation CSAT invalide.' });

    try {
      const [created] = await db.insert(savCsatSurveys).values(parsed.data).returning();
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Erreur enregistrement CSAT.' });
    }
  });

  // DELETE /api/sav/csat/:id
  router.delete('/csat/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(savCsatSurveys).where(eq(savCsatSurveys.id, id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Erreur suppression CSAT.' });
    }
  });

  return router;
}

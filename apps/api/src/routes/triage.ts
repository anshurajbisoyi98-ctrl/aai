import {
  changeTierBody,
  sendToEmergencyBody,
  triageBody,
  type ChangeTierBody,
  type SendToEmergencyBody,
  type TriageBody,
} from '@hosp/shared';
import { defineRoute } from '../http/route.ts';
import { changeTier, recordTriage, sendToEmergency, triageCard } from '../visits/triage.ts';
import { visitDetail } from './visits.ts';

const CLINICAL = ['TRIAGE_NURSE', 'NURSE', 'DOCTOR'] as const;

export const getTriageCard = defineRoute({
  method: 'get',
  path: '/visits/:id/triage-card',
  access: { kind: 'staff', roles: CLINICAL },
  handler: async (ctx) => ({ body: await triageCard(ctx, ctx.params.id!) }),
});

export const postTriage = defineRoute<TriageBody>({
  method: 'post',
  path: '/visits/:id/triage',
  access: { kind: 'staff', roles: CLINICAL },
  body: triageBody,
  handler: async (ctx) => ({
    status: 201,
    body: await recordTriage(ctx, ctx.params.id!, ctx.body),
  }),
});

export const postTier = defineRoute<ChangeTierBody>({
  method: 'post',
  path: '/visits/:id/tier',
  access: { kind: 'staff', roles: CLINICAL },
  body: changeTierBody,
  handler: async (ctx) => {
    const v = await changeTier(ctx, ctx.params.id!, ctx.body.tier, ctx.body.reason);
    return { body: await visitDetail(ctx, v.id) };
  },
});

/** Any OPD staff member who sees the prompt may act on it (DECISIONS D-040). */
export const postSendToEmergency = defineRoute<SendToEmergencyBody>({
  method: 'post',
  path: '/visits/:id/send-to-emergency',
  access: { kind: 'staff', roles: ['CLERK', ...CLINICAL] },
  body: sendToEmergencyBody,
  handler: async (ctx) => {
    const v = await sendToEmergency(ctx, ctx.params.id!, ctx.body.reason);
    return { body: await visitDetail(ctx, v.id) };
  },
});

export const triageRoutes = [getTriageCard, postTriage, postTier, postSendToEmergency];

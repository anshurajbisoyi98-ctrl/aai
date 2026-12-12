import type { Department, Visit } from '../generated/prisma/client.ts';
import type { Deps } from '../http/context.ts';

/**
 * What staff screens and the printed slip need. Contains no patient name: screens that
 * need the name (counter scan) add it separately.
 */
export function visitView(
  v: Visit,
  dept: Pick<Department, 'id' | 'name' | 'kind'>,
  patientLanguage: string,
  deps: Pick<Deps, 'config'>,
) {
  return {
    id: v.id,
    tokenNumber: v.tokenNumber,
    tokenCode: v.tokenCode,
    tokenDate: v.tokenDate,
    state: v.state,
    tier: v.tier,
    tierSource: v.tierSource,
    triaged: v.triaged,
    priorityScore: v.priorityScore,
    tierReasons: v.tierReasons,
    sendToNurseReasons: v.sendToNurseReason ? v.sendToNurseReason.split(',') : [],
    department: { id: dept.id, name: dept.name, kind: dept.kind },
    patientLanguage,
    helpline: deps.config.HELPLINE_NUMBER || null,
    createdAt: v.createdAt,
  };
}

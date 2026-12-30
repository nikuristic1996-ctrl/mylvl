import type { PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import type { TrainingBreak } from "../../../shared/domain/peki/scientific/stage3.ts";
import type { SessionScope } from "../../state/sessionScope.ts";

/**
 * What an answer to "Why did you pause?" belongs to: this sign-in (account and session; a new sign-in of the same account
 * is a new generation), this plan and this break. The same last running day in another account or plan is another key.
 */
export const breakAnswerKey = (scope: SessionScope, plan: PekiPlan, gap: TrainingBreak): string | null => scope.userId === null ? null
  : JSON.stringify([scope.userId, scope.sessionId, scope.generation, plan.planId ?? plan.createdAt, gap.lastRun]);

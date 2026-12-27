/**
 * قرارات المراجعة على الجهاز (المرحلة 3، بند 5): القناة اللي بتفك حجز العمليات.
 *
 * القرار بيتكتب على السيرفر في `decide_review` وبينزل لكل الأجهزة بالاستريم.
 * الجهاز صاحب العملية بيقرا `rev_after` ويعيد إرسال اللي بعده بيه.
 */
import { getDb } from '../db';

export interface DecisionRow {
  id: string;
  op_id: string;
  decision: 'approved' | 'rejected';
  rev_after: number | null;
  decided_at: string;
  decided_by: string | null;
}

export async function decisionFor(opId: string): Promise<DecisionRow | null> {
  return getDb().getOptional<DecisionRow>(
    `SELECT id, op_id, decision, rev_after, decided_at, decided_by
     FROM review_decisions WHERE op_id = ?`,
    [opId],
  );
}

export async function listDecisions(shopId: string, limit = 100): Promise<DecisionRow[]> {
  return getDb().getAll<DecisionRow>(
    `SELECT id, op_id, decision, rev_after, decided_at, decided_by
     FROM review_decisions WHERE shop_id = ? ORDER BY decided_at DESC LIMIT ?`,
    [shopId, limit],
  );
}

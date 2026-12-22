// Saves of her IVF plan (ivf_plans) and birth plan (birth_plans) go through
// POST /api/me/plan as a merge, never as a whole-object upsert: each save
// sends the plan as this screen last saw it in her account (`base`) and as
// she wants it (`value`), and the server applies only her change to the
// plan as stored (api/_lib/plan-merge.ts, QA 2026-12-22 lost updates).
// A stale tab never moves a newer IVF trigger time: the stored one is kept
// and `triggerKept` says so.

export type PlanTable = 'ivf_plans' | 'birth_plans';

export type PlanSave =
  | { ok: true; plan: unknown; shared?: boolean; triggerKept: boolean }
  | { ok: false; status?: number };

export async function savePlanMerged(
  table: PlanTable,
  base: unknown,
  value: unknown,
  shared?: { base?: boolean; value: boolean },
  /** IVF: the trigger time she cleared (applied only while it is still the stored one). */
  clearedTriggerAt?: string | null,
): Promise<PlanSave> {
  let r: Response;
  try {
    r = await fetch('/api/me/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table, base: base ?? null, value,
        ...(shared ? { shared: shared.value, baseShared: shared.base } : {}),
        ...(clearedTriggerAt ? { clearedTriggerAt } : {}),
      }),
    });
  } catch {
    return { ok: false };
  }
  if (!r.ok) return { ok: false, status: r.status };
  const out = await r.json().catch(() => null) as { plan?: unknown; shared?: unknown; triggerKept?: unknown } | null;
  if (!out || !out.plan || typeof out.plan !== 'object') return { ok: false, status: r.status };
  return {
    ok: true,
    plan: out.plan,
    ...(typeof out.shared === 'boolean' ? { shared: out.shared } : {}),
    triggerKept: out.triggerKept === true,
  };
}

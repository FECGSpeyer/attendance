// Period logic of the Problemfall rules. Pure (no imports, no Deno globals),
// so it can be tested with
//   node --experimental-strip-types --test supabase/functions/evaluate-critical-rules/period.test.ts

export interface PeriodRule {
  id: string;
  period_type?: string;
  period_days?: number;
  /// "Seit dem letzten Termin dieser Art(en)" (e.g. Vortrag). Saved with
  /// period_type 'all' so older apps that do not know it still parse the
  /// rule; non-empty = the rule counts only after the newest past Termin of
  /// one of these types.
  since_type_ids?: string[] | null;
}

/// The Termin types a rule counts from, or null for a normal period rule.
export function sinceTypeIds(rule: PeriodRule): string[] | null {
  const ids = (rule.since_type_ids ?? []).filter((id) => typeof id === 'string' && id.length > 0);
  return ids.length > 0 ? ids : null;
}

function daysBefore(now: Date, days: number): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return d;
}

/// Start of what a rule counts (exclusive), before "Gespräch geführt".
/// null = no start (all time).
///
/// [sinceStart] is the date of the newest past Termin of the rule's
/// since types (undefined/null when there is none yet: then the rule counts
/// since season start, or all time without one).
export function rulePeriodStart(
  rule: PeriodRule,
  opts: { now: Date; seasonStart: string | null; sinceStart?: Date | null },
): Date | null {
  const season = opts.seasonStart ? new Date(opts.seasonStart) : null;
  if (sinceTypeIds(rule)) {
    return opts.sinceStart ?? season;
  }
  switch (rule.period_type) {
    case 'days':
      return daysBefore(opts.now, rule.period_days || 30);
    case 'season':
      return season;
    case 'all':
      return null;
    default:
      // Legacy rules without period_type
      return rule.period_days ? daysBefore(opts.now, rule.period_days) : null;
  }
}

/// The later of the period start and the last "Gespräch geführt".
export function effectiveStart(periodStart: Date | null, lastSolve: string | null): Date | null {
  const solve = lastSolve ? new Date(lastSolve) : null;
  if (solve && (!periodStart || solve > periodStart)) return solve;
  return periodStart;
}

/// Earliest date to load attendances for all [starts] (null = all time).
export function loadStart(starts: (Date | null)[]): Date {
  let min: Date | null = null;
  for (const s of starts) {
    if (!s) return new Date('2000-01-01');
    if (!min || s < min) min = s;
  }
  return min ?? new Date('2000-01-01');
}

export function diaryProgress(consumed: number | null, target: number | null) {
  if (consumed === null || !Number.isFinite(consumed)) return { state: "unavailable" as const, progress: null, difference: null };
  if (target === null || !Number.isFinite(target)) return { state: "unset" as const, progress: null, difference: null };
  const difference = target - consumed;
  return {
    state: difference < 0 ? "over" as const : difference === 0 ? "on" as const : "under" as const,
    progress: target === 0 ? (consumed > 0 ? 100 : 0) : Math.min(100, Math.max(0, consumed / target * 100)),
    difference: Math.abs(difference),
  };
}
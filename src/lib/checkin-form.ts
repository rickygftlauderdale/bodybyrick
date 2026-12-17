/** Coach's bi-weekly check-in questions (mirrors his original check-in form). */
export type CheckinQuestion = { id: string; label: string; required: boolean; options?: string[]; long?: boolean };

export const CHECKIN_QUESTIONS: CheckinQuestion[] = [
  { id: "followed_workouts", label: "Have you followed your assigned workout protocols?", required: true, options: ["Yes", "No"] },
  { id: "morning_weight", label: "Average morning weight", required: true },
  { id: "age_height", label: "Current age & height", required: true },
  { id: "energy_recovery", label: "How are your energy, strength, and recovery?", required: true, long: true },
  { id: "hit_metrics", label: "Did you hit all assigned metrics this phase?", required: false, options: ["Yes", "No"] },
  { id: "coaching_style", label: "How would you like me to coach you?", required: true, options: ["Be hard on me. No sugar coating.", "Give me some grace, but be upfront.", "I’m barely hanging on. Please bear with me."] },
  { id: "why", label: "Restate why you’re doing this:", required: true, long: true },
  { id: "unwilling", label: "What are you unwilling or unable to change in pursuit of your goal?", required: true, long: true },
  { id: "support", label: "How can I best support you?", required: true, long: true },
  { id: "steps", label: "Average daily steps:", required: true },
  { id: "supplements", label: "List all supplements, PEDs, peptides, and prescription medications you’re taking and include dosing", required: true, long: true },
  { id: "division", label: "If competing, what division? (Bikini, Classic Physique, Bodybuilding, etc.)", required: false },
  { id: "comments", label: "Additional comments:", required: false, long: true },
];

export function missingAnswers(answers: Record<string, string>): CheckinQuestion[] {
  return CHECKIN_QUESTIONS.filter((q) => q.required && !(answers[q.id] ?? "").trim());
}

/** Coaching-style choices, shared with the AI coach profile so both always offer the same options. */
export const COACHING_STYLES: string[] = CHECKIN_QUESTIONS.find((q) => q.id === "coaching_style")?.options ?? [];

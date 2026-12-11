/** Presentation-only cleanup for legacy system messages; stored data stays unchanged. */
export function displaySystemCopy(text: string): string {
  return text
    .replace(/Coach Rick needs/g, "Your coach needs")
    .replace(/Only Coach Rick/g, "Only your coach")
    .replace(/Coach Rick/g, "your coach")
    .replace(/Contact him before changing billing\./g, "Contact your coach before changing billing.")
    .replace(/MyFitnessPal screenshot\(s\)/gi, "food log screenshot(s)")
    .replace(/MyFitnessPal screenshots/gi, "food log screenshots")
    .replace(/MyFitnessPal/gi, "in-app food logging");
}
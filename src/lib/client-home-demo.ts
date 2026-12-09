/**
 * Sample content for the Side Work home dashboard.
 *
 * Everything here is placeholder data the owner asked for while the real
 * features are still being built. It is never read from or written to the
 * database, and the UI labels each section "Demo" so it cannot be mistaken
 * for a client's real results.
 */

export const demoSponsor = {
  initials: "BX",
  name: "Brand X Spirits",
  role: "Community Sponsor",
};

export const demoEngagement = {
  points: 2840,
  rank: 7,
  rankNote: "this week",
};

export type DemoEvent = { emoji: string; title: string; when: string; where: string; spots: string; going: boolean };

export const demoEvents: DemoEvent[] = [
  { emoji: "🌅", title: "Sunrise Run Club", when: "Dec 14 · 6:30 AM", where: "FTL Beach", spots: "11 spots left of 60", going: true },
  { emoji: "🥊", title: "Boxing & Bootcamp", when: "Dec 21 · 8:00 AM", where: "Title Boxing Club FTL", spots: "25 spots left of 80", going: false },
];

export type DemoPost = { emoji: string; author: string; when: string; text: string; likes: number; comments: number };

export const demoFeed: DemoPost[] = [
  { emoji: "🏋️", author: "Marcus T.", when: "2h ago", text: "Just crushed a double shift AND leg day. No excuses.", likes: 24, comments: 6 },
  { emoji: "💪", author: "Sofia R.", when: "4h ago", text: "Meal prepped for the whole week before my Sunday brunch shift.", likes: 31, comments: 8 },
];

export type DemoPrize = { emoji: string; title: string; detail: string; cost: string };

export const demoPrizes: DemoPrize[] = [
  { emoji: "🎁", title: "Side Work merch pack", detail: "Top performer this month", cost: "2,000 pts" },
  { emoji: "🥤", title: "Shaker + towel set", detail: "4-week streak", cost: "1,200 pts" },
];

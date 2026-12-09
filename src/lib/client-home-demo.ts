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
  { emoji: "🧘", title: "Rooftop Yoga + Brunch", when: "Dec 28 · 9:00 AM", where: "W Fort Lauderdale", spots: "8 spots left of 40", going: false },
  { emoji: "🏖️", title: "New Year's Beach Cleanup", when: "Jan 4 · 7:00 AM", where: "Las Olas Beach", spots: "50 spots left of 120", going: false },
];

export type DemoComment = { id: string; emoji: string; author: string; when: string; text: string };
export type DemoPost = {
  id: string;
  emoji: string;
  author: string;
  when: string;
  text: string;
  likes: number;
  comments: number;
  official?: boolean;
  verifiedCheckin?: boolean;
  commentList: DemoComment[];
};

export const demoFeed: DemoPost[] = [
  {
    id: "demo-1",
    emoji: "🏋️",
    author: "Marcus T.",
    when: "2h ago",
    text: "Just crushed a double shift AND leg day. No excuses. 💪",
    likes: 24,
    comments: 3,
    verifiedCheckin: true,
    commentList: [
      { id: "dc-1", emoji: "💪", author: "Sofia R.", when: "1h ago", text: "Beast mode! 🔥 That's the energy we need" },
      { id: "dc-2", emoji: "🔥", author: "Jake M.", when: "1h ago", text: "Double shift + leg day is insane. Respect." },
      { id: "dc-3", emoji: "🎽", author: "Lexi W.", when: "45m ago", text: "This man is built different" },
    ],
  },
  {
    id: "demo-2",
    emoji: "💪",
    author: "Sofia R.",
    when: "4h ago",
    text: "Meal prepped for the whole week before my Sunday brunch shift. Game changer.",
    likes: 31,
    comments: 2,
    commentList: [
      { id: "dc-4", emoji: "🏋️", author: "Marcus T.", when: "3h ago", text: "Drop the prep list!" },
      { id: "dc-5", emoji: "⭐", author: "Nina K.", when: "2h ago", text: "Brunch shift survival kit right there." },
    ],
  },
  {
    id: "demo-3",
    emoji: "🏆",
    author: "Side Work",
    when: "6h ago",
    text: "This week's top performer: Marcus T. with 21 days straight! Merch pack incoming 🎁",
    likes: 45,
    comments: 2,
    official: true,
    commentList: [
      { id: "dc-6", emoji: "🔥", author: "Jake M.", when: "5h ago", text: "Well deserved 👏" },
      { id: "dc-7", emoji: "💪", author: "Sofia R.", when: "4h ago", text: "Coming for that spot next week!" },
    ],
  },
  {
    id: "demo-4",
    emoji: "🔥",
    author: "Jake M.",
    when: "8h ago",
    text: "Beach cleanup event was incredible. 80 people showed up. This community is different.",
    likes: 52,
    comments: 1,
    commentList: [
      { id: "dc-8", emoji: "⭐", author: "Nina K.", when: "7h ago", text: "Best Sunday morning in FTL!" },
    ],
  },
];

export type DemoPrize = { id: string; emoji: string; title: string; detail: string; cost: string; points: number; claimed?: boolean };

export const demoPrizes: DemoPrize[] = [
  { id: "p-tee", emoji: "👕", title: "Side Work Tee", detail: "Heavyweight cotton", cost: "1,000 pts", points: 1000 },
  { id: "p-shaker", emoji: "🥤", title: "Shaker Bottle", detail: "Insulated 24 oz", cost: "750 pts", points: 750, claimed: true },
  { id: "p-bands", emoji: "💪", title: "Resistance Band Set", detail: "5-level travel kit", cost: "1,500 pts", points: 1500 },
  { id: "p-vip", emoji: "🎟️", title: "VIP Event Seat", detail: "Front-row monthly event", cost: "2,000 pts", points: 2000 },
  { id: "p-gun", emoji: "🔫", title: "Massage Gun", detail: "Deep tissue recovery", cost: "3,500 pts", points: 3500 },
  { id: "p-bag", emoji: "🎒", title: "Gym Bag", detail: "Ventilated shift-to-gym", cost: "2,500 pts", points: 2500 },
];

export type RankCategory = "workouts" | "streak" | "meals" | "points";
export type RankEntry = { rank: number; emoji: string; name: string; bar: string; value: string; unit: string; isYou?: boolean };

export const demoRankCategories: { id: RankCategory; label: string }[] = [
  { id: "workouts", label: "Most Workouts (Dec)" },
  { id: "streak", label: "Longest Active Streak" },
  { id: "meals", label: "Meal Plan Consistency" },
  { id: "points", label: "Total Points Earned" },
];

export const demoPlayerRankings: Record<RankCategory, RankEntry[]> = {
  workouts: [
    { rank: 1, emoji: "🏋️", name: "Marcus T.", bar: "Stache FTL", value: "22", unit: "WORKOUTS" },
    { rank: 2, emoji: "💪", name: "Sofia R.", bar: "The Wharf", value: "19", unit: "WORKOUTS" },
    { rank: 3, emoji: "🔥", name: "Jake M.", bar: "Rhythm & Vine", value: "18", unit: "WORKOUTS" },
    { rank: 4, emoji: "🎯", name: "You", bar: "Stache FTL", value: "15", unit: "WORKOUTS", isYou: true },
    { rank: 5, emoji: "⭐", name: "Nina K.", bar: "Blue Martini", value: "14", unit: "WORKOUTS" },
  ],
  streak: [
    { rank: 1, emoji: "🏋️", name: "Marcus T.", bar: "Stache FTL", value: "21", unit: "DAYS" },
    { rank: 2, emoji: "💪", name: "Sofia R.", bar: "The Wharf", value: "18", unit: "DAYS" },
    { rank: 3, emoji: "🎯", name: "You", bar: "Stache FTL", value: "12", unit: "DAYS", isYou: true },
    { rank: 4, emoji: "🔥", name: "Jake M.", bar: "Rhythm & Vine", value: "11", unit: "DAYS" },
    { rank: 5, emoji: "⭐", name: "Nina K.", bar: "Blue Martini", value: "9", unit: "DAYS" },
  ],
  meals: [
    { rank: 1, emoji: "💪", name: "Sofia R.", bar: "The Wharf", value: "96%", unit: "ON TARGET" },
    { rank: 2, emoji: "🏋️", name: "Marcus T.", bar: "Stache FTL", value: "91%", unit: "ON TARGET" },
    { rank: 3, emoji: "⭐", name: "Nina K.", bar: "Blue Martini", value: "88%", unit: "ON TARGET" },
    { rank: 4, emoji: "🎯", name: "You", bar: "Stache FTL", value: "84%", unit: "ON TARGET", isYou: true },
    { rank: 5, emoji: "🔥", name: "Jake M.", bar: "Rhythm & Vine", value: "79%", unit: "ON TARGET" },
  ],
  points: [
    { rank: 1, emoji: "🏋️", name: "Marcus T.", bar: "Stache FTL", value: "4,120", unit: "PTS" },
    { rank: 2, emoji: "💪", name: "Sofia R.", bar: "The Wharf", value: "3,680", unit: "PTS" },
    { rank: 3, emoji: "🔥", name: "Jake M.", bar: "Rhythm & Vine", value: "3,290", unit: "PTS" },
    { rank: 4, emoji: "🎯", name: "You", bar: "Stache FTL", value: "2,840", unit: "PTS", isYou: true },
    { rank: 5, emoji: "⭐", name: "Nina K.", bar: "Blue Martini", value: "2,510", unit: "PTS" },
  ],
};

export const demoBarRankings: Record<RankCategory, RankEntry[]> = {
  workouts: [
    { rank: 1, emoji: "🍸", name: "Stache FTL", bar: "14 active members", value: "184", unit: "WORKOUTS" },
    { rank: 2, emoji: "⚓", name: "The Wharf FTL", bar: "18 active members", value: "162", unit: "WORKOUTS" },
    { rank: 3, emoji: "🌿", name: "Rhythm & Vine", bar: "11 active members", value: "129", unit: "WORKOUTS" },
    { rank: 4, emoji: "💎", name: "Blue Martini", bar: "9 active members", value: "98", unit: "WORKOUTS" },
  ],
  streak: [
    { rank: 1, emoji: "🍸", name: "Stache FTL", bar: "Avg team streak", value: "11.4", unit: "DAYS" },
    { rank: 2, emoji: "⚓", name: "The Wharf FTL", bar: "Avg team streak", value: "9.8", unit: "DAYS" },
    { rank: 3, emoji: "🌿", name: "Rhythm & Vine", bar: "Avg team streak", value: "8.2", unit: "DAYS" },
    { rank: 4, emoji: "💎", name: "Blue Martini", bar: "Avg team streak", value: "7.5", unit: "DAYS" },
  ],
  meals: [
    { rank: 1, emoji: "⚓", name: "The Wharf FTL", bar: "Weekly diary logs", value: "89%", unit: "ON TARGET" },
    { rank: 2, emoji: "🍸", name: "Stache FTL", bar: "Weekly diary logs", value: "86%", unit: "ON TARGET" },
    { rank: 3, emoji: "💎", name: "Blue Martini", bar: "Weekly diary logs", value: "81%", unit: "ON TARGET" },
    { rank: 4, emoji: "🌿", name: "Rhythm & Vine", bar: "Weekly diary logs", value: "77%", unit: "ON TARGET" },
  ],
  points: [
    { rank: 1, emoji: "🍸", name: "Stache FTL", bar: "14 active members", value: "28.4k", unit: "PTS" },
    { rank: 2, emoji: "⚓", name: "The Wharf FTL", bar: "18 active members", value: "26.1k", unit: "PTS" },
    { rank: 3, emoji: "🌿", name: "Rhythm & Vine", bar: "11 active members", value: "19.8k", unit: "PTS" },
    { rank: 4, emoji: "💎", name: "Blue Martini", bar: "9 active members", value: "15.2k", unit: "PTS" },
  ],
};

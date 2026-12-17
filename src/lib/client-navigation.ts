import { Dumbbell, Home, Settings, Users, Utensils } from "lucide-react";

export const clientNavigation = [
  { to: "/client/home", label: "Home", icon: Home },
  { to: "/client", label: "Train", icon: Dumbbell },
  { to: "/client/diary", label: "Food", icon: Utensils },
  { to: "/client/feed", label: "Community", icon: Users },
  { to: "/me", label: "Me", icon: Settings },
] as const;

export const communityNavigation = [
  { to: "/client/feed", label: "Feed" },
  { to: "/client/events", label: "Meetups" },
  { to: "/client/chat", label: "Chat" },
  { to: "/client/rank", label: "Rank" },
] as const;

export function isCommunityPath(path: string): boolean {
  return communityNavigation.some((item) => item.to === path.replace(/\/$/, ""));
}

export function isClientHomeThemed(path: string): boolean {
  const normalized = path.replace(/\/$/, "");
  return isCommunityPath(normalized) || ["/client/home", "/client/prizes", "/client/coach-memory"].includes(normalized);
}

export function isClientTabActive(to: string, path: string): boolean {
  const normalized = path.replace(/\/$/, "");
  return to === "/client/feed" ? isCommunityPath(normalized) : to === normalized;
}
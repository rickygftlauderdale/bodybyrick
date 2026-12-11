import { describe, expect, it } from "vitest";
import { clientNavigation, communityNavigation, isClientHomeThemed, isClientTabActive } from "@/lib/client-navigation";

describe("client navigation", () => {
  it("has exactly the five requested client destinations", () => {
    expect(clientNavigation.map((item) => item.to)).toEqual(["/client/home", "/client", "/client/diary", "/client/feed", "/me"]);
  });

  it("keeps all four community destinations reachable", () => {
    expect(communityNavigation.map((item) => item.to)).toEqual(["/client/feed", "/client/events", "/client/chat", "/client/rank"]);
  });

  it.each(["/client/feed", "/client/events", "/client/chat", "/client/rank"])("selects Community on %s", (path) => {
    expect(clientNavigation.filter((item) => isClientTabActive(item.to, path)).map((item) => item.to)).toEqual(["/client/feed"]);
  });

  it.each(["/client/home", "/client/feed", "/client/events", "/client/chat", "/client/rank", "/client/prizes"])("retains the home theme on %s", (path) => {
    expect(isClientHomeThemed(path)).toBe(true);
  });

  it.each(["/client", "/client/diary", "/me"])("does not select Community on %s", (path) => {
    expect(isClientTabActive("/client/feed", path)).toBe(false);
    expect(isClientTabActive(path, path)).toBe(true);
  });

  it("supports a trailing slash without treating training children as Home", () => {
    expect(isClientTabActive("/client/feed", "/client/events/")).toBe(true);
    expect(isClientTabActive("/client/home", "/client/workout/session")).toBe(false);
  });
});
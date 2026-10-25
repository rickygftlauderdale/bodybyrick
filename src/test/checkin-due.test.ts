import { describe, expect, it } from "vitest";
import { checkinDue } from "@/lib/me";

const now = new Date("2026-10-25T12:00:00Z");

describe("check-in interval", () => {
  it("weekly client is due 7 days after the last check-in", () => {
    expect(checkinDue("2026-10-18T12:00:00Z", 1, now).due).toBe(true);
    expect(checkinDue("2026-10-19T12:00:00Z", 1, now).due).toBe(false);
  });
  it("two-week client is not due after 8 days, due after 14", () => {
    expect(checkinDue("2026-10-17T12:00:00Z", 2, now).due).toBe(false);
    expect(checkinDue("2026-10-11T12:00:00Z", 2, now).due).toBe(true);
  });
  it("a client with no check-ins is due now", () => {
    expect(checkinDue(null, 2, now).due).toBe(true);
  });
});

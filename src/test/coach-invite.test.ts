import { describe, expect, it } from "vitest";
import { freeTrialJoinUrl, inviteJoinUrl, PUBLIC_APP_URL } from "@/lib/coach-invite";

describe("coach invite links", () => {
  it("builds the exact production free-trial URL", () => {
    const url = freeTrialJoinUrl("TESTCODE");
    expect(url).toBe("https://bodybyrickfitness.com/join/TESTCODE?mode=trial");
    expect(url).not.toContain("lovable.app");
    expect(url).toContain("mode=trial");
  });

  it("uses the production host for pay-now sharing too", () => {
    expect(PUBLIC_APP_URL).toBe("https://bodybyrickfitness.com");
    expect(inviteJoinUrl("TESTCODE", "pay_now")).toBe("https://bodybyrickfitness.com/join/TESTCODE?mode=pay_now");
  });
});

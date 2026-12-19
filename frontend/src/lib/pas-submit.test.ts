/**
 * Permanent regression tests for the production submit-gate registration
 * function (HC-05C, from the HC-05B independent review).
 *
 * The HC-05B lifecycle suite replicated the route's submit gate in a
 * local applySubmitGate helper, so it could pass even if the page
 * regressed. The registration decision and the inquiry-bundle map update
 * now live in production code — registerSubmitInquiryBundle in
 * lib/pas-submit.ts — which routes/pas/index.tsx calls directly, and
 * which these tests (and the lifecycle suite) exercise.
 *
 * Behaviour under test: a submit entry with ANY pended service line
 * registers its scenario's $inquire bundle for auto-poll, independent
 * of item order or sequence numbering; anything else does not register.
 * Synthetic data only.
 */
import { describe, expect, it } from "vitest";
import { registerSubmitInquiryBundle } from "@/lib/pas-submit";
import type { ItemReviewAction, ReviewActionCode } from "@/lib/pas-types";

const AUTH_ID = "auth-1";
const SUBMIT_BUNDLE = { resourceType: "Bundle", id: "submit-bundle" };
const INQUIRE_BUNDLE = { resourceType: "Bundle", id: "inquire-bundle" };
const VARIANTS = [
  { operation: "$submit" as const, bundle: SUBMIT_BUNDLE },
  { operation: "$inquire" as const, bundle: INQUIRE_BUNDLE },
];

function entry(
  items: Array<[number, ReviewActionCode]> | null,
  authorizationId: string | null = AUTH_ID,
) {
  const itemReviewActions: ItemReviewAction[] | null = items
    ? items.map(([sequence, code]) => ({ sequence, code }))
    : null;
  return {
    reviewAction: items?.[0]?.[1] ?? null,
    itemReviewActions,
    authorizationId,
  };
}

describe("registerSubmitInquiryBundle (production submit gate)", () => {
  it("mixed in-order [1 A1, 2 A4] registers the $inquire bundle", () => {
    const map = new Map<string, object>();
    const registered = registerSubmitInquiryBundle(
      entry([
        [1, "A1"],
        [2, "A4"],
      ]),
      VARIANTS,
      map,
    );
    expect(registered).toBe(true);
    expect(map.get(AUTH_ID)).toBe(INQUIRE_BUNDLE);
  });

  it("mixed reversed [2 A4, 1 A1] registers the $inquire bundle", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [2, "A4"],
          [1, "A1"],
        ]),
        VARIANTS,
        map,
      ),
    ).toBe(true);
    expect(map.get(AUTH_ID)).toBe(INQUIRE_BUNDLE);
  });

  it("nonconsecutive mixed [2 A1, 7 A4] registers", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [2, "A1"],
          [7, "A4"],
        ]),
        VARIANTS,
        map,
      ),
    ).toBe(true);
  });

  it("denied + pended [1 A2, 2 A4] registers", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [1, "A2"],
          [2, "A4"],
        ]),
        VARIANTS,
        map,
      ),
    ).toBe(true);
  });

  it("single pended line registers via the summary code", () => {
    const map = new Map<string, object>();
    expect(registerSubmitInquiryBundle(entry([[1, "A4"]]), VARIANTS, map)).toBe(
      true,
    );
    expect(map.get(AUTH_ID)).toBe(INQUIRE_BUNDLE);
  });

  it("all certified does not register", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [1, "A1"],
          [2, "A1"],
        ]),
        VARIANTS,
        map,
      ),
    ).toBe(false);
    expect(map.size).toBe(0);
  });

  it("pended entry without an authorization id does not register", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry(
          [
            [1, "A1"],
            [2, "A4"],
          ],
          null,
        ),
        VARIANTS,
        map,
      ),
    ).toBe(false);
    expect(map.size).toBe(0);
  });

  it("pended entry without a $inquire variant does not register", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [1, "A1"],
          [2, "A4"],
        ]),
        [{ operation: "$submit" as const, bundle: SUBMIT_BUNDLE }],
        map,
      ),
    ).toBe(false);
    expect(map.size).toBe(0);
  });

  it("no scenario variants does not register", () => {
    const map = new Map<string, object>();
    expect(
      registerSubmitInquiryBundle(
        entry([
          [1, "A1"],
          [2, "A4"],
        ]),
        undefined,
        map,
      ),
    ).toBe(false);
    expect(map.size).toBe(0);
  });
});

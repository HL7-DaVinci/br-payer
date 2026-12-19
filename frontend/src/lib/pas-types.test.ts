/**
 * Regression tests: ClaimResponse service-line extraction must bind each
 * review action to the FHIR itemSequence of its item — never to array
 * position. Response item order is not guaranteed to match request order,
 * and sequence numbers need not be consecutive.
 */
import { describe, expect, it } from "vitest";
import {
  extractAllItemReviewActions,
  PAS_EXT,
  X12_REVIEW_ACTION_SYSTEM,
} from "@/lib/pas-types";

type Code = "A1" | "A2" | "A4" | "A6";

function makeItem(itemSequence: number | undefined, code: Code) {
  return {
    ...(itemSequence !== undefined ? { itemSequence } : {}),
    adjudication: [
      {
        category: {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/adjudication",
              code: "submitted",
            },
          ],
        },
        extension: [
          {
            url: PAS_EXT.REVIEW_ACTION,
            extension: [
              {
                url: PAS_EXT.REVIEW_ACTION_CODE,
                valueCodeableConcept: {
                  coding: [
                    { system: X12_REVIEW_ACTION_SYSTEM, code, display: code },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

function makeClaimResponse(items: Array<[number | undefined, Code]>) {
  return {
    resourceType: "ClaimResponse",
    id: "auth-1",
    status: "active",
    type: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/claim-type",
          code: "professional",
        },
      ],
    },
    use: "preauthorization",
    patient: { reference: "Patient/synthetic-1" },
    created: "2026-12-19T00:00:00Z",
    insurer: { reference: "Organization/synthetic-payer" },
    outcome: "queued",
    item: items.map(([seq, code]) => makeItem(seq, code)),
  };
}

describe("extractAllItemReviewActions — itemSequence binding", () => {
  it("binds codes to itemSequence when items are in request order", () => {
    const cr = makeClaimResponse([
      [1, "A1"],
      [2, "A4"],
    ]);
    expect(extractAllItemReviewActions(cr)).toEqual([
      { sequence: 1, code: "A1", authNumber: undefined },
      { sequence: 2, code: "A4", authNumber: undefined },
    ]);
  });

  it("binds codes to itemSequence when the response reverses item order", () => {
    const cr = makeClaimResponse([
      [2, "A4"],
      [1, "A1"],
    ]);
    expect(extractAllItemReviewActions(cr)).toEqual([
      { sequence: 2, code: "A4", authNumber: undefined },
      { sequence: 1, code: "A1", authNumber: undefined },
    ]);
  });

  it("preserves nonconsecutive sequence numbers (2 and 7), in order", () => {
    const cr = makeClaimResponse([
      [2, "A1"],
      [7, "A4"],
    ]);
    expect(extractAllItemReviewActions(cr)).toEqual([
      { sequence: 2, code: "A1", authNumber: undefined },
      { sequence: 7, code: "A4", authNumber: undefined },
    ]);
  });

  it("preserves nonconsecutive sequence numbers (7 and 2), reversed", () => {
    const cr = makeClaimResponse([
      [7, "A4"],
      [2, "A1"],
    ]);
    expect(extractAllItemReviewActions(cr)).toEqual([
      { sequence: 7, code: "A4", authNumber: undefined },
      { sequence: 2, code: "A1", authNumber: undefined },
    ]);
  });

  it("does not invent a positional sequence for an item without itemSequence", () => {
    const cr = makeClaimResponse([
      [undefined, "A1"],
      [2, "A4"],
    ]);
    // Only the item carrying a real itemSequence can be labelled reliably;
    // with fewer than 2 labelled items the extractor returns null rather
    // than guessing a sequence from array position.
    expect(extractAllItemReviewActions(cr)).toBeNull();
  });
});

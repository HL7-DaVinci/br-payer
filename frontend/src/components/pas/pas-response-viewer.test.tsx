/**
 * Permanent regression tests for the PAS Response viewer description
 * (HC-05C, from the HC-05B independent review).
 *
 * The review reproduced an inconsistency: clicking "Response" on a
 * PasTimelineEntry forwarded a viewer description whose status derived
 * from the scalar (first-item) reviewAction, so two entries with
 * identical per-line decisions showed different statuses depending on
 * item order — "Certified" for mixed12/mixed27, "Pended" for
 * mixed21/mixed72. A mixed entry must read "Mixed decisions — pending"
 * in both orders; homogeneous and single-line behaviour is preserved;
 * error entries keep error precedence.
 *
 * These tests click the real Response button on the rendered entry and
 * assert the status part of the description handed to onViewJson (the
 * description the page forwards to JsonViewerDialog). Synthetic data.
 */
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PasTimelineEntry } from "@/components/pas/pas-timeline-entry";
import type { TimelineEntry } from "@/lib/pas-types";
import {
  extractAdminRefNumber,
  extractAllItemReviewActions,
  extractAuthorizationNumber,
  extractClaimResponseFromBundle,
  extractPreAuthPeriod,
  extractReviewAction,
  PAS_EXT,
  X12_REVIEW_ACTION_SYSTEM,
} from "@/lib/pas-types";

const AUTH_ID = "auth-1";

type Code = "A1" | "A2" | "A4";

function makeItem(itemSequence: number, code: Code) {
  return {
    itemSequence,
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

function responseBundle(items: Array<[number, Code]>) {
  return {
    resourceType: "Bundle",
    type: "collection",
    entry: [
      {
        fullUrl: `http://example.org/ClaimResponse/${AUTH_ID}`,
        resource: {
          resourceType: "ClaimResponse",
          id: AUTH_ID,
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
          request: { reference: "Claim/claim-1" },
          outcome: "queued",
          item: items.map(([seq, code]) => makeItem(seq, code)),
        },
      },
    ],
  };
}

/** Entry built with the route's own extractor sequence, as an inquiry entry. */
function buildEntry(items: Array<[number, Code]>): TimelineEntry {
  const responseData = responseBundle(items);
  const cr = extractClaimResponseFromBundle(responseData);
  return {
    id: `inq-${Math.random()}`,
    timestamp: new Date("2026-12-19T00:00:00Z"),
    source: "user",
    operation: "$inquire",
    payloadType: "inquiry",
    requestBundle: { resourceType: "Bundle", type: "collection", entry: [] },
    responseData,
    error: null,
    authorizationId: AUTH_ID,
    reviewAction: cr ? extractReviewAction(cr) : null,
    authorizationNumber: cr ? extractAuthorizationNumber(cr) : null,
    adminRefNumber: cr ? extractAdminRefNumber(cr) : null,
    preAuthPeriod: cr ? extractPreAuthPeriod(cr) : null,
    itemReviewActions: cr ? extractAllItemReviewActions(cr) : null,
    durationMs: 1,
  };
}

/** Clicks the entry's Response button and returns the viewer status —
 *  the part of the onViewJson description before the " - <timestamp>". */
function viewerStatus(entry: TimelineEntry): string {
  const onViewJson = vi.fn();
  const { container, unmount } = render(
    <PasTimelineEntry entry={entry} onViewJson={onViewJson} />,
  );
  const button = [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("Response"),
  );
  expect(button, "Response button should be rendered").toBeTruthy();
  fireEvent.click(button as HTMLButtonElement);
  expect(onViewJson).toHaveBeenCalledTimes(1);
  const description = onViewJson.mock.calls[0][2] as string;
  unmount();
  return description.split(" - ")[0];
}

describe("PAS Response viewer description (HC-05C)", () => {
  it("mixed12 [1 A1, 2 A4] reads Mixed decisions — pending, not Certified", () => {
    expect(
      viewerStatus(
        buildEntry([
          [1, "A1"],
          [2, "A4"],
        ]),
      ),
    ).toBe("Mixed decisions — pending");
  });

  it("mixed21 [2 A4, 1 A1] reads Mixed decisions — pending, not Pended", () => {
    expect(
      viewerStatus(
        buildEntry([
          [2, "A4"],
          [1, "A1"],
        ]),
      ),
    ).toBe("Mixed decisions — pending");
  });

  it("mixed27 [2 A1, 7 A4] reads Mixed decisions — pending, not Certified", () => {
    expect(
      viewerStatus(
        buildEntry([
          [2, "A1"],
          [7, "A4"],
        ]),
      ),
    ).toBe("Mixed decisions — pending");
  });

  it("mixed72 [7 A4, 2 A1] reads Mixed decisions — pending, not Pended", () => {
    expect(
      viewerStatus(
        buildEntry([
          [7, "A4"],
          [2, "A1"],
        ]),
      ),
    ).toBe("Mixed decisions — pending");
  });

  it("mixed with a denied line [1 A2, 2 A4] reads Mixed decisions — pending", () => {
    expect(
      viewerStatus(
        buildEntry([
          [1, "A2"],
          [2, "A4"],
        ]),
      ),
    ).toBe("Mixed decisions — pending");
  });

  it("homogeneous certified [1 A1, 2 A1] still reads Certified", () => {
    expect(
      viewerStatus(
        buildEntry([
          [1, "A1"],
          [2, "A1"],
        ]),
      ),
    ).toBe("Certified");
  });

  it("homogeneous pended [1 A4, 2 A4] still reads Pended", () => {
    expect(
      viewerStatus(
        buildEntry([
          [1, "A4"],
          [2, "A4"],
        ]),
      ),
    ).toBe("Pended");
  });

  it("single certified line [1 A1] still reads Certified", () => {
    expect(viewerStatus(buildEntry([[1, "A1"]]))).toBe("Certified");
  });

  it("single pended line [1 A4] still reads Pended", () => {
    expect(viewerStatus(buildEntry([[1, "A4"]]))).toBe("Pended");
  });

  it("error precedence: an error entry with mixed lines still reads Error", () => {
    const entry = buildEntry([
      [1, "A1"],
      [2, "A4"],
    ]);
    // Directly exercise the onClick precedence branch: error is checked
    // before any review-action status, mixed or otherwise.
    entry.error = { status: 500, message: "synthetic error" } as any;
    expect(viewerStatus(entry)).toBe("Error 500");
  });
});

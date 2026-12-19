/**
 * Regression tests: monitoring eligibility is an any-item property.
 * If ANY service line is still pended (A4), the authorization stays
 * eligible for monitoring — at initial submission, after a manual
 * inquiry, and during automatic inquiry — and a mixed outcome must
 * never be treated as fully certified/resolved.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePasTimeline } from "@/hooks/use-pas-timeline";
import type { ItemReviewAction, TimelineEntry } from "@/lib/pas-types";
import {
  hasPendedItemReviewAction,
  isTimelineEntryPended,
} from "@/lib/pas-types";

function makeEntry(
  reviewAction: TimelineEntry["reviewAction"],
  itemReviewActions: ItemReviewAction[] | null,
  overrides: Partial<TimelineEntry> = {},
): TimelineEntry {
  return {
    id: `entry-${Math.random()}`,
    timestamp: new Date(),
    source: "user",
    operation: "$submit",
    payloadType: "submit",
    requestBundle: null,
    responseData: null,
    error: null,
    authorizationId: "auth-1",
    reviewAction,
    authorizationNumber: null,
    adminRefNumber: null,
    preAuthPeriod: null,
    itemReviewActions,
    durationMs: 1,
    ...overrides,
  };
}

describe("hasPendedItemReviewAction / isTimelineEntryPended", () => {
  it("is true when any line is A4, even if the first line is certified", () => {
    const actions: ItemReviewAction[] = [
      { sequence: 1, code: "A1" },
      { sequence: 2, code: "A4" },
    ];
    expect(hasPendedItemReviewAction(actions)).toBe(true);
    expect(isTimelineEntryPended(makeEntry("A1", actions))).toBe(true);
  });

  it("is true for a reversed mixed outcome (pended line first)", () => {
    const actions: ItemReviewAction[] = [
      { sequence: 2, code: "A4" },
      { sequence: 1, code: "A1" },
    ];
    expect(isTimelineEntryPended(makeEntry("A4", actions))).toBe(true);
  });

  it("is false when every line is resolved", () => {
    const actions: ItemReviewAction[] = [
      { sequence: 1, code: "A1" },
      { sequence: 2, code: "A1" },
    ];
    expect(hasPendedItemReviewAction(actions)).toBe(false);
    expect(isTimelineEntryPended(makeEntry("A1", actions))).toBe(false);
  });

  it("falls back to the summary code for single-line entries", () => {
    expect(isTimelineEntryPended(makeEntry("A4", null))).toBe(true);
    expect(isTimelineEntryPended(makeEntry("A1", null))).toBe(false);
    expect(isTimelineEntryPended(makeEntry(null, null))).toBe(false);
  });
});

describe("usePasTimeline — any-item-pended grouping", () => {
  it("keeps a mixed initial submission eligible for monitoring", () => {
    const { result } = renderHook(() => usePasTimeline());
    act(() => {
      result.current.addEntry(
        makeEntry("A1", [
          { sequence: 1, code: "A1" },
          { sequence: 2, code: "A4" },
        ]),
      );
    });
    expect(result.current.pendedAuthorizationIds).toEqual(["auth-1"]);
    expect(result.current.authorizationGroups[0].isPended).toBe(true);
  });

  it("keeps monitoring after a manual inquiry that leaves a line pended", () => {
    const { result } = renderHook(() => usePasTimeline());
    act(() => {
      result.current.addEntry(
        makeEntry("A4", [
          { sequence: 1, code: "A4" },
          { sequence: 2, code: "A4" },
        ]),
      );
    });
    act(() => {
      result.current.addEntry(
        makeEntry(
          "A1",
          [
            { sequence: 1, code: "A1" },
            { sequence: 2, code: "A4" },
          ],
          { operation: "$inquire", source: "user" },
        ),
      );
    });
    expect(result.current.pendedAuthorizationIds).toEqual(["auth-1"]);
  });

  it("stops monitoring only when every line is eventually resolved", () => {
    const { result } = renderHook(() => usePasTimeline());
    act(() => {
      result.current.addEntry(
        makeEntry("A1", [
          { sequence: 1, code: "A1" },
          { sequence: 2, code: "A4" },
        ]),
      );
    });
    expect(result.current.pendedAuthorizationIds).toEqual(["auth-1"]);
    act(() => {
      result.current.addEntry(
        makeEntry(
          "A1",
          [
            { sequence: 1, code: "A1" },
            { sequence: 2, code: "A1" },
          ],
          { operation: "$inquire", source: "auto-poll" },
        ),
      );
    });
    expect(result.current.pendedAuthorizationIds).toEqual([]);
    expect(result.current.authorizationGroups[0].isPended).toBe(false);
  });

  it("retains the pended state across an error entry", () => {
    const { result } = renderHook(() => usePasTimeline());
    act(() => {
      result.current.addEntry(
        makeEntry("A1", [
          { sequence: 1, code: "A1" },
          { sequence: 2, code: "A4" },
        ]),
      );
    });
    act(() => {
      result.current.addEntry(
        makeEntry(null, null, {
          operation: "$inquire",
          source: "auto-poll",
          error: new Error("synthetic 500"),
          authorizationId: "auth-1",
        }),
      );
    });
    expect(result.current.pendedAuthorizationIds).toEqual(["auth-1"]);
  });
});

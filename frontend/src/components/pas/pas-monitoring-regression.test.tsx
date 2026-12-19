/**
 * Permanent lifecycle regression tests for PAS monitoring.
 *
 * Drives the PAS route's own building blocks exactly as routes/pas/index.tsx
 * wires them: buildSubmitEntry's extractor sequence, the production submit
 * gate registerSubmitInquiryBundle (lib/pas-submit — the function the route
 * itself calls since HC-05C; earlier versions of this suite replicated the
 * gate in a local helper, which the HC-05B independent review flagged),
 * usePasTimeline (pended membership), usePasAutoPoll (fetch to
 * {serverUrl}/Claim/$inquire on a 5s interval), and PasTimelineEntry
 * rendering (visible per-line labels).
 *
 * Covered: both item orders, nonconsecutive sequence numbers (2 and 7),
 * initial monitoring (submit gate), continued monitoring (manual and
 * automatic inquiry), and eventual resolution. Synthetic data only.
 */
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PasTimelineEntry } from "@/components/pas/pas-timeline-entry";
import { usePasAutoPoll } from "@/hooks/use-pas-autopoll";
import { usePasTimeline } from "@/hooks/use-pas-timeline";
import { registerSubmitInquiryBundle } from "@/lib/pas-submit";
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
const SERVER = "https://synthetic.invalid/fhir";

type Code = "A1" | "A4";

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

function makeClaimResponse(items: Array<[number, Code]>) {
  return {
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
  };
}

function responseBundle(items: Array<[number, Code]>) {
  return {
    resourceType: "Bundle",
    type: "collection",
    entry: [
      {
        fullUrl: `http://example.org/ClaimResponse/${AUTH_ID}`,
        resource: makeClaimResponse(items),
      },
    ],
  };
}

function inquiryParameters(items: Array<[number, Code]>) {
  return {
    resourceType: "Parameters",
    parameter: [{ name: "responseBundle", resource: responseBundle(items) }],
  };
}

function inquiryBundle(sequences: number[]) {
  return {
    resourceType: "Bundle",
    type: "collection",
    entry: [
      {
        resource: {
          resourceType: "Claim",
          id: "claim-1",
          item: sequences.map((sequence) => ({ sequence })),
        },
      },
    ],
  };
}

/** Verbatim replica of the route's buildSubmitEntry extractor sequence. */
function buildSubmitEntry(responseData: object): TimelineEntry {
  const cr = extractClaimResponseFromBundle(responseData);
  return {
    id: `submit-${Math.random()}`,
    timestamp: new Date(),
    source: "user",
    operation: "$submit",
    payloadType: "submit",
    requestBundle: inquiryBundle([1, 2]),
    responseData,
    error: null,
    authorizationId: (cr as { id?: string } | null)?.id ?? null,
    reviewAction: cr ? extractReviewAction(cr) : null,
    authorizationNumber: cr ? extractAuthorizationNumber(cr) : null,
    adminRefNumber: cr ? extractAdminRefNumber(cr) : null,
    preAuthPeriod: cr ? extractPreAuthPeriod(cr) : null,
    itemReviewActions: cr ? extractAllItemReviewActions(cr) : null,
    durationMs: 1,
  };
}

/** Verbatim replica of the route's buildInquireEntries for a target auth. */
function buildInquireEntry(responseParams: object): TimelineEntry {
  const cr = extractClaimResponseFromBundle(
    (responseParams as any).parameter[0].resource,
  );
  return {
    id: `inq-${Math.random()}`,
    timestamp: new Date(),
    source: "user",
    operation: "$inquire",
    payloadType: "inquiry",
    requestBundle: inquiryBundle([1, 2]),
    responseData: responseParams,
    error: null,
    authorizationId: (cr as { id?: string } | null)?.id ?? null,
    reviewAction: cr ? extractReviewAction(cr) : null,
    authorizationNumber: cr ? extractAuthorizationNumber(cr) : null,
    adminRefNumber: cr ? extractAdminRefNumber(cr) : null,
    preAuthPeriod: cr ? extractPreAuthPeriod(cr) : null,
    itemReviewActions: cr ? extractAllItemReviewActions(cr) : null,
    durationMs: 1,
  };
}

function labelsOf(entry: TimelineEntry): string[] {
  const { container, unmount } = render(
    <PasTimelineEntry entry={entry} onViewJson={() => {}} />,
  );
  const labels = container.innerHTML.match(/Item \d+: A\d/g) ?? [];
  unmount();
  return labels as string[];
}

type Timeline = ReturnType<typeof usePasTimeline>;
let timeline: Timeline;
let inquiryMap: Map<string, object>;

function Screen() {
  timeline = usePasTimeline();
  usePasAutoPoll({
    serverUrl: SERVER,
    config: { enabled: true, intervalSeconds: 5 },
    pendedAuthorizationIds: timeline.pendedAuthorizationIds,
    getInquiryBundle: (authId) => inquiryMap.get(authId) ?? null,
    onResult: timeline.addEntry,
  });
  return null;
}

let fetchQueue: Array<{ kind: "ok"; params: object } | { kind: "error" }>;
let fetchCalls: Array<{ url: string; body: unknown }>;

function installFetch() {
  fetchCalls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: { body: string }) => {
      fetchCalls.push({ url, body: JSON.parse(options.body) });
      const next = fetchQueue.shift();
      if (!next) throw new Error("fetch queue exhausted");
      if (next.kind === "error") {
        return new Response(
          JSON.stringify({
            resourceType: "OperationOutcome",
            issue: [{ severity: "error", diagnostics: "synthetic 500" }],
          }),
          { status: 500, statusText: "Internal Server Error" },
        );
      }
      return new Response(JSON.stringify(next.params), { status: 200 });
    }),
  );
}

async function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
  }
}

/** Route submit gate: since HC-05C this calls the production function
 *  registerSubmitInquiryBundle (lib/pas-submit) — the exact function
 *  routes/pas/index.tsx calls — with scenario variants shaped like the
 *  route's. There is no test-local replica of the gate logic. */
const GATE_VARIANTS = [
  { operation: "$submit" as const, bundle: { resourceType: "Bundle" } },
  { operation: "$inquire" as const, bundle: inquiryBundle([1, 2]) },
];
function applySubmitGate(entry: TimelineEntry): boolean {
  return registerSubmitInquiryBundle(entry, GATE_VARIANTS, inquiryMap);
}

interface CaseResult {
  submitGateRegistered: boolean;
  submitLabels: string[];
  pendedAfterSubmit: string[];
  fetchCallsAfterTicks: number[];
  finalPended: string[];
}

async function runCase(
  submitItems: Array<[number, Code]>,
  replies: Array<{ kind: "ok"; params: object } | { kind: "error" }>,
  ticks: number,
): Promise<CaseResult> {
  fetchQueue = [...replies];
  inquiryMap = new Map();
  const utils = render(<Screen />);
  const submitEntry = buildSubmitEntry(responseBundle(submitItems));
  const gate = applySubmitGate(submitEntry);
  act(() => {
    timeline.addEntry(submitEntry);
  });
  const result: CaseResult = {
    submitGateRegistered: gate,
    submitLabels: labelsOf(submitEntry),
    pendedAfterSubmit: [...timeline.pendedAuthorizationIds],
    fetchCallsAfterTicks: [],
    finalPended: [],
  };
  for (let i = 0; i < ticks; i++) {
    await tick(1);
    result.fetchCallsAfterTicks.push(fetchCalls.length);
  }
  result.finalPended = [...timeline.pendedAuthorizationIds];
  utils.unmount();
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  installFetch();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ok = (items: Array<[number, Code]>) => ({
  kind: "ok" as const,
  params: inquiryParameters(items),
});
const err = { kind: "error" as const };

describe("PAS monitoring lifecycle (corrected)", () => {
  it("S1 submit mixed in-order [1 A1, 2 A4]: monitoring starts, then resolves", async () => {
    const r = await runCase(
      [
        [1, "A1"],
        [2, "A4"],
      ],
      [
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      2,
    );
    expect(r.submitGateRegistered).toBe(true);
    expect(r.pendedAfterSubmit).toEqual([AUTH_ID]);
    expect(r.fetchCallsAfterTicks).toEqual([1, 1]);
    expect(r.finalPended).toEqual([]);
    expect(r.submitLabels).toEqual(["Item 1: A1", "Item 2: A4"]);
  });

  it("S2 submit mixed reversed [2 A4, 1 A1]: labels by itemSequence, poll resolves and stops", async () => {
    const r = await runCase(
      [
        [2, "A4"],
        [1, "A1"],
      ],
      [
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      2,
    );
    expect(r.submitGateRegistered).toBe(true);
    expect(r.submitLabels).toEqual(["Item 2: A4", "Item 1: A1"]);
    expect(r.fetchCallsAfterTicks).toEqual([1, 1]);
    expect(r.finalPended).toEqual([]);
  });

  it("S3 all-pending submit, manual inquiry mixed in-order: monitoring continues while line 2 is A4", async () => {
    fetchQueue = [
      ok([
        [1, "A1"],
        [2, "A1"],
      ]),
    ];
    inquiryMap = new Map();
    const utils = render(<Screen />);
    const submitEntry = buildSubmitEntry(
      responseBundle([
        [1, "A4"],
        [2, "A4"],
      ]),
    );
    expect(applySubmitGate(submitEntry)).toBe(true);
    act(() => timeline.addEntry(submitEntry));
    expect(timeline.pendedAuthorizationIds).toEqual([AUTH_ID]);
    const manual = buildInquireEntry(
      inquiryParameters([
        [1, "A1"],
        [2, "A4"],
      ]),
    );
    act(() => timeline.addEntry(manual));
    expect(labelsOf(manual)).toEqual(["Item 1: A1", "Item 2: A4"]);
    // Line 2 is still pended: the authorization stays in monitoring.
    expect(timeline.pendedAuthorizationIds).toEqual([AUTH_ID]);
    await tick(2);
    expect(fetchCalls.length).toBe(1); // auto-poll fired, got all-certified
    expect(timeline.pendedAuthorizationIds).toEqual([]);
    utils.unmount();
  });

  it("S4 all-pending submit, auto inquiry mixed reversed then certified: keeps polling, labels by itemSequence", async () => {
    const r = await runCase(
      [
        [1, "A4"],
        [2, "A4"],
      ],
      [
        ok([
          [2, "A4"],
          [1, "A1"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      3,
    );
    expect(r.fetchCallsAfterTicks).toEqual([1, 2, 2]);
    expect(r.finalPended).toEqual([]);
    const reversed = buildInquireEntry(
      inquiryParameters([
        [2, "A4"],
        [1, "A1"],
      ]),
    );
    expect(labelsOf(reversed)).toEqual(["Item 2: A4", "Item 1: A1"]);
  });

  it("S5 control all-pending -> all-certified: one poll then stop", async () => {
    const r = await runCase(
      [
        [1, "A4"],
        [2, "A4"],
      ],
      [
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      2,
    );
    expect(r.fetchCallsAfterTicks).toEqual([1, 1]);
    expect(r.finalPended).toEqual([]);
  });

  it("S6 control all-certified submit: never monitored", async () => {
    const r = await runCase(
      [
        [1, "A1"],
        [2, "A1"],
      ],
      [
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      2,
    );
    expect(r.submitGateRegistered).toBe(false);
    expect(r.fetchCallsAfterTicks).toEqual([0, 0]);
  });

  it("S7 repeated pending snapshots: polling continues, then resolves", async () => {
    const r = await runCase(
      [
        [1, "A4"],
        [2, "A4"],
      ],
      [
        ok([
          [1, "A4"],
          [2, "A4"],
        ]),
        ok([
          [1, "A4"],
          [2, "A4"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      3,
    );
    expect(r.fetchCallsAfterTicks).toEqual([1, 2, 3]);
    expect(r.finalPended).toEqual([]);
  });

  it("S8 error between successes: last good pending state retained, polling resumes", async () => {
    const r = await runCase(
      [
        [1, "A4"],
        [2, "A4"],
      ],
      [
        err,
        ok([
          [1, "A4"],
          [2, "A4"],
        ]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      3,
    );
    expect(r.fetchCallsAfterTicks).toEqual([1, 2, 3]);
    expect(r.finalPended).toEqual([]);
  });

  it("S9 EXPLORATORY omitted line: inquiry returns only line 1 A1 — recorded, not judged", async () => {
    const r = await runCase(
      [
        [1, "A4"],
        [2, "A4"],
      ],
      [
        ok([[1, "A1"]]),
        ok([
          [1, "A1"],
          [2, "A1"],
        ]),
      ],
      2,
    );
    // Snapshot vs partial-update semantics for omitted lines are not
    // established; this case records the observable behaviour only.
    expect(r.fetchCallsAfterTicks).toEqual([1, 1]);
    expect(r.finalPended).toEqual([]);
  });

  it("S10 submit mixed 2/7 reversed [7 A4, 2 A1]: labels by itemSequence, gate passes", async () => {
    const r = await runCase(
      [
        [7, "A4"],
        [2, "A1"],
      ],
      [
        ok([
          [2, "A1"],
          [7, "A1"],
        ]),
      ],
      1,
    );
    expect(r.submitLabels).toEqual(["Item 7: A4", "Item 2: A1"]);
    expect(r.submitGateRegistered).toBe(true);
  });

  it("S11 submit mixed 2/7 in-order [2 A1, 7 A4]: monitoring starts, labels by itemSequence", async () => {
    const r = await runCase(
      [
        [2, "A1"],
        [7, "A4"],
      ],
      [
        ok([
          [2, "A1"],
          [7, "A1"],
        ]),
        ok([
          [2, "A1"],
          [7, "A1"],
        ]),
      ],
      2,
    );
    expect(r.submitLabels).toEqual(["Item 2: A1", "Item 7: A4"]);
    expect(r.submitGateRegistered).toBe(true);
    expect(r.pendedAfterSubmit).toEqual([AUTH_ID]);
    expect(r.fetchCallsAfterTicks).toEqual([1, 1]);
    expect(r.finalPended).toEqual([]);
  });
});

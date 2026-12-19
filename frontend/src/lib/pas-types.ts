import type {
  Bundle,
  ClaimResponse,
  OperationOutcome,
  Parameters,
} from "fhir/r4";

// =============================================================================
// PAS Extension URLs (mirrors PasConstants.java)
// =============================================================================

export const PAS_EXT = {
  REVIEW_ACTION:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-reviewAction",
  REVIEW_ACTION_CODE:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-reviewActionCode",
  AUTHORIZATION_NUMBER:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-authorizationNumber",
  ADMIN_REF_NUMBER:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-administrationReferenceNumber",
  ITEM_PREAUTH_PERIOD:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-itemPreAuthPeriod",
  ITEM_TRACE_NUMBER:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-itemTraceNumber",
  CERTIFICATION_TYPE:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-certificationType",
  INFO_CHANGED:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-infoChanged",
  INFO_CANCELLED:
    "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/modifierextension-infoCancelled",
} as const;

export const X12_REVIEW_ACTION_SYSTEM = "https://codesystem.x12.org/005010/306";
export const X12_CERT_TYPE_SYSTEM = "https://codesystem.x12.org/005010/1322";

// =============================================================================
// Review Action Codes
// =============================================================================

export type ReviewActionCode = "A1" | "A2" | "A3" | "A4" | "A6";

interface ReviewActionConfig {
  code: ReviewActionCode;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
}

export const REVIEW_ACTIONS: Record<ReviewActionCode, ReviewActionConfig> = {
  A1: {
    code: "A1",
    label: "Certified",

    bgClass: "bg-green-100 dark:bg-green-900/30",
    textClass: "text-green-700 dark:text-green-400",
    borderClass: "border-green-300 dark:border-green-700",
    dotClass: "bg-green-500",
  },
  A2: {
    code: "A2",
    label: "Not Certified",

    bgClass: "bg-red-100 dark:bg-red-900/30",
    textClass: "text-red-700 dark:text-red-400",
    borderClass: "border-red-300 dark:border-red-700",
    dotClass: "bg-red-500",
  },
  A3: {
    code: "A3",
    label: "Not Required",

    bgClass: "bg-gray-100 dark:bg-gray-800/30",
    textClass: "text-gray-700 dark:text-gray-400",
    borderClass: "border-gray-300 dark:border-gray-700",
    dotClass: "bg-gray-400",
  },
  A4: {
    code: "A4",
    label: "Pended",

    bgClass: "bg-amber-100 dark:bg-amber-900/30",
    textClass: "text-amber-700 dark:text-amber-400",
    borderClass: "border-amber-300 dark:border-amber-700",
    dotClass: "bg-amber-500",
  },
  A6: {
    code: "A6",
    label: "Modified",

    bgClass: "bg-blue-100 dark:bg-blue-900/30",
    textClass: "text-blue-700 dark:text-blue-400",
    borderClass: "border-blue-300 dark:border-blue-700",
    dotClass: "bg-blue-500",
  },
};

// =============================================================================
// Server DTOs (mirror PasScenarioService Java records)
// =============================================================================

export interface PasScenario {
  id: string;
  name: string;
  description: string;
  orderType: string;
  /** Review action the initial $submit is expected to produce, from a server-side dry run */
  expectedReviewAction?: string | null;
  /** True when the expected outcome pends with a documentation request (CDex-relevant) */
  documentationNeeded?: boolean | null;
  variants: PasVariant[];
}

export interface PasVariant {
  id: string;
  label: string;
  operation: "$submit" | "$inquire";
  payloadType: string;
  bundle: object;
}

export type PasMode = "scenarios" | "manual";

export type SubscriptionStatus =
  | "idle"
  | "creating"
  | "connecting"
  | "binding"
  | "active"
  | "disconnected"
  | "error";

export type RestHookSubscriptionStatus =
  | "idle"
  | "creating"
  | "activating"
  | "active"
  | "disconnected"
  | "error";

// =============================================================================
// Timeline Types
// =============================================================================

export type TimelineEntrySource =
  | "user"
  | "auto-poll"
  | "subscription"
  | "rest-hook";

export interface PasError extends Error {
  status?: number;
  operationOutcome?: OperationOutcome;
  body?: unknown;
}

export interface ItemReviewAction {
  sequence: number;
  code: ReviewActionCode;
  authNumber?: string;
}

export interface TimelineEntry {
  id: string;
  timestamp: Date;
  source: TimelineEntrySource;
  operation: "$submit" | "$inquire" | null;
  payloadType: string;
  requestBundle: object | null;
  responseData: object | null;
  error: PasError | null;
  authorizationId: string | null;
  reviewAction: ReviewActionCode | null;
  authorizationNumber: string | null;
  adminRefNumber: string | null;
  preAuthPeriod: { start?: string; end?: string } | null;
  itemReviewActions: ItemReviewAction[] | null;
  durationMs: number;
}

export interface AuthorizationGroup {
  authorizationId: string;
  entries: TimelineEntry[];
  currentReviewAction: ReviewActionCode | null;
  isPended: boolean;
}

// =============================================================================
// Auto-Poll Config
// =============================================================================

export interface AutoPollConfig {
  enabled: boolean;
  intervalSeconds: number;
}

// =============================================================================
// Suggestions
// =============================================================================

export interface SuggestedOperation {
  operation: "$submit" | "$inquire";
  payloadType?: string;
  reason: string;
}

// =============================================================================
// FHIR Response Extractors
// =============================================================================

interface FhirExtension {
  url: string;
  extension?: FhirExtension[];
  valueCodeableConcept?: {
    coding?: Array<{ system?: string; code?: string; display?: string }>;
  };
  valueString?: string;
  valuePeriod?: { start?: string; end?: string };
}

interface FhirAdjudication {
  extension?: FhirExtension[];
}

interface FhirClaimResponseItem {
  /** FHIR R4 ClaimResponse.item.itemSequence — the service line number. */
  itemSequence?: number;
  extension?: FhirExtension[];
  adjudication?: FhirAdjudication[];
}

interface FhirClaimResponse {
  resourceType: "ClaimResponse";
  id?: string;
  extension?: FhirExtension[];
  item?: FhirClaimResponseItem[];
}

function findExtension(
  extensions: FhirExtension[] | undefined,
  url: string,
): FhirExtension | undefined {
  return extensions?.find((ext) => ext.url === url);
}

/**
 * Extracts the X12 306 review action code from a ClaimResponse.
 * Walks item adjudication extensions looking for the reviewAction extension.
 */
export function extractReviewAction(
  claimResponse: unknown,
): ReviewActionCode | null {
  const cr = claimResponse as FhirClaimResponse | undefined;
  if (!cr?.item?.length) return null;

  // Check item-level adjudication extensions first
  for (const item of cr.item) {
    for (const adj of item.adjudication ?? []) {
      const reviewAction = findExtension(adj.extension, PAS_EXT.REVIEW_ACTION);
      if (!reviewAction) continue;

      const codeExt = findExtension(
        reviewAction.extension,
        PAS_EXT.REVIEW_ACTION_CODE,
      );
      const code = codeExt?.valueCodeableConcept?.coding?.[0]?.code;
      if (code && code in REVIEW_ACTIONS) {
        return code as ReviewActionCode;
      }
    }
  }

  return null;
}

/**
 * Extracts the authorization number from a ClaimResponse's item adjudication extensions.
 */
export function extractAuthorizationNumber(
  claimResponse: unknown,
): string | null {
  const cr = claimResponse as FhirClaimResponse | undefined;
  if (!cr?.item?.length) return null;

  for (const item of cr.item) {
    for (const adj of item.adjudication ?? []) {
      const reviewAction = findExtension(adj.extension, PAS_EXT.REVIEW_ACTION);
      if (!reviewAction) continue;

      const numberExt = findExtension(reviewAction.extension, "number");
      if (numberExt?.valueString) return numberExt.valueString;
    }
  }

  return null;
}

/**
 * Extracts the administration reference number from a pended ClaimResponse item.
 * Walks item extensions for extension-administrationReferenceNumber -> valueString.
 */
export function extractAdminRefNumber(claimResponse: unknown): string | null {
  const cr = claimResponse as FhirClaimResponse | undefined;
  if (!cr?.item?.length) return null;

  for (const item of cr.item) {
    const adminRef = findExtension(item.extension, PAS_EXT.ADMIN_REF_NUMBER);
    if (adminRef?.valueString) return adminRef.valueString;
  }

  return null;
}

/**
 * Extracts the preAuth validity period from a ClaimResponse item.
 * Walks item extensions for extension-itemPreAuthPeriod -> valuePeriod.
 */
export function extractPreAuthPeriod(
  claimResponse: unknown,
): { start?: string; end?: string } | null {
  const cr = claimResponse as FhirClaimResponse | undefined;
  if (!cr?.item?.length) return null;

  for (const item of cr.item) {
    const periodExt = findExtension(
      item.extension,
      PAS_EXT.ITEM_PREAUTH_PERIOD,
    );
    if (periodExt?.valuePeriod) return periodExt.valuePeriod;
  }

  return null;
}

/**
 * Extracts review action codes for all items in a ClaimResponse.
 * Returns null if there are fewer than 2 items with review actions.
 */
export function extractAllItemReviewActions(
  claimResponse: unknown,
): ItemReviewAction[] | null {
  const cr = claimResponse as FhirClaimResponse | undefined;
  if (!cr?.item?.length) return null;

  const actions: ItemReviewAction[] = [];

  for (const item of cr.item) {
    // Service lines are identified by FHIR itemSequence, never by array
    // position: response item order is not guaranteed to match the request.
    // An item without an itemSequence cannot be labelled reliably, so it is
    // skipped rather than assigned a positional sequence.
    const sequence = item.itemSequence;
    if (sequence === undefined) continue;

    for (const adj of item.adjudication ?? []) {
      const reviewAction = findExtension(adj.extension, PAS_EXT.REVIEW_ACTION);
      if (!reviewAction) continue;

      const codeExt = findExtension(
        reviewAction.extension,
        PAS_EXT.REVIEW_ACTION_CODE,
      );
      const code = codeExt?.valueCodeableConcept?.coding?.[0]?.code;
      if (code && code in REVIEW_ACTIONS) {
        const numberExt = findExtension(reviewAction.extension, "number");
        actions.push({
          sequence,
          code: code as ReviewActionCode,
          authNumber: numberExt?.valueString ?? undefined,
        });
      }
      break;
    }
  }

  return actions.length >= 2 ? actions : null;
}

/**
 * True when any individual service line is still pended (A4).
 * Monitoring eligibility is an any-item property — matching the server-side
 * PasSubmitService any-item-pended semantics — not a property of the first
 * item's code alone.
 */
export function hasPendedItemReviewAction(
  actions: ItemReviewAction[] | null | undefined,
): boolean {
  return actions?.some((action) => action.code === "A4") ?? false;
}

/**
 * True when a timeline entry leaves any service line pended: either its
 * summary review action is A4, or any preserved per-item decision is A4.
 * A mixed outcome (e.g. one line certified, another pended) is pended —
 * it must never be treated as fully certified or resolved.
 */
export function isTimelineEntryPended(
  entry: Pick<TimelineEntry, "reviewAction" | "itemReviewActions">,
): boolean {
  return (
    entry.reviewAction === "A4" ||
    hasPendedItemReviewAction(entry.itemReviewActions)
  );
}

/**
 * Human-readable status for a timeline entry, used in the Response
 * viewer's description. When the preserved per-item decisions contain
 * both a pended line (A4) and at least one decided line, the entry is
 * mixed: it reads "Mixed decisions — pending" regardless of item order,
 * so identical service decisions never present as "Certified" in one
 * order and "Pended" in another. Homogeneous and single-line entries
 * keep the summary code's label. The scalar extractor itself is
 * unchanged; this only describes an entry for display.
 */
export function describeReviewStatus(
  entry: Pick<TimelineEntry, "reviewAction" | "itemReviewActions">,
): string | null {
  const actions = entry.itemReviewActions;
  if (actions && actions.length >= 2) {
    const hasPended = actions.some((action) => action.code === "A4");
    const hasDecided = actions.some((action) => action.code !== "A4");
    if (hasPended && hasDecided) return "Mixed decisions — pending";
  }
  return entry.reviewAction ? REVIEW_ACTIONS[entry.reviewAction].label : null;
}

/**
 * Extracts the first ClaimResponse from a PAS response Bundle.
 */
export function extractClaimResponseFromBundle(
  bundle: unknown,
): ClaimResponse | null {
  const b = bundle as Bundle | undefined;
  if (!b?.entry) return null;

  for (const entry of b.entry) {
    if (entry.resource?.resourceType === "ClaimResponse") {
      return entry.resource as ClaimResponse;
    }
  }

  return null;
}

/**
 * Extracts response Bundles from a $inquire Parameters response.
 * Each responseBundle parameter contains a Bundle resource.
 */
export function extractResponseBundlesFromParameters(
  params: unknown,
): Bundle[] {
  const p = params as Parameters | undefined;
  if (!p?.parameter) return [];

  return p.parameter
    .filter(
      (param) =>
        param.name === "responseBundle" &&
        param.resource?.resourceType === "Bundle",
    )
    .map((param) => param.resource as Bundle);
}

/**
 * Finds the responseBundle whose ClaimResponse ID matches the target.
 * Falls back to the first responseBundle if no match is found.
 */
export function findResponseBundleByClaimResponseId(
  responseBundles: Bundle[],
  targetId: string | null,
): Bundle | null {
  if (responseBundles.length === 0) return null;
  if (!targetId) return responseBundles[0] ?? null;

  for (const bundle of responseBundles) {
    const cr = extractClaimResponseFromBundle(bundle);
    if (cr && cr.id === targetId) return bundle;
  }

  return responseBundles[0] ?? null;
}

const TRANSMISSION_IDENTIFIERS_URL =
  "http://hl7.org/fhir/us/davinci-pas/StructureDefinition/extension-TransmissionIdentifiers";

/**
 * Extracts the applicationSenderCode from a PAS request Bundle's Claim resource.
 * This is the value used for subscription orgIdentifier filtering -- the response
 * reverses sender/receiver, so the request's sender becomes the response's receiver
 * that the filter matcher compares against.
 */
export function extractSenderCode(bundle: unknown): string | null {
  const b = bundle as Bundle | undefined;
  if (!b?.entry) return null;

  for (const entry of b.entry) {
    if (entry.resource?.resourceType !== "Claim") continue;
    const claim = entry.resource as { extension?: FhirExtension[] };
    const txExt = claim.extension?.find(
      (e) => e.url === TRANSMISSION_IDENTIFIERS_URL,
    );
    if (!txExt?.extension) continue;
    const senderExt = txExt.extension.find(
      (e) => e.url === "applicationSenderCode",
    );
    if (senderExt?.valueString) return senderExt.valueString;
  }

  return null;
}

/**
 * Parses a HAPI subscription notification Bundle into a TimelineEntry.
 * The payload is a history Bundle where entry[0] is a SubscriptionStatus
 * Parameters resource and entry[1] is the PAS response Bundle containing
 * the ClaimResponse.
 *
 * Accepts a pre-parsed object. WebSocket callers must JSON.parse() before
 * passing; REST hook callers pass the already-parsed response.json() result.
 */
export function parseNotificationBundle(
  historyBundle: unknown,
  source: TimelineEntrySource = "subscription",
): TimelineEntry | null {
  try {
    const bundle = historyBundle as {
      resourceType?: string;
      entry?: Array<{ resource?: unknown }>;
    };
    if (bundle?.resourceType !== "Bundle") return null;

    const responseBundle = bundle.entry?.[1]?.resource;
    if (
      !responseBundle ||
      (responseBundle as { resourceType?: string }).resourceType !== "Bundle"
    )
      return null;

    const cr = extractClaimResponseFromBundle(responseBundle);
    const reviewAction: ReviewActionCode | null = cr
      ? extractReviewAction(cr)
      : null;
    const authorizationId = (cr as { id?: string } | null)?.id ?? null;

    return {
      id: crypto.randomUUID(),
      timestamp: new Date(),
      source,
      operation: null,
      payloadType: "notification",
      requestBundle: null,
      responseData: historyBundle as object,
      error: null,
      authorizationId,
      reviewAction,
      authorizationNumber: cr ? extractAuthorizationNumber(cr) : null,
      adminRefNumber: cr ? extractAdminRefNumber(cr) : null,
      preAuthPeriod: cr ? extractPreAuthPeriod(cr) : null,
      itemReviewActions: cr ? extractAllItemReviewActions(cr) : null,
      durationMs: 0,
    };
  } catch {
    return null;
  }
}

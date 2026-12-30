import type { PasVariant, TimelineEntry } from "@/lib/pas-types";
import { isTimelineEntryPended } from "@/lib/pas-types";

/**
 * Production submit-gate registration, used directly by
 * routes/pas/index.tsx after a $submit succeeds.
 *
 * When the submit entry leaves any service line pended (any-item-pended
 * semantics — see isTimelineEntryPended), the scenario's $inquire bundle
 * is stored in the inquiry bundle map so auto-poll can monitor the
 * authorization. Returns true when a bundle was registered.
 *
 * This decision and the map update live here, not in the route and not
 * in a test-local replica, so the permanent regression tests exercise
 * the exact production logic the page runs.
 */
export function registerSubmitInquiryBundle(
  entry: Pick<
    TimelineEntry,
    "reviewAction" | "itemReviewActions" | "authorizationId"
  >,
  variants:
    | ReadonlyArray<Pick<PasVariant, "operation" | "bundle">>
    | null
    | undefined,
  inquiryBundleMap: Map<string, object>,
): boolean {
  if (!isTimelineEntryPended(entry) || !entry.authorizationId) return false;

  const inquiryVariant = variants?.find((v) => v.operation === "$inquire");
  if (!inquiryVariant) return false;

  inquiryBundleMap.set(entry.authorizationId, inquiryVariant.bundle);
  return true;
}

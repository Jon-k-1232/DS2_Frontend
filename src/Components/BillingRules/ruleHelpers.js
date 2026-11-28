import { canOpenPage } from '../../Routes/SidebarRoutes';

/** Settings changes need 3–500 characters; "Bill anyway" needs 1–500 (trimmed). */
export const SETTINGS_REASON_MIN = 3;
export const OVERRIDE_REASON_MIN = 1;
export const REASON_MAX = 500;

// Same role helper the sidebar and route guards use.
export const canEditBillingRules = user => canOpenPage(user, 'admin');
export const canBillAnyway = user => canOpenPage(user, 'admin');
export const canCreateAndPost = user => canOpenPage(user, 'manager');

export const rulesError = e => e?.message || 'Unable to load billing rules. Please retry.';

/** A network failure (no status) or a server error leaves the outcome unknown. */
export const isAmbiguousFailure = error => !error?.status || Number(error.status) >= 500;

/** Default business first, then the server's order. */
export const sortEntities = (entities = []) => [...entities].sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)));

const KIND_NAMES = { work_description: 'work type', job_type: 'job type', job_category: 'job category' };

/** "Not billable: work type “Lunch”; job category “Admin”." */
export const blockedByText = (blockedBy = []) => {
   const parts = (Array.isArray(blockedBy) ? blockedBy : []).map(b => {
      const label = b?.label || (b?.id != null ? `#${b.id}` : '');
      const kind = KIND_NAMES[b?.kind];
      return kind ? `${kind} “${label}”` : label;
   }).filter(Boolean);
   return `Not billable: ${parts.length ? parts.join('; ') : 'a billing rule for this business'}.`;
};

export const trimmedReason = value => String(value || '').trim();
export const reasonValid = (value, min) => {
   const text = trimmedReason(value);
   return text.length >= min && text.length <= REASON_MAX;
};

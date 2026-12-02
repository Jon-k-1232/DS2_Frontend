import { useContext, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { context } from '../../../../App';
import { createJobAndPost } from '../../../../Services/ApiCalls/BillingRulesCalls';
import resolveEmployee from '../resolveEmployee';
import { canCreateAndPost, isAmbiguousFailure } from '../../../../Components/BillingRules/ruleHelpers';

/** hold_detail may arrive as an object or a JSON string; older rows keep it in ai_payload.hold. */
export const holdDetailOf = entry => {
   const parse = value => {
      if (!value) return null;
      if (typeof value === 'object') return value;
      try {
         return JSON.parse(value);
      } catch (e) {
         return null;
      }
   };
   return parse(entry?.hold_detail) || parse(entry?.ai_payload)?.hold || null;
};

const newKey = () => {
   if (typeof window !== 'undefined' && window.crypto?.randomUUID) return window.crypto.randomUUID();
   // RFC 4122 v4 fallback for browsers without randomUUID.
   return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
   });
};

/**
 * One Idempotency-Key per account + user + entry + job type. A key is kept
 * across ambiguous failures (network errors and 5xx) so a retry cannot post
 * twice, and dropped once the server gives a definite answer.
 *
 * Unresolved keys live outside any component. The in-memory map is the
 * source of truth for this page load and never depends on storage working;
 * sessionStorage is a best-effort mirror so a key also survives a reload.
 * Storage failures (reads or writes throwing) are ignored.
 */
const STORAGE_KEY = 'ds2.createJobAndPost.idempotencyKeys';
const memoryKeys = new Map();

const readStoredKeys = () => {
   try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
   } catch (e) {
      return {};
   }
};
const updateStoredKeys = mutate => {
   try {
      const keys = readStoredKeys();
      mutate(keys);
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
   } catch (e) {
      // Storage unavailable: memory still holds the key.
   }
};
const scopeOf = ({ accountID, userID, entryId, jobTypeId }) => `${accountID}:${userID}:${entryId}:${jobTypeId}`;

export const idempotencyKeyFor = scope => {
   const id = scopeOf(scope);
   if (memoryKeys.has(id)) return memoryKeys.get(id);
   const stored = readStoredKeys()[id];
   const key = typeof stored === 'string' && stored ? stored : newKey();
   memoryKeys.set(id, key);
   if (key !== stored) updateStoredKeys(keys => { keys[id] = key; });
   return key;
};

export const clearIdempotencyKey = scope => {
   const id = scopeOf(scope);
   memoryKeys.delete(id);
   updateStoredKeys(keys => { delete keys[id]; });
};

/** Test helper: forget in-memory keys (simulates a fresh page load). */
export const __resetIdempotencyMemoryForTests = () => memoryKeys.clear();

/**
 * Suggestions for a `no_matching_job` hold, each with "Post to <label>".
 * The button needs the manager role and an entry with a matched employee.
 * The server may reuse an open job of that type, so the wording never claims a
 * job was created. Only decision === 'auto_insert' counts as posted.
 * `onPosted(entryId, text)` runs after a successful post.
 */
export default function NoMatchingJobSuggestions({ entry, employees = [], onPosted }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const allowed = canCreateAndPost(loggedInUser);
   const employeeMatched = resolveEmployee(entry, employees);
   const [busy, setBusy] = useState(null);
   const [outcome, setOutcome] = useState(null);
   const inFlight = useRef(false);

   const detail = holdDetailOf(entry) || {};
   const suggestions = Array.isArray(detail.suggestions) ? detail.suggestions.slice(0, 3) : [];
   const entryId = entry.timesheet_entry_id;

   const post = async suggestion => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(suggestion.job_type_id);
      setOutcome(null);
      const scope = { accountID, userID, entryId, jobTypeId: suggestion.job_type_id };
      const key = idempotencyKeyFor(scope);
      try {
         const result = await createJobAndPost(accountID, userID, entryId, suggestion.job_type_id, key);
         clearIdempotencyKey(scope);
         if (result?.decision === 'auto_insert') {
            if (onPosted) await onPosted(entryId, `Posted to ${suggestion.label}.`);
         } else {
            const why = result?.errorMessage || result?.suggestionError || result?.reason || result?.decision || 'unknown outcome';
            setOutcome({ severity: 'warning', text: `Not posted. The entry is still held (${why}).` });
         }
      } catch (error) {
         if (isAmbiguousFailure(error)) {
            setOutcome({ severity: 'error', text: `Couldn't confirm whether this posted to ${suggestion.label}. Try again; retrying is safe and will not post twice.` });
         } else {
            clearIdempotencyKey(scope);
            setOutcome({ severity: 'error', text: `Not posted: ${error?.message || 'the server refused this request.'}` });
         }
      } finally {
         inFlight.current = false;
         setBusy(null);
      }
   };

   return (
      <Box onClick={e => e.stopPropagation()} sx={{ mt: 0.5, minWidth: 220 }}>
         {detail.requested_tax_year && <Typography variant='caption' component='div'>Requested tax year: {detail.requested_tax_year}</Typography>}
         {detail.completed_job_id && <Typography variant='caption' component='div'>The matching job is already completed.</Typography>}
         {suggestions.length === 0 ? (
            <Typography variant='caption' component='div' color='text.secondary'>No suggested job. Open the entry to choose one.</Typography>
         ) : (
            <Stack spacing={0.5} sx={{ mt: 0.5 }}>
               {suggestions.map(s => (
                  <Box key={s.job_type_id}>
                     {allowed && employeeMatched ? (
                        <Button size='small' variant='outlined' disabled={busy !== null} onClick={() => post(s)} aria-busy={busy === s.job_type_id || undefined} startIcon={busy === s.job_type_id ? <CircularProgress size={14} color='inherit' /> : undefined}>
                           {`Post to ${s.label}`}
                        </Button>
                     ) : (
                        <Typography variant='body2'>{s.label}</Typography>
                     )}
                     {s.why && <Typography variant='caption' component='div' color='text.secondary'>{s.why}</Typography>}
                  </Box>
               ))}
            </Stack>
         )}
         {allowed && !employeeMatched && suggestions.length > 0 && (
            <Typography variant='caption' component='div' color='text.secondary'>No matched employee. Open the entry to choose one.</Typography>
         )}
         {outcome &&<Alert severity={outcome.severity} sx={{ mt: 0.5 }}>{outcome.text}</Alert>}
      </Box>
   );
}

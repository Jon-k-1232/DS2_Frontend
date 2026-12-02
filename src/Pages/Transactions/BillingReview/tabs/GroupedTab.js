import { EmptyState, LoadError, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import { useContext, useEffect, useRef, useState } from 'react';
import { LinearProgress, Button, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { context } from '../../../../App';
import EntityPicker from '../../../../Components/BillingEntities/EntityPicker';
import ReasonDialog from '../../../../Components/BillingRules/ReasonDialog';
import { isAmbiguousFailure, SETTINGS_REASON_MIN } from '../../../../Components/BillingRules/ruleHelpers';
import { bulkReview, fetchHeldGroups } from '../../../../Services/ApiCalls/BillingRulesCalls';
import { formatMoney, formatQuantity } from '../../../../Components/Design/gridFormatters';

const MAX_ENTRIES = 200;
const COLUMNS = [['Hold reason'], ['Lines', 'right'], ['Hours', 'right'], ['Estimated amount', 'right'], ['Action']];
// Keep unresolved receipts across tab and business changes. The backend binds
// each UUID to the entire request, including entry order and the audit reason.
const pendingKeys = new Map();

// Unprocessed tracker rows have no suggestion yet, so no job is created for them.
const isNotProcessed = group => group.key === 'not_processed' || group.label === 'Not processed yet';

function actionLabel(action, count) {
   switch (action?.type) {
      case 'post_not_billable': return `Post these ${count} as not billable`;
      case 'post_as_suggested': return `Post these ${count} as suggested`;
      case 'create_job_and_post': return `${action.label} (${count} lines)`;
      default: return null;
   }
}

function GroupList({ accountID, userID, entityId }) {
   const [groups, setGroups] = useState(null);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState('');
   const [revision, setRevision] = useState(0);
   const [selection, setSelection] = useState(null);
   const [results, setResults] = useState(null);
   const posting = useRef(false);

   useEffect(() => {
      let current = true;
      setLoading(true);
      setError('');
      fetchHeldGroups(accountID, userID, entityId)
         .then(rows => { if (current) setGroups(rows); })
         .catch(e => { if (current) setError(e.message); })
         .finally(() => { if (current) setLoading(false); });
      return () => { current = false; };
   }, [accountID, userID, entityId, revision]);

   const confirm = async reason => {
      if (posting.current) return;
      const { entryIds, suggestedAction } = selection;
      const body = { entryIds: entryIds.slice(0, MAX_ENTRIES), action: suggestedAction.type, payload: suggestedAction.payload, reason };
      const request = JSON.stringify([accountID, userID, entityId, body]);
      const key = pendingKeys.get(request) || window.crypto.randomUUID();
      pendingKeys.set(request, key);
      posting.current = true;
      try {
         const rows = await bulkReview(accountID, userID, entityId, body, key);
         pendingKeys.delete(request);
         setResults(rows);
         setSelection(null);
         setRevision(v => v + 1);
      } catch (e) {
         if (isAmbiguousFailure(e)) throw new Error(`Could not confirm the result. Retry with the same reason to finish this request. Changing the reason starts a new request. ${e.message}`);
         pendingKeys.delete(request);
         throw e;
      } finally {
         posting.current = false;
      }
   };

   return <Stack spacing={2}>
      {results && <Stack spacing={0.5}>
         <Typography variant='h6'>Posting results</Typography>
         <ul>{results.map(row => <li key={row.entryId}>
            Entry #{row.entryId} — {row.ok ? 'OK' : 'Refused'}. {row.message}
            {row.transactionId != null && <> <Link component={RouterLink} to={`/work/entries?transactionId=${row.transactionId}`}>Transaction #{row.transactionId}</Link></>}
         </li>)}</ul>
      </Stack>}
      {error && <LoadError message={error} onRetry={() => setRevision(v => v + 1)} />}
      {loading && (groups ? <LinearProgress aria-label='Refreshing held groups' /> : <SectionSkeleton label='Loading held groups' />)}
      {!error && !loading && groups?.length === 0 && <EmptyState title='Nothing waiting for review' />}
      {!error && groups?.length > 0 && <TableContainer><Table size='small' aria-label='Held work by reason' sx={{ fontVariantNumeric: 'tabular-nums' }}>
         <TableHead><TableRow>{COLUMNS.map(([label, align]) => <TableCell key={label} align={align}>{label}</TableCell>)}</TableRow></TableHead>
         <TableBody>{groups.map(group => {
            const blocked = isNotProcessed(group) && group.suggestedAction?.type === 'create_job_and_post';
            const label = blocked ? null : actionLabel(group.suggestedAction, Math.min(group.entryIds.length, MAX_ENTRIES));
            return <TableRow key={group.key}>
               <TableCell>{group.label}</TableCell>
               <TableCell align='right'>{group.count}</TableCell>
               <TableCell align='right'>{formatQuantity(group.minutes == null ? null : group.minutes / 60)}</TableCell>
               <TableCell align='right'>{formatMoney(group.amountEstimate)}</TableCell>
               <TableCell>{label && group.entryIds.length ? <Button variant='outlined' size='small' disabled={loading} onClick={() => setSelection(group)}>{label}</Button> : 'Open one by one in Needs Review.'}</TableCell>
            </TableRow>;
         })}</TableBody>
      </Table></TableContainer>}
      {selection && <ReasonDialog open title={actionLabel(selection.suggestedAction, Math.min(selection.entryIds.length, MAX_ENTRIES))}
         description={`This will post ${Math.min(selection.entryIds.length, MAX_ENTRIES)} of the ${selection.count} held lines in “${selection.label}” ${entityId == null ? 'across all businesses' : 'for the selected business'}. Each line is checked again before posting.`}
         minLength={SETTINGS_REASON_MIN} confirmLabel='Confirm posting' onConfirm={confirm} onCancel={() => setSelection(null)} />}
   </Stack>;
}

export default function GroupedTab() {
   const { accountID, userID } = useContext(context).loggedInUser;
   const [entityId, setEntityId] = useState(null);
   return <Stack spacing={2}>
      <EntityPicker all value={entityId} onChange={setEntityId} />
      <GroupList key={`${accountID}/${userID}/${entityId}`} {...{ accountID, userID, entityId }} />
   </Stack>;
}

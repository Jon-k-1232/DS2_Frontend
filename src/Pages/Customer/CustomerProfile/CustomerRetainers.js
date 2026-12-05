import profileRows from '../../../Services/profileRows';
import { gridFor } from '../../../Services/listViews';
import { EmptyState, LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import { useContext, useEffect, useRef, useState } from 'react';
import { context } from '../../../App';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';
import { moneyColumn } from '../../../Components/Design/gridFormatters';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import RetainerEvents from './RetainerEvents';
import { Link } from 'react-router-dom';
import { Alert, Button, Stack } from '@mui/material';
import ExpandableGrid from '../../../Components/DataGrids/ExpandableGrid';

function EmptyLedger({ entityId }) {
   const [business, setBusiness] = useState('');
   useEffect(() => {
      if (!entityId) return;
      let current = true;
      entitiesCall().then(({ entities }) => {
         if (current) setBusiness(entities?.find(entity => Number(entity.billing_entity_id) === Number(entityId))?.name);
      }).catch(() => {}); // The ledger can still identify the selected business by ID.
      return () => { current = false; };
   }, [entityId]);

   return <EmptyState title={`No retainers or prepayments recorded for this client${entityId ? ` at ${business || `business #${entityId}`}` : ''}.`} />;
}

const columnOverrides = {
   starting_amount: { exactHeader: 'Deposited', description: 'The original deposit received from the client.' }
};
const availableColumn = moneyColumn({
   field: 'available_credit',
   headerName: 'Available',
   exactHeader: 'Available',
   description: 'Deposit less draws, refunds and adjustments'
});
// The same available figure the refund panel shows: the `available` of each retainer's confirmed events response.
const withAvailable = (treeGrid, events) => {
   const add = rows => (rows || []).map(row => ({
      ...row,
      available_credit: row.parent_retainer_id ? undefined : events[row.retainer_id]?.available,
      ...(row.children ? { children: add(row.children) } : {})
   }));
   return { ...treeGrid, columns: [...(treeGrid.columns || []), availableColumn], rows: add(treeGrid.rows) };
};

// Reads are numbered per retainer in the same memory as the responses, so a read started by an earlier mount of this tab
// is judged against the reads of every later mount: only the newest may set the value.
const startRead = (target, id) => {
   const token = (target.current?.reads?.[id] || 0) + 1;
   target.current = { ...target.current, reads: { ...target.current?.reads, [id]: token } };
   return token;
};
const isNewestRead = (target, id, token) => target.current?.reads?.[id] === token;

// Whoever shows a memory (this tab, however many times it was mounted) is told when a read changes it, so a read started
// by an earlier mount (or by a save whose panel has gone) still redraws the mount that is on screen now.
const watchers = new WeakMap();
const notify = target => watchers.get(target)?.forEach(redraw => redraw());
// The state of one retainer's reads: its last confirmed response (`events`) or, when none is confirmed, why it could not be read
// (`errors`). A newer successful read replaces an earlier error, so the grid and the refund panel always agree.
const setConfirmed = (target, id, response) => {
   target.current = {
      ...target.current,
      events: { ...target.current?.events, [id]: response },
      errors: { ...target.current?.errors, [id]: undefined }
   };
   notify(target);
};
const setReadError = (target, id, message) => {
   if (!message && !target.current?.errors?.[id]) return;
   target.current = { ...target.current, errors: { ...target.current?.errors, [id]: message } };
   notify(target);
};

export default function CustomerRetainers({ profileData, onChanged, entityId, eventsMemory }) {
   const { accountID, userID } = useContext(context)?.loggedInUser || {};
   const { customerRetainerData = {} } = profileData || {};
   const rows = profileData ? profileRows(customerRetainerData, 'customerRetainers') : null;
   const rootIds = (rows || []).filter(r => !r.parent_retainer_id).map(r => r.retainer_id).join(',');

   // The last confirmed events response of each retainer is kept in the profile-scoped memory RetainerEvents also uses,
   // so it survives a reload or a remount of this tab. The grid row and the refund panel both show this one response
   // (its `available`, and the panel's history). Without a memory (no profile page around this tab) it lives as long as
   // this component.
   const localMemory = useRef({});
   const store = eventsMemory || localMemory;
   const [, redraw] = useState(0);
   useEffect(() => {
      const set = watchers.get(store) || new Set();
      const watch = () => redraw(n => n + 1);
      watchers.set(store, set.add(watch));
      return () => { set.delete(watch); };
   }, [store]);
   const events = store.current?.events || {};
   const errors = store.current?.errors || {};

   // One events response per retainer, shared by the grid row and the refund panel. A read that is still running is
   // handed to the next asker instead of starting a second GET. Reads are numbered per retainer in the memory: only the
   // newest read may set the value, so a slow older response (even one from an earlier mount of this tab) never
   // overwrites a newer one. A failed read leaves the last confirmed response in place; with none confirmed it records
   // the error, which the next successful read clears. A late answer is written to the memory it was requested for.
   // `invalidate` (a verification after a save) blanks the response first, because after a save the old one is known
   // to be stale; `reload` marks the read as the answer for the profile reload that follows the save; `clearError` shows
   // the retainer as loading again (the panel's own Retry).
   const inflight = useRef({});
   const coversReload = useRef({});
   const readEvents = (id, { fresh = false, invalidate = false, reload = false, clearError = false } = {}) => {
      const target = store;
      if (clearError) setReadError(target, id, undefined);
      if (!fresh && inflight.current[id]) return inflight.current[id];
      const token = startRead(target, id);
      if (invalidate) setConfirmed(target, id, undefined);
      const request = Promise.resolve(retainerEventsCall({ accountID, userID, retainerID: id }))
         .then(r => r || { status: 500, message: 'No response.' }, e => ({ status: 500, message: e?.message || 'Unable to load.' }))
         .then(r => {
            if (inflight.current[id] === request) delete inflight.current[id];
            if (isNewestRead(target, id, token)) {
               if (r.status === 200) {
                  setConfirmed(target, id, r);
                  if (reload) coversReload.current[id] = true;
               } else if (!target.current?.events?.[id]) {
                  setReadError(target, id, r.message || 'Unable to load.');
               }
            }
            return r;
         });
      inflight.current[id] = request;
      return request;
   };

   // Re-read whenever the profile reloads (it reloads after every saved event). The panel's own read of the selected
   // retainer (child effects run first) is shared, and a retainer the panel just verified after a save is not read again.
   useEffect(() => {
      rootIds.split(',').filter(Boolean).forEach(id => {
         if (coversReload.current[id]) {
            delete coversReload.current[id];
            return;
         }
         readEvents(id); // The refund panel reports read errors; the grid keeps the last confirmed value.
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [rootIds, profileData, accountID, userID]);

   if (!profileData) {
      return <SectionSkeleton label='Loading retainers' />;
   }

   const displayColumnNames = [
      'retainer_id',
      'parent_retainer_id',
      'customer_name',
      'display_name',
      'type_of_hold',
      'starting_amount',
      'available_credit',
      'form_of_payment',
      'payment_reference_number',
      'is_retainer_active',
      'created_at',
      'created_by_user_name',
      'notes'
   ];

   return (
      <Stack spacing={3}>
         {!rows ? <LoadError message='Retainers could not be loaded.' onRetry={onChanged} /> : rows.length ? (
            <ExpandableGrid
               idField='retainer_id'
               parentColumnName='parent_retainer_id'
               tableData={{ treeGrid: withAvailable(customerRetainerData.treeGrid ?? customerRetainerData.grid ?? gridFor(rows), events) }}
               displayColumnNames={displayColumnNames}
               columnOverrides={columnOverrides}
               oneBusiness
            />
         ) : <EmptyLedger key={entityId || 'all'} entityId={entityId} />}
         <Alert severity='info'>
            Receipt credits are separate from retainers.
            <Button component={Link} to={`/payments/credits?customerId=${profileData.customerData?.customerData?.customer_id}${entityId?'&entityId='+entityId:''}`}>View client credits</Button>
         </Alert>
         {rows && <RetainerEvents rows={rows} onChanged={onChanged} memory={eventsMemory} readEvents={readEvents} confirmed={events} readErrors={errors} />}
      </Stack>
   );
}

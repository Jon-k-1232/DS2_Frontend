import profileRows from '../../../Services/profileRows';
import { gridFor } from '../../../Services/listViews';
import { EmptyState, LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import { useEffect, useState } from 'react';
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

export default function CustomerRetainers({ profileData, onChanged, entityId, eventsMemory }) {
   const { customerRetainerData = {} } = profileData || {};

   if (!profileData) {
      return <SectionSkeleton label='Loading retainers' />;
   }

   const rows = profileRows(customerRetainerData, 'customerRetainers');
   const displayColumnNames = [
      'retainer_id',
      'parent_retainer_id',
      'customer_name',
      'display_name',
      'type_of_hold',
      'starting_amount',
      'current_amount',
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
               tableData={{ treeGrid: customerRetainerData.treeGrid ?? customerRetainerData.grid ?? gridFor(rows) }}
               displayColumnNames={displayColumnNames}
               oneBusiness
            />
         ) : <EmptyLedger key={entityId || 'all'} entityId={entityId} />}
         <Alert severity='info'>
            Receipt credits are separate from retainers.
            <Button component={Link} to={`/payments/credits?customerId=${profileData.customerData?.customerData?.customer_id}${entityId?'&entityId='+entityId:''}`}>View client credits</Button>
         </Alert>
         {rows && <RetainerEvents rows={rows} onChanged={onChanged} memory={eventsMemory} />}
      </Stack>
   );
}

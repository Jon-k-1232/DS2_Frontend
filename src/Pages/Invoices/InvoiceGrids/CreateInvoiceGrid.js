import React, { useMemo } from 'react';
import { Stack } from '@mui/material';
import CreateInvoiceGridTable from '../../../Components/DataGrids/CreateInvoiceGrid';
import { SectionSkeleton } from '../../../Components/Design/AsyncState';
import { scopedGrid } from './balanceRows';

// The page passes its own business-scoped grid (gridData) so the drafts panel
// and the grid read the very same rows; computed here only when it is not
// supplied. Rows of any other business are never shown or selectable.
export default function CreateInvoiceGrid({ outstandingBalanceData, setSelectedRowsToInvoice, batchRevision, completedCustomerIds, gridData: suppliedGrid, entityId, waitingCustomerIds }) {
   const activeData = outstandingBalanceData?.outstandingBalanceList?.activeOutstandingBalancesData;
   const computedGrid = useMemo(() => (suppliedGrid ? null : scopedGrid(activeData, entityId)), [activeData, suppliedGrid, entityId]);
   const gridData = suppliedGrid || computedGrid;
   if (!activeData || !Array.isArray(gridData?.rows) || !Array.isArray(gridData?.columns)) {
      return <SectionSkeleton label='Loading balances' />;
   }

   return (
      <>
         <Stack spacing={3}>
            <CreateInvoiceGridTable
               batchRevision={batchRevision}
               completedCustomerIds={completedCustomerIds}
               passedHeight={window.innerHeight - 380}
               gridData={gridData}
               waitingCustomerIds={waitingCustomerIds}
               internalExcludedCount={activeData.internalExcludedCount || 0}
               setSelectedRowsToInvoice={data => setSelectedRowsToInvoice(data)}
            />
         </Stack>
      </>
   );
}

import { useCallback, useState } from 'react';
import { Button } from '@mui/material';
import PagedRegister from '../../../Components/Lookups/PagedRegister';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import Retainer from '../TransactionForms/AddTransaction/Retainer';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import { BusinessScopePicker, PageHeader } from '../../../Components/Design';

// Each amount column header explains its figure in a tooltip.
const heldFunds = description => ({ description: `${description} These are funds held for the client; held money is recorded as a credit, so it shows as a negative amount.` });
const columnOverrides = {
   starting_amount: heldFunds('Amount first received.'),
   // Each row, parent or history, carries the balance at the time of that record.
   current_amount: {
      headerName: 'Balance as of this record',
      description: 'The balance as of this record (negative means funds held); after draws or refunds, the latest history row shows what is still held.'
   }
};

// The header's add action. The form opens in a dialog host and stays open until it is closed.
function AddRetainerAction({ children }) {
   const [open, setOpen] = useState(false);
   const close = useCallback(() => setOpen(false), []);
   return (
      <>
         <Button size='small' variant='contained' startIcon={<LibraryAddIcon />} onClick={() => setOpen(true)}>
            Add retainer
         </Button>
         <GeneralDialog dialogTitle='Add retainer' openDialogWindow={open} onClose={close}>
            {children}
         </GeneralDialog>
      </>
   );
}

export default function RetainersGrid({customerData,setCustomerData}) {
   const pageHeader = ({ entityId, onEntityChange }) => (
      <PageHeader
         title='Retainers and deposits'
         businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={onEntityChange} />}
         actions={
            <AddRetainerAction>
               <Retainer customerData={customerData} setCustomerData={data => setCustomerData(data)} />
            </AddRetainerAction>
         }
      />
   );

   const displayColumnNames = [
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
      'retainer_id',
      'parent_retainer_id',
      'customer_id',
      'note'
   ];

   return <PagedRegister title='Retainers and Deposits' path='/retainers/getRetainers' listKey='accountRetainersList' dataKey='activeRetainerData' rowsKey='activeRetainers' idField='retainer_id' parentField='parent_retainer_id' checkboxSelection route='/payments/retainers/viewRetainer' columns={displayColumnNames} columnOverrides={columnOverrides} renderHeader={pageHeader} revision={customerData?.workspaceRevision || 0}/>;
}

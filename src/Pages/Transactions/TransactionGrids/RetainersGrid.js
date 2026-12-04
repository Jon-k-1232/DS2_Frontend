import { useCallback, useState } from 'react';
import { Alert, Button, Snackbar } from '@mui/material';
import PagedRegister from '../../../Components/Lookups/PagedRegister';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import Retainer from '../TransactionForms/AddTransaction/Retainer';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import { BusinessScopePicker, PageHeader } from '../../../Components/Design';

const columnOverrides = {
   starting_amount: { description: 'The original deposit received from the client.' },
   current_amount: {
      headerName: 'Balance as of this record',
      description: 'Funds held for the client as of this record. After draws or refunds, the latest history row shows the remaining balance.'
   }
};

function AddRetainerAction({ customerData, setCustomerData }) {
   const [open, setOpen] = useState(false);
   const [success, setSuccess] = useState('');
   const close = useCallback(() => setOpen(false), []);
   return (
      <>
         <Button size='small' variant='contained' startIcon={<LibraryAddIcon />} onClick={() => setOpen(true)}>
            Add retainer
         </Button>
         <GeneralDialog dialogTitle='Add retainer' openDialogWindow={open} onClose={close}>
            <Retainer customerData={customerData} setCustomerData={setCustomerData} onSaved={message => {
               close();
               setSuccess(message);
            }} />
         </GeneralDialog>
         <Snackbar open={Boolean(success)} autoHideDuration={6000} onClose={() => setSuccess('')}>
            <Alert severity='success' onClose={() => setSuccess('')}>{success}</Alert>
         </Snackbar>
      </>
   );
}

export default function RetainersGrid({customerData,setCustomerData}) {
   const pageHeader = ({ entityId, onEntityChange }) => (
      <PageHeader
         title='Retainers and deposits'
         businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={onEntityChange} />}
         actions={<AddRetainerAction customerData={customerData} setCustomerData={setCustomerData} />}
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

   return <PagedRegister title='Retainers and deposits' path='/retainers/getRetainers' listKey='accountRetainersList' dataKey='activeRetainerData' rowsKey='activeRetainers' idField='retainer_id' parentField='parent_retainer_id' checkboxSelection route='/payments/retainers/viewRetainer' columns={displayColumnNames} columnOverrides={columnOverrides} renderHeader={pageHeader} revision={customerData?.workspaceRevision || 0}/>;
}

import PagedRegister from '../../../Components/Lookups/PagedRegister';
import Retainer from '../TransactionForms/AddTransaction/Retainer';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import palette from '../../../Theme/palette';
import { BusinessScopePicker, formatMoney, moneyColumn, PageHeader } from '../../../Components/Design';

// Dollars on screen, right-aligned. The column stays a text column, so its filters and exports use the stored amount.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return { ...column, align, headerAlign, cellClassName, renderCell: ({ value }) => formatMoney(value) };
};
// Shown as the tooltip on both amount column headers.
const heldFunds = description => amountColumn({ description: `${description} These are funds held for the client; held money is recorded as a credit, so it shows as a negative amount.` });
const columnOverrides = {
   starting_amount: heldFunds('Amount first received.'),
   current_amount: heldFunds('Amount still held.')
};
const pageHeader = ({ entityId, onEntityChange }) => (
   <PageHeader title='Retainers and deposits' businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={onEntityChange} />} />
);

export default function RetainersGrid({customerData,setCustomerData}) {
   const gridButtons = [
      {
         dialogTitle: 'New Retainer',
         tooltipText: 'New Retainer',
         icon: () => <LibraryAddIcon style={{ color: palette.primary.main }} />,
         component: () => <Retainer customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      }
   ];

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

   return <PagedRegister title='Retainers and Deposits' path='/retainers/getRetainers' listKey='accountRetainersList' dataKey='activeRetainerData' rowsKey='activeRetainers' idField='retainer_id' parentField='parent_retainer_id' checkboxSelection route='/payments/retainers/viewRetainer' columns={displayColumnNames} columnOverrides={columnOverrides} buttons={gridButtons} renderHeader={pageHeader} revision={customerData?.workspaceRevision || 0}/>;
}

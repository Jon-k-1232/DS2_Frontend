import { creditAmountFieldProps } from '../../../../../utils/moneyInput';
import { Grid, TextField, Autocomplete } from '@mui/material';
import { PAYMENT_METHODS } from '../../../../Payments/paymentMethods';
import RetainerSelection from './RetainerSelection';

const receivedMethods = PAYMENT_METHODS.map(method => method.legacyValue || method.label);
const methodsWithHeldFunds = [...receivedMethods, 'Retainer', 'Prepayment'];

export default function PaymentOptions({ selectedItems, setSelectedItems, page }) {
   const paymentForms = page === 'NewRetainer' ? receivedMethods : methodsWithHeldFunds;

   const { unitCost, formOfPayment, paymentReferenceNumber, currentAmount } = selectedItems;

   const handleFieldChange = field => e => {
      setSelectedItems(prevItems => ({ ...prevItems, [field]: e.target.value }));
   };

   const handleAutocompleteChange = field => (event, value) => {
      if (field === 'formOfPayment') setSelectedItems({ ...selectedItems, selectedRetainer: null });
      setSelectedItems(prevItems => ({ ...prevItems, [field]: value }));
   };

   return (
      <Grid container spacing={2}>
         <Grid item xs={12} sm={6}>
            <Autocomplete
               fullWidth
               required
               size='small'
               value={formOfPayment}
               onChange={handleAutocompleteChange('formOfPayment')}
               getOptionLabel={option => (option ? option.toString().replace(/ Card$/, ' card') : undefined)}
               options={paymentForms}
               renderInput={params => <TextField {...params} fullWidth size='small' label='Form of payment' variant='outlined' />}
            />
         </Grid>
         {(formOfPayment !== 'Retainer' && formOfPayment !== 'Prepayment') && (
            <Grid item xs={12} sm={6}>
               <TextField
                  fullWidth
                  variant='outlined'
                  size='small'
                  type='string'
                  label='Payment reference number'
                  value={paymentReferenceNumber}
                  onChange={handleFieldChange('paymentReferenceNumber')}
               />
            </Grid>
         )}
         {(formOfPayment === 'Retainer' || formOfPayment === 'Prepayment') && (
            <RetainerSelection inGrid selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />
         )}
         <Grid item xs={12} sm={6}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               type='number'
               label={page === 'editRetainer' ? 'Starting amount' : 'Payment amount'}
               value={unitCost ?? ''}
               {...creditAmountFieldProps(unitCost)}
               onChange={e => setSelectedItems(prevItems => ({ ...prevItems, unitCost: e.target.value }))}
            />
         </Grid>
         {page === 'editRetainer' && (
            <Grid item xs={12} sm={6}>
               <TextField
                  fullWidth
                  variant='outlined'
                  size='small'
                  type='number'
                  label='Remaining amount'
                  value={currentAmount ?? ''}
                  {...creditAmountFieldProps(currentAmount, true)}
                  onChange={e => setSelectedItems(prevItems => ({ ...prevItems, currentAmount: e.target.value }))}
               />
            </Grid>
         )}
      </Grid>
   );
}

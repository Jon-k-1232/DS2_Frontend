import { Grid, TextField, Autocomplete } from '@mui/material';
import RetainerSelection from './RetainerSelection';

// Amounts are typed as positive numbers; the server stores payments and retainers as negative credits.
// A saved (negative) amount loaded for editing is shown as its absolute value, and typed text is kept
// exactly as entered so cents are not lost mid-typing.
export const shownAmount = value => {
   if (typeof value === 'number') return Math.abs(value);
   // A saved amount can also arrive as a numeric string ("-100.00", "-.50").
   if (typeof value === 'string') return stripSign(value);
   return value ?? '';
};

// A typed or pasted minus is dropped before the text is stored, so form state never holds a signed amount.
// The rest of the text (including trailing zeros) is kept exactly.
const stripSign = text => text.replace(/^\s*-+/, '');

export default function PaymentOptions({ selectedItems, setSelectedItems, page }) {
   const paymentFormsOne = ['Cash', 'Check', 'Credit Card', 'Debit Card', 'ACH', 'Retainer', 'Prepayment', 'Other'];
   const paymentFormsTwo = ['Cash', 'Check', 'Credit Card', 'Debit Card', 'ACH', 'Other'];
   const paymentForms = page !== 'NewRetainer' ? paymentFormsOne : paymentFormsTwo;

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
               value={shownAmount(unitCost)}
               onChange={e => setSelectedItems(prevItems => ({ ...prevItems, unitCost: stripSign(e.target.value) }))}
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
                  value={shownAmount(currentAmount)}
                  onChange={e => setSelectedItems(prevItems => ({ ...prevItems, currentAmount: stripSign(e.target.value) }))}
               />
            </Grid>
         )}
      </Grid>
   );
}

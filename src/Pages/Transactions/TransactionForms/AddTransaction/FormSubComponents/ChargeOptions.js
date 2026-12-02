import {useRecurringBillability} from './SharedTransactionsFunctions';
import { Stack, TextField, Checkbox, FormControlLabel, FormControl, Typography, RadioGroup, Radio, Autocomplete } from '@mui/material';

export default function ChargeOptions({ customerData, selectedItems, setSelectedItems }) {
   const { workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions } = [] } = [] } = { ...customerData };

   const { detailedJobDescription, quantity, unitCost, isTransactionBillable, isInAdditionToMonthlyCharge, selectedGeneralWorkDescription } = selectedItems;
   const covered=useRecurringBillability(customerData,selectedItems,setSelectedItems);

   const updateSelectedItems = (key, value) => {
      setSelectedItems(prevItems => ({ ...prevItems, [key]: value }));
   };

   return (
      <>
         <Autocomplete
            required
            size='small'
            sx={{ width: '100%', maxWidth: 350, marginTop: '10px' }}
            value={selectedGeneralWorkDescription}
            onChange={(e, value) => {
               updateSelectedItems('selectedGeneralWorkDescription', value);
            }}
            getOptionLabel={option => (option ? option.general_work_description : '') || ''}
            options={workDescriptions}
            renderInput={params => <TextField {...params} label='General Work Description' variant='outlined' />}
         />
         <TextField
            sx={{ width: '100%', maxWidth: 350, marginTop: '10px' }}
            variant='outlined'
            size='small'
            label='Work Completed On Job'
            value={detailedJobDescription}
            onChange={e => updateSelectedItems('detailedJobDescription', e.target.value)}
         />

         <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
            <TextField variant='outlined' size='small' sx={{ width: 100 }} type='number' label='Quantity' value={quantity} onChange={e => updateSelectedItems('quantity', e.target.value)} />
            <TextField variant='outlined' size='small' sx={{ width: 100 }} type='number' label='Unit Cost' value={unitCost} onChange={e => updateSelectedItems('unitCost', e.target.value)} />
         </Stack>

         <FormControlLabel control={<Checkbox checked={isTransactionBillable} onChange={e => updateSelectedItems('isTransactionBillable', e.target.checked)} />} label='Billable' />

         {covered && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
               <FormControl style={{ width: '100%', maxWidth: '350px' }} component='fieldset'>
                  <Typography variant='body1'>Is this in addition to the client's recurring base fee?</Typography>
                  <RadioGroup
                     row
                     name='isInAdditionToMonthlyCharge'
                     value={isInAdditionToMonthlyCharge ? 'true' : 'false'}
                     onChange={e => updateSelectedItems('isInAdditionToMonthlyCharge', e.target.value === 'true')}
                  >
                     <FormControlLabel value={true} control={<Radio />} label='Yes' />
                     <FormControlLabel value={false} control={<Radio />} label='No' />
                  </RadioGroup>
               </FormControl>
            </Stack>
         )}
      </>
   );
}

import workDescriptionOptions from '../../../../../Components/Lookups/workDescriptionOptions';
import {useRecurringBillability} from './SharedTransactionsFunctions';
import { Grid, TextField, Checkbox, FormControlLabel, FormControl, Typography, RadioGroup, Radio, Autocomplete } from '@mui/material';

export default function ChargeOptions({ customerData, selectedItems, setSelectedItems }) {
   const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions;

   const { detailedJobDescription, quantity, unitCost, isTransactionBillable, isInAdditionToMonthlyCharge, selectedGeneralWorkDescription } = selectedItems;
   const covered=useRecurringBillability(customerData,selectedItems,setSelectedItems);

   const updateSelectedItems = (key, value) => {
      setSelectedItems(prevItems => ({ ...prevItems, [key]: value }));
   };

   return (
      <Grid container spacing={2}>
         <Grid item xs={12} sm={6}>
            <Autocomplete
               fullWidth
               required
               size='small'
               value={selectedGeneralWorkDescription}
               onChange={(e, value) => {
                  updateSelectedItems('selectedGeneralWorkDescription', value);
               }}
               getOptionLabel={option => (option ? option.general_work_description : '') || ''}
               options={workDescriptionOptions(workDescriptions, selectedGeneralWorkDescription?.general_work_description_id)}
               isOptionEqualToValue={(a, b) => String(a.general_work_description_id) === String(b.general_work_description_id)}
               renderOption={(props, option) => <li {...props} key={option.general_work_description_id}>{option.general_work_description}</li>}
               renderInput={params => <TextField {...params} fullWidth size='small' label='General work description' variant='outlined' />}
            />
         </Grid>
         <Grid item xs={12}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               label='Work completed on job'
               value={detailedJobDescription}
               onChange={e => updateSelectedItems('detailedJobDescription', e.target.value)}
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <TextField fullWidth variant='outlined' size='small' type='number' label='Quantity' value={quantity} onChange={e => updateSelectedItems('quantity', e.target.value)} />
         </Grid>
         <Grid item xs={12} sm={6}>
            <TextField fullWidth variant='outlined' size='small' type='number' label='Unit cost' value={unitCost} onChange={e => updateSelectedItems('unitCost', e.target.value)} />
         </Grid>
         <Grid item xs={12} sm={6}>
            <FormControlLabel control={<Checkbox checked={isTransactionBillable} onChange={e => updateSelectedItems('isTransactionBillable', e.target.checked)} />} label='Billable' />
         </Grid>
         {covered && (
            <Grid item xs={12} sm={6}>
               <FormControl component='fieldset'>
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
            </Grid>
         )}
      </Grid>
   );
}

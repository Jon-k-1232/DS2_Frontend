import { amountFieldProps } from '../../../../../utils/moneyInput';
import CustomerPicker from '../../../../../Components/Lookups/CustomerPicker';
import { useEffect, useId, useState } from 'react';
import { Grid, Box, Autocomplete, TextField, FormControlLabel, FormHelperText, Checkbox, Switch } from '@mui/material';

export default function NewJobSelections({ customerData, selectedItems, setSelectedItems }) {
   const billableHelpId = useId();
   // The user's own category choice; undefined until they make one (null means they cleared it).
   const [pickedCategory, setPickedCategory] = useState(undefined);

   const {
      jobCategoriesList: { activeJobCategoriesData: { activeJobCategories } = {} } = {},
      jobTypesList: { activeJobTypesData: { jobTypesData } = {} } = {}
   } = customerData ?? {};

   // `notes` lives on selectedItems like every other field here — it used to
   // be read from a top-level `notes` prop instead, which neither NewJob.js
   // nor EditJob.js ever passed, so this field always rendered blank on
   // mount (typing still worked since an uncontrolled TextField just holds
   // whatever the DOM has, and onChange did write into selectedItems.notes,
   // but a pre-filled edit had nothing to show).
   const { selectedCustomer, selectedJobDescription, isQuote, quoteAmount, agreedJobAmount, isJobComplete, notes, isBillable } = selectedItems;

   // On edit, the saved job's type is what is shown selected until the user changes it. The lists keep their
   // contents and order; only a saved type that is not in the current options is appended, labelled "(inactive)",
   // so it is never silently dropped. It is matched by id against the current list first, so a list that arrives
   // after the record replaces the stand-in with the real entry.
   const knownTypeIds = new Set((jobTypesData || []).map(type => type.job_type_id));
   const typeIsInactive = type => type.is_job_type_active === false || (Array.isArray(jobTypesData) && !knownTypeIds.has(type.job_type_id));

   // The saved type is resolved first: a type loaded after the record can carry the category the record lacks.
   const currentType = selectedJobDescription ? (jobTypesData || []).find(type => type.job_type_id === selectedJobDescription.job_type_id) || selectedJobDescription : null;
   const currentCategoryId = currentType?.customer_job_category_id ?? selectedJobDescription?.customer_job_category_id;

   const categoryOptions = activeJobCategories || [];
   const savedCategory = currentCategoryId === undefined || currentCategoryId === null
      ? null
      : categoryOptions.find(category => category.customer_job_category_id === currentCategoryId) || null;
   const chosenCategory = pickedCategory === undefined ? savedCategory : pickedCategory;
   const selectedJobCategory = chosenCategory ? categoryOptions.find(category => category.customer_job_category_id === chosenCategory.customer_job_category_id) || null : null;

   // Clearing the category filter (null) returns to the starting state (no list yet) instead of crashing.
   const jobTypeOptions = selectedJobCategory ? (jobTypesData || []).filter(type => type.customer_job_category_id === selectedJobCategory.customer_job_category_id) : [];
   if (currentType && !jobTypeOptions.some(type => type.job_type_id === currentType.job_type_id)) jobTypeOptions.push(currentType);

   // Keep the saved job's category once it has been inferred, so clearing only the type does not clear it too.
   useEffect(() => {
      if (pickedCategory === undefined && savedCategory) setPickedCategory(savedCategory);
   }, [pickedCategory, savedCategory]);

   // Changing the category explicitly drops a type that does not belong to the new one.
   const changeCategory = (e, jobCategory) => {
      setPickedCategory(jobCategory);
      if (selectedJobDescription && (!jobCategory || currentCategoryId !== jobCategory.customer_job_category_id)) {
         setSelectedItems(otherItems => ({ ...otherItems, selectedJobDescription: null }));
      }
   };

   const typeLabel = option => (option.job_description || (option.job_type_id !== undefined ? `Job type #${option.job_type_id}` : '')) + (typeIsInactive(option) ? ' (inactive)' : '');

   return (
      <Grid container spacing={2}>
         <Grid item xs={12} sm={6}>
            <CustomerPicker fullWidth customerData={customerData} label='Select client' value={selectedCustomer} onChange={value=>setSelectedItems(items=>({...items,selectedCustomer:value}))} size='small'/>
         </Grid>
         <Grid item xs={12} sm={6}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               type='number'
               label='Job quote amount'
               value={quoteAmount ?? ''}
               {...amountFieldProps(quoteAmount ?? '', !isQuote)}
               onChange={e => setSelectedItems(otherItems => ({ ...otherItems, quoteAmount: e.target.value }))}
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <Autocomplete
               fullWidth
               size='small'
               value={selectedJobCategory}
               onChange={changeCategory}
               getOptionLabel={option => option.customer_job_category || ''}
               isOptionEqualToValue={(option, value) => option.customer_job_category_id === value.customer_job_category_id}
               options={categoryOptions}
               renderInput={params => <TextField {...params} fullWidth label='Filter job types by category' variant='outlined' size='small' />}
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               type='number'
               label='Agreed job amount'
               value={agreedJobAmount ?? ''}
               {...amountFieldProps(agreedJobAmount ?? '', true)}
               onChange={e => setSelectedItems(otherItems => ({ ...otherItems, agreedJobAmount: e.target.value }))}
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <Autocomplete
               fullWidth
               size='small'
               value={currentType}
               onChange={(event, newValue) => setSelectedItems(otherItems => ({ ...otherItems, selectedJobDescription: newValue }))}
               getOptionLabel={typeLabel}
               isOptionEqualToValue={(option, value) => option.job_type_id === value.job_type_id}
               options={jobTypeOptions}
               noOptionsText={selectedJobCategory ? 'No options' : 'Choose a category first'}
               renderInput={params => <TextField {...params} fullWidth label='Type of job' variant='outlined' size='small' />}
            />
         </Grid>
         <Grid item xs={12}>
            <TextField fullWidth variant='outlined' size='small' label='Job notes' value={notes} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, notes: e.target.value }))} />
         </Grid>
         <Grid item xs={12} sm={6}>
            <FormControlLabel control={<Checkbox checked={isQuote} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isQuote: e.target.checked }))} />} label='Is this a quote?' />
         </Grid>
         <Grid item xs={12} sm={6}>
            <FormControlLabel
               control={<Checkbox checked={isJobComplete} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isJobComplete: e.target.checked }))} />}
               label='Job complete'
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <Box>
               <FormControlLabel
                  control={
                     <Switch
                        checked={isBillable !== false}
                        onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isBillable: e.target.checked }))}
                        inputProps={{ 'aria-describedby': billableHelpId }}
                     />
                  }
                  label='Billable'
               />
               <FormHelperText id={billableHelpId}>Turn off for pro bono, internal or flat-fee jobs: time on this job comes in non-billable.</FormHelperText>
            </Box>
         </Grid>
      </Grid>
   );
}

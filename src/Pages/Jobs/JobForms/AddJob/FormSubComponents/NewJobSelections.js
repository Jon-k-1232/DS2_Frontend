import CustomerPicker from '../../../../../Components/Lookups/CustomerPicker';
import { useId, useState } from 'react';
import { Box, Autocomplete, TextField, FormControlLabel, FormHelperText, Checkbox, Switch } from '@mui/material';

export default function NewJobSelections({ customerData, selectedItems, setSelectedItems }) {
   const billableHelpId = useId();
   const [filteredJobTypes, setFilteredJobTypes] = useState([]);
   const [selectedJobCategory, setSelectedJobCategory] = useState(null);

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

   const findJobTypes = (e, jobCategory) => {
      // Clearing the category filter (jobCategory null) returns to the starting state (no list yet) instead of crashing.
      const jobs = jobCategory ? (jobTypesData || []).filter(type => type.customer_job_category_id === jobCategory.customer_job_category_id) : [];
      setFilteredJobTypes(jobs);
      setSelectedJobCategory(jobCategory);
   };

   return (
      <>
         <Box>
            <CustomerPicker customerData={customerData} label='Select Customer' value={selectedCustomer} onChange={value=>setSelectedItems(items=>({...items,selectedCustomer:value}))} size='small' sx={{width:350}}/>
            <TextField
               sx={{ width: '350px' }}
               variant='standard'
               type='number'
               label='Job Quote Amount'
               value={quoteAmount}
               onChange={e => setSelectedItems(otherItems => ({ ...otherItems, quoteAmount: e.target.value }))}
            />

            <Autocomplete
               size='small'
               sx={{ width: 350 }}
               value={selectedJobCategory}
               onChange={findJobTypes}
               getOptionLabel={option => option.customer_job_category || ''}
               isOptionEqualToValue={(option, value) => option.customer_job_category_id === value.customer_job_category_id}
               options={activeJobCategories || []}
               renderInput={params => <TextField {...params} label='Filter Job Types By Category' variant='standard' />}
            />

            <TextField
               sx={{ width: 350 }}
               variant='standard'
               type='number'
               label='Agreed Job Amount'
               value={agreedJobAmount}
               onChange={e => setSelectedItems(otherItems => ({ ...otherItems, agreedJobAmount: e.target.value }))}
            />

            <Autocomplete
               size='small'
               sx={{ width: 350 }}
               value={selectedJobDescription}
               onChange={(event, newValue) => setSelectedItems(otherItems => ({ ...otherItems, selectedJobDescription: newValue }))}
               getOptionLabel={option => option.job_description || ''}
               isOptionEqualToValue={(option, value) => option.job_type_id === value.job_type_id}
               options={filteredJobTypes || []}
               renderInput={params => <TextField {...params} label='Type Of Job' variant='standard' />}
            />

            <TextField sx={{ width: '350px' }} variant='standard' label='Job Notes' value={notes} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, notes: e.target.value }))} />

            <Box>
               <FormControlLabel control={<Checkbox checked={isQuote} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isQuote: e.target.checked }))} />} label='Is this a quote?' />

               <FormControlLabel
                  control={<Checkbox checked={isJobComplete} onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isJobComplete: e.target.checked }))} />}
                  label='Is Job Complete?'
               />
            </Box>

            <Box sx={{ width: 350 }}>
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
         </Box>
      </>
   );
}

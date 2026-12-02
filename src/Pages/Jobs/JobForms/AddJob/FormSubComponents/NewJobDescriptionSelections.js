import { Stack, Autocomplete, TextField } from '@mui/material';

export default function NewJobDescriptionSelections({ customerData, selectedItems, setSelectedItems }) {
  const { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories = [] } = {} } = {} } = customerData;
  const { jobDescription, customerJobCategory, bookRate, estimatedStraightTime } = selectedItems;
  // The list keeps its contents and order. A saved category that is no longer in it is appended (labelled), so it is
  // not lost on save. It is matched by id against the current list first, so a list that arrives after the record
  // replaces the "(inactive)" stand-in.
  const categoryOptions = [...(activeJobCategories || [])];
  const selectedCategory = customerJobCategory ? categoryOptions.find(category => category.customer_job_category_id === customerJobCategory.customer_job_category_id) || customerJobCategory : null;
  if (selectedCategory && !categoryOptions.includes(selectedCategory)) categoryOptions.push(selectedCategory);

  return (
    <>
      <Stack spacing={3}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
          <TextField
            sx={{ width: '350px' }}
            type='string'
            variant='outlined'
            size='small'
            label='Job Description'
            value={jobDescription}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, jobDescription: e.target.value }))}
          />
          <Autocomplete
            size='small'
            sx={{ width: 350 }}
            value={selectedCategory}
            onChange={(e, newValue) => setSelectedItems(otherItems => ({ ...otherItems, customerJobCategory: newValue }))}
            getOptionLabel={option => (option.customer_job_category || '') + (option.inactive ? ' (inactive)' : '')}
            isOptionEqualToValue={(option, value) => option.customer_job_category_id === value.customer_job_category_id}
            options={categoryOptions}
            renderInput={params => <TextField {...params} label='Job Category' variant='outlined' size='small' />}
          />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
          <TextField
            sx={{ width: '350px' }}
            type='number'
            variant='outlined'
            size='small'
            label='Book Rate'
            value={bookRate}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, bookRate: e.target.value }))}
          />
          <TextField
            sx={{ width: '350px' }}
            type='number'
            variant='outlined'
            size='small'
            label='Estimated Time In Hours'
            value={estimatedStraightTime}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, estimatedStraightTime: e.target.value }))}
          />
        </Stack>
      </Stack>
    </>
  );
}

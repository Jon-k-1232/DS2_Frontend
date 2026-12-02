import { Grid, Autocomplete, TextField } from '@mui/material';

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
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <TextField
          fullWidth
          type='string'
          variant='outlined'
          size='small'
          label='Job description'
          value={jobDescription}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, jobDescription: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <Autocomplete
          fullWidth
          size='small'
          value={selectedCategory}
          onChange={(e, newValue) => setSelectedItems(otherItems => ({ ...otherItems, customerJobCategory: newValue }))}
          getOptionLabel={option => (option.customer_job_category || '') + (option.inactive ? ' (inactive)' : '')}
          isOptionEqualToValue={(option, value) => option.customer_job_category_id === value.customer_job_category_id}
          options={categoryOptions}
          renderInput={params => <TextField {...params} fullWidth label='Job category' variant='outlined' size='small' />}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          type='number'
          variant='outlined'
          size='small'
          label='Book rate'
          value={bookRate}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, bookRate: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          type='number'
          variant='outlined'
          size='small'
          label='Estimated time in hours'
          value={estimatedStraightTime}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, estimatedStraightTime: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}

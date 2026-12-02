import { Grid, TextField } from '@mui/material';

export default function NewJobCategorySelections({ customerData, selectedItems, setSelectedItems }) {
  const { selectedNewJobCategory } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='New Job Category'
          value={selectedNewJobCategory}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, selectedNewJobCategory: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}

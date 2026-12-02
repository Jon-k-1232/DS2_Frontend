import { Grid, TextField, Checkbox, FormControlLabel } from '@mui/material';
export default function WorkDescriptionOptions({ selectedItems, setSelectedItems }) {
  const { estimatedTime, generalWorkDescription, isGeneralWorkDescriptionActive } = selectedItems;

  const updateSelectedItems = (key, value) => {
    setSelectedItems(prevItems => ({ ...prevItems, [key]: value }));
  };

  return (
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Generalized work description'
          value={generalWorkDescription}
          onChange={e => updateSelectedItems('generalWorkDescription', e.target.value)}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='number'
          label='Estimated time for task'
          value={estimatedTime}
          onChange={e => updateSelectedItems('estimatedTime', e.target.value)}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isGeneralWorkDescriptionActive}
              onChange={e => updateSelectedItems('isGeneralWorkDescriptionActive', e.target.checked)}
            />
          }
          label='Active'
        />
      </Grid>
    </Grid>
  );
}

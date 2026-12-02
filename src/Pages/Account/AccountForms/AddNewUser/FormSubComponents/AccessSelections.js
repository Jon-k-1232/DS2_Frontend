import { Grid, TextField, Autocomplete } from '@mui/material';

export default function AccessSelections({ selectedItems, setSelectedItems }) {
  const { role, accessLevel } = selectedItems; // accessLevel is a string or undefined

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Role'
          value={role}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, role: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <Autocomplete
          fullWidth
          size='small'
          value={accessLevel}
          onChange={(event, newValue) => setSelectedItems(otherItems => ({ ...otherItems, accessLevel: newValue }))}
          isOptionEqualToValue={(option, value) => option === value}
          options={accessLevels || []}
          renderInput={params => <TextField {...params} fullWidth label='Access Level' variant='outlined' size='small' />}
        />
      </Grid>
    </Grid>
  );
}

const accessLevels = ['Super Admin', 'Admin', 'Manager', 'User'];

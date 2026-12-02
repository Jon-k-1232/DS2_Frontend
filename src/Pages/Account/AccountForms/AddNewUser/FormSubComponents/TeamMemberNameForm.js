import { Grid, TextField } from '@mui/material';

export default function TeamMemberName({ selectedItems, setSelectedItems, page }) {
  const { userFirstName, userLastName, userDisplayName, userEmail } = selectedItems;

  return (
    <Grid container spacing={2}>
      {page !== 'editUser' && (
        <>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              variant='outlined'
              size='small'
              label='First Name'
              value={userFirstName}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, userFirstName: e.target.value }))}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              variant='outlined'
              size='small'
              label='Last Name'
              value={userLastName}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, userLastName: e.target.value }))}
            />
          </Grid>
        </>
      )}
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Display Name'
          value={userDisplayName}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, userDisplayName: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Email'
          value={userEmail}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, userEmail: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}

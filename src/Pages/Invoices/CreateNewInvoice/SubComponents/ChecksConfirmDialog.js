import React from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { checkText, clientName } from '../billingPeriod';

// The pre-bill check is a warning, not a block: the server does not refuse on
// checks, so the user confirms after seeing which clients are flagged.
export const checksQuestion = (count, verb) => `${count} client${count === 1 ? ' has' : 's have'} checks; ${verb} anyway?`;

export function FlaggedClientList({ flagged }) {
   return (
      <Box component='ul' sx={{ m: 0, pl: 2.5 }} aria-label='Clients with checks'>
         {flagged.map(row => (
            <li key={row.customer_id}>
               {clientName(row)}: {(row.checks?.codes || []).map(checkText).join('; ') || `${row.checks?.count} checks`}
            </li>
         ))}
      </Box>
   );
}

export default function ChecksConfirmDialog({ open, flagged = [], verb, onConfirm, onCancel, busy }) {
   return (
      <Dialog open={open} onClose={onCancel} aria-labelledby='checks-confirm-title'>
         <DialogTitle id='checks-confirm-title'>Review checks</DialogTitle>
         <DialogContent>
            {/* Checks can clear while the dialog is open. */}
            {flagged.length ? (
               <>
                  <DialogContentText>{checksQuestion(flagged.length, verb)}</DialogContentText>
                  <FlaggedClientList flagged={flagged} />
               </>
            ) : (
               <DialogContentText>{`No checks remain. Do you still want to ${verb}?`}</DialogContentText>
            )}
         </DialogContent>
         <DialogActions>
            <Button variant='text' onClick={onCancel} disabled={busy}>Cancel</Button>
            <Button variant='contained' onClick={onConfirm} disabled={busy}>{`Yes, ${verb}`}</Button>
         </DialogActions>
      </Dialog>
   );
}

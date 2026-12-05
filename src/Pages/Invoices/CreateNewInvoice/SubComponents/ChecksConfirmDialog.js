import React, { useEffect, useState } from 'react';
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel } from '@mui/material';
import { checkText, clientName } from '../billingPeriod';

// The pre-bill check is a warning, not a block: the server does not refuse on
// checks, so the user confirms after seeing which clients are flagged.
export const checksQuestion = (count, verb) => `${count} client${count === 1 ? ' has' : 's have'} checks; ${verb} anyway?`;

// A client whose checks could not be read is neither clear nor flagged, so the
// user has to say they know before going on.
export const unavailableNotice = count => `Checks could not be loaded for ${count} selected client${count === 1 ? '' : 's'}.`;
export const unavailableAck = (count, verb) => `I understand checks were not run for ${count} client${count === 1 ? '' : 's'}; ${verb} anyway.`;

export function UnavailableChecksAck({ count, verb, checked, onChange }) {
   return (
      <>
         <DialogContentText sx={{ mt: 1, fontWeight: 600 }}>{unavailableNotice(count)}</DialogContentText>
         <FormControlLabel
            control={<Checkbox checked={checked} onChange={event => onChange(event.target.checked)} />}
            label={unavailableAck(count, verb)}
         />
      </>
   );
}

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

export default function ChecksConfirmDialog({ open, flagged = [], unavailable = 0, verb, onConfirm, onCancel, busy }) {
   const [acknowledged, setAcknowledged] = useState(false);
   useEffect(() => { if (open) setAcknowledged(false); }, [open]);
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
            ) : !unavailable && (
               <DialogContentText>{`No checks remain. Do you still want to ${verb}?`}</DialogContentText>
            )}
            {unavailable > 0 && <UnavailableChecksAck count={unavailable} verb={verb} checked={acknowledged} onChange={setAcknowledged} />}
         </DialogContent>
         <DialogActions>
            <Button variant='text' onClick={onCancel} disabled={busy}>Cancel</Button>
            <Button variant='contained' onClick={onConfirm} disabled={busy || (unavailable > 0 && !acknowledged)}>{`Yes, ${verb}`}</Button>
         </DialogActions>
      </Dialog>
   );
}

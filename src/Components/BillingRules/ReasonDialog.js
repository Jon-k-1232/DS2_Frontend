import React, { useEffect, useId, useState } from 'react';
import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { REASON_MAX, reasonValid, trimmedReason } from './ruleHelpers';

/**
 * Asks for a reason before a change. `onConfirm(reason)` receives the trimmed
 * reason; if it returns a promise that rejects, the error stays visible and
 * the dialog stays open so the reason is not lost.
 */
export default function ReasonDialog({ open, title, description, minLength, confirmLabel = 'Save', reasonLabel = 'Reason for change', onCancel, onConfirm }) {
   const titleId = useId();
   const [reason, setReason] = useState('');
   const [busy, setBusy] = useState(false);
   const [error, setError] = useState('');

   useEffect(() => {
      if (open) {
         setReason('');
         setError('');
         setBusy(false);
      }
   }, [open]);

   const valid = reasonValid(reason, minLength);
   const helper = minLength > 1 ? `Required: at least ${minLength} characters (up to ${REASON_MAX}).` : `Required (up to ${REASON_MAX} characters).`;

   const confirm = async () => {
      if (!valid || busy) return;
      setBusy(true);
      setError('');
      try {
         await onConfirm(trimmedReason(reason));
      } catch (e) {
         setError(e?.message || 'Unable to save. Please retry.');
      } finally {
         setBusy(false);
      }
   };

   return (
      <Dialog open={Boolean(open)} onClose={busy ? undefined : onCancel} aria-labelledby={titleId} maxWidth='sm' fullWidth>
         <DialogTitle id={titleId}>{title}</DialogTitle>
         <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
               {typeof description === 'string' ? <Typography>{description}</Typography> : description}
               <TextField
                  autoFocus
                  size='small'
                  required
                  multiline
                  minRows={2}
                  label={reasonLabel}
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  inputProps={{ maxLength: REASON_MAX }}
                  helperText={helper}
                  disabled={busy}
               />
               {error && <Alert severity='error'>{error}</Alert>}
            </Stack>
         </DialogContent>
         <DialogActions>
            <Button variant='text' onClick={onCancel} disabled={busy}>Cancel</Button>
            <Button variant='contained' onClick={confirm} disabled={!valid || busy} aria-busy={busy || undefined} startIcon={busy ? <CircularProgress size={16} color='inherit' /> : undefined}>{confirmLabel}</Button>
         </DialogActions>
      </Dialog>
   );
}

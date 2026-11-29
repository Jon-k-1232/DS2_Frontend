import React, { useId } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

/**
 * Asks before a destructive or hard-to-undo action. Render it only while a
 * confirmation is pending; both callbacks should clear that pending state.
 */
export default function ConfirmDialog({ title, description, confirmLabel = 'Confirm', onCancel, onConfirm }) {
   const titleId = useId();
   const descriptionId = useId();

   return (
      <Dialog open onClose={onCancel} aria-labelledby={titleId} aria-describedby={descriptionId} maxWidth='sm' fullWidth>
         <DialogTitle id={titleId}>{title}</DialogTitle>
         <DialogContent>
            <DialogContentText id={descriptionId}>{description}</DialogContentText>
         </DialogContent>
         <DialogActions>
            <Button autoFocus onClick={onCancel}>
               Cancel
            </Button>
            <Button variant='contained' color='error' onClick={onConfirm}>
               {confirmLabel}
            </Button>
         </DialogActions>
      </Dialog>
   );
}

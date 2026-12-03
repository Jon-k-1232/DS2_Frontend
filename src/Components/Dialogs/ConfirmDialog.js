import React, { useId } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

/**
 * Asks before a destructive or hard-to-undo action. Render it only while a
 * confirmation is pending; both callbacks should clear that pending state.
 * confirmColor stays 'error' for destructive actions; pass 'primary' for the rest.
 * While busy (the confirmed action is running) neither button, Escape nor the backdrop responds.
 * confirmDisabled disables only the confirm button (e.g. a blocker found after the dialog opened); Cancel still works.
 * cancelLabel renames the dismiss button when 'Cancel' would be ambiguous, e.g. 'Keep receipt' beside 'Yes, cancel receipt'.
 */
export default function ConfirmDialog({ title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', confirmColor = 'error', busy = false, confirmDisabled = false, onCancel, onConfirm }) {
   const titleId = useId();
   const descriptionId = useId();

   return (
      <Dialog open onClose={busy ? undefined : onCancel} aria-labelledby={titleId} aria-describedby={descriptionId} maxWidth='sm' fullWidth>
         <DialogTitle id={titleId}>{title}</DialogTitle>
         <DialogContent>
            <DialogContentText id={descriptionId}>{description}</DialogContentText>
         </DialogContent>
         <DialogActions>
            <Button autoFocus variant='text' onClick={onCancel} disabled={busy}>
               {cancelLabel}
            </Button>
            <Button variant='contained' color={confirmColor} onClick={onConfirm} disabled={busy || confirmDisabled} aria-busy={busy || undefined}>
               {confirmLabel}
            </Button>
         </DialogActions>
      </Dialog>
   );
}

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { DialogActions, DialogContent, DialogTitle, Dialog, Button } from '@mui/material';
import DialogFormContext, { useFormActionsRegistry } from './DialogFormContext';

export default function GeneralDialog({ children, dialogSize = 'md', fullWidth = true, dialogTitle = '', openDialogWindow, onClose }) {
   const titleId=useId();
   const [openDialog, setOpenDialog] = useState(false);
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();

   const handleClose = useCallback(() => {
      setOpenDialog(false);
      if (onClose) onClose();
   }, [onClose]);

   const dialogForm = useMemo(
      () => ({ onCancel: handleClose, registerFormActions, footerNode }),
      [handleClose, registerFormActions, footerNode]
   );

   useEffect(() => {
      setOpenDialog(openDialogWindow);
   }, [openDialogWindow]);

   return (
      <Dialog aria-labelledby={titleId} maxWidth={dialogSize} fullWidth={fullWidth} open={openDialog} onClose={handleClose}>
         <DialogTitle id={titleId}>{dialogTitle}</DialogTitle>
         <DialogContent sx={{ '&&': { pt: 2 } }}>
            <DialogFormContext.Provider value={dialogForm}>{children}</DialogFormContext.Provider>
         </DialogContent>
         {hasFormActions ? (
            // A registered FormActions renders its row in here.
            <DialogActions key='form-actions' ref={footerRef} sx={{ px: 3, pb: 2 }} />
         ) : (
            // Legacy footer for forms that do not render FormActions yet. Keyed apart from the row above so the
            // FormActions target is never reused for it.
            <DialogActions key='legacy' sx={{ px: 3, pb: 2 }}>
               <Button variant='text' onClick={handleClose}>Cancel</Button>
            </DialogActions>
         )}
      </Dialog>
   );
}

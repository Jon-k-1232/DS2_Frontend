import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { DialogActions, DialogContent, DialogTitle, Dialog, Box, Button } from '@mui/material';
import DialogFormContext, { useFormActionsRegistry } from './DialogFormContext';

export default function GeneralDialog({ children, dialogSize = 'md', fullWidth = true, dialogTitle = '', openDialogWindow, onClose }) {
   const titleId=useId();
   const [openDialog, setOpenDialog] = useState(false);
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();

   const handleOpenAndClose = useCallback(() => {
      setOpenDialog(!openDialog);
      if (onClose) onClose();
   }, [openDialog, onClose]);

   const dialogForm = useMemo(
      () => ({ onCancel: handleOpenAndClose, registerFormActions, footerNode }),
      [handleOpenAndClose, registerFormActions, footerNode]
   );

   useEffect(() => {
      setOpenDialog(openDialogWindow);
   }, [openDialogWindow]);

   return (
      <Dialog aria-labelledby={titleId} maxWidth={dialogSize} fullWidth={fullWidth} open={openDialog} onClose={handleOpenAndClose}>
         <DialogTitle id={titleId}>{dialogTitle}</DialogTitle>
         <DialogContent>
            <DialogFormContext.Provider value={dialogForm}>{children}</DialogFormContext.Provider>
         </DialogContent>
         {hasFormActions ? (
            // A registered FormActions renders its row in here.
            <DialogActions ref={footerRef} sx={{ px: 3, pb: 2 }} />
         ) : (
            // Legacy footer for forms that do not render FormActions yet.
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', padding: '10px' }}>
               <Button onClick={handleOpenAndClose}>Cancel</Button>
            </Box>
         )}
      </Dialog>
   );
}

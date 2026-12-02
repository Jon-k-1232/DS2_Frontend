import React, { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Box, Button, CircularProgress } from '@mui/material';
import { useDialogForm } from '../Dialogs/DialogFormContext';

/**
 * The one footer row of a form: [extra] ... [Cancel (text)] [Primary (contained)], right-aligned.
 * Inside a dialog host it takes the host's cancel handler, replaces the host's legacy Cancel row and renders into the
 * host's DialogActions, so it stays put while the fields scroll. The primary stays tied to its <form> through the
 * button's form attribute, so clicking it (or pressing Enter in a field) still submits that form.
 * See UI_CONVENTIONS.md.
 */
export default function FormActions({
   primaryLabel,
   onPrimary,
   primaryType = 'submit',
   primaryDisabled = false,
   busy = false,
   onCancel,
   cancelLabel = 'Cancel',
   destructive = false,
   extra
}) {
   const dialogForm = useDialogForm();
   const registerFormActions = dialogForm?.registerFormActions;
   const footerNode = dialogForm?.footerNode || null;
   // Layout effect: the host swaps to its DialogActions before the browser paints.
   useLayoutEffect(() => (registerFormActions ? registerFormActions() : undefined), [registerFormActions]);

   // When rendered into the host footer the buttons leave the <form> in the DOM; point the primary back at it.
   // The form attribute is kept in sync with the owning form's current id directly on the DOM node (React never sets
   // it), after every render and whenever the form's id attribute changes, so a renamed form keeps submitting.
   const markerRef = useRef(null);
   const primaryRef = useRef(null);
   const fallbackFormId = useId();
   const syncFormRef = useRef(() => {});
   syncFormRef.current = () => {
      const button = primaryRef.current;
      if (!button) return null;
      const form = footerNode && markerRef.current ? markerRef.current.closest('form') : null;
      if (form && !form.id) form.id = fallbackFormId;
      if (form) {
         if (button.getAttribute('form') !== form.id) button.setAttribute('form', form.id);
      } else if (button.hasAttribute('form')) {
         button.removeAttribute('form');
      }
      return form;
   };
   useLayoutEffect(() => {
      syncFormRef.current();
   });
   useLayoutEffect(() => {
      const form = syncFormRef.current();
      if (!form || typeof MutationObserver === 'undefined') return undefined;
      const observer = new MutationObserver(() => syncFormRef.current());
      observer.observe(form, { attributes: true, attributeFilter: ['id'] });
      return () => observer.disconnect();
   }, [footerNode]);

   const handleCancel = onCancel || dialogForm?.onCancel;

   const row = (
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 1, mt: 2, ...(footerNode ? { flex: 1 } : {}) }}>
         {extra && <Box sx={{ mr: 'auto' }}>{extra}</Box>}
         {handleCancel && (
            <Button variant='text' onClick={handleCancel} disabled={busy}>
               {cancelLabel}
            </Button>
         )}
         <Button
            ref={primaryRef}
            variant='contained'
            color={destructive ? 'error' : 'primary'}
            type={primaryType}
            onClick={onPrimary}
            disabled={busy || primaryDisabled}
            aria-busy={busy || undefined}
            startIcon={busy ? <CircularProgress size={16} color='inherit' /> : undefined}
         >
            {primaryLabel}
         </Button>
      </Box>
   );

   if (!footerNode) {
      // Inside a host, wait for its DialogActions: render only the marker so nothing flashes in the content.
      return dialogForm ? <span hidden ref={markerRef} /> : row;
   }
   return (
      <>
         <span hidden ref={markerRef} />
         {createPortal(row, footerNode)}
      </>
   );
}

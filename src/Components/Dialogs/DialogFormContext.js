import { createContext, useCallback, useContext, useState } from 'react';

/**
 * Provided by the dialog hosts (GeneralDialog, CustomToolbar's add dialogs) around the form they show.
 * - onCancel closes the host dialog; FormActions uses it when it is not given its own.
 * - registerFormActions() is called by a mounted FormActions and returns its unregister function. While one is
 *   registered the host leaves out its legacy Cancel row and renders an empty DialogActions instead.
 * - footerNode is that DialogActions element (null until it mounts). FormActions renders its row into it, so the
 *   footer sits below DialogContent and does not scroll with the fields.
 */
const DialogFormContext = createContext(null);

export const useDialogForm = () => useContext(DialogFormContext);

/**
 * For hosts. hasFormActions: whether a FormActions is registered. registerFormActions: stable, goes in the context.
 * footerRef: attach to the host's DialogActions. footerNode: the attached element, goes in the context.
 */
export function useFormActionsRegistry() {
   const [count, setCount] = useState(0);
   const [footerNode, footerRef] = useState(null);
   const registerFormActions = useCallback(() => {
      setCount(current => current + 1);
      let registered = true;
      return () => {
         if (!registered) return;
         registered = false;
         setCount(current => current - 1);
      };
   }, []);
   return { hasFormActions: count > 0, registerFormActions, footerNode, footerRef };
}

export default DialogFormContext;

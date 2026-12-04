import { cloneElement, Children, useCallback, useId, useMemo, useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Autocomplete } from '@mui/material';
import DialogFormContext, { useFormActionsRegistry } from './DialogFormContext';

export default function AutoCompleteWithDialog({ dialogTitle, children, dialogOpen, setDialogOpen, autoCompleteProps, onAdded, variant: variantProp, size: sizeProp }) {
   const { autoCompleteLabel, autoCompleteOptionsList, onChangeKey, optionLabelProperty, valueTestProperty, addedOptionLabel, selectedOption, handleAutocompleteChange, onSearch, loading, error, remote, disabled, helperText, invalidText, inputRef, required } = autoCompleteProps;
   // Direct props win; the nested autoCompleteProps values stay as fallbacks for existing callers.
   const variant = variantProp ?? autoCompleteProps.variant ?? 'outlined';
   const size = sizeProp ?? autoCompleteProps.size ?? 'small';

   const optionLabel = autoCompleteProps.getOptionLabel || (option => option?.[optionLabelProperty] || '');
   const titleId = useId();
   const [inputValue, setInputValue] = useState(selectedOption ? optionLabel(selectedOption) : '');
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();

   const listWithAddOptions = () => {
      const addOption = {
         [optionLabelProperty]: addedOptionLabel,
         [valueTestProperty]: 0
      };
      return autoCompleteOptionsList && [...autoCompleteOptionsList, addOption];
   };

   const handleDialogClose = useCallback(() => {
      setDialogOpen(false);
   }, [setDialogOpen]);

   // The inner create form joins this dialog's footer the same way it would join a GeneralDialog's.
   const dialogForm = useMemo(
      () => ({ onCancel: handleDialogClose, registerFormActions, footerNode }),
      [handleDialogClose, registerFormActions, footerNode]
   );

   const handleChange = (_, value) => {
      if (value?.[valueTestProperty] === 0) {
         setInputValue(selectedOption ? optionLabel(selectedOption) : '');
         onSearch?.('');
         setDialogOpen(true);
         return;
      }
      handleAutocompleteChange(onChangeKey, value);
   };

   // Inject onSuccess into the inner form so that a successful submit closes the
   // dialog and bubbles the new item up via onAdded. Without this, users had to
   // click Cancel after submit and the parent had no idea what just got created.
   const childWithSuccess = (newItem => {
      handleDialogClose();
      if (typeof onAdded === 'function') onAdded(newItem);
   });
   const enhancedChildren = Children.map(children, child =>
      child ? cloneElement(child, { onSuccess: childWithSuccess }) : child
   );

   return (
      <>
         <Autocomplete
            disabled={disabled}
            inputValue={inputValue}
            onInputChange={(_, value, reason) => {
               setInputValue(value);
               if (reason === 'input' || reason === 'clear') onSearch?.(value);
            }}
            filterOptions={remote?x=>x:undefined}
            loading={loading}
            noOptionsText={error || 'No matching records'}
            size={size}
            sx={{ width: 350 }}
            value={selectedOption || null}
            onChange={handleChange}
            getOptionLabel={optionLabel}
            isOptionEqualToValue={(option, value) => (option && value ? option[valueTestProperty] === value[valueTestProperty] : false)}
            options={listWithAddOptions() || []}
            renderOption={(props, option) => {
               if (option[valueTestProperty] === 0) {
                  return (
                     <li style={{ fontWeight: '500' }} {...props}>
                        {option[optionLabelProperty]}
                     </li>
                  );
               }

               return <li {...props}>{optionLabel(option)}</li>;
            }}
            renderInput={params => <TextField {...params} label={autoCompleteLabel} variant={variant} size={size} required={required} inputRef={inputRef}error={!!error || !!invalidText} helperText={helperText || error || invalidText}/>}
         />

         <Dialog open={dialogOpen} onClose={handleDialogClose} maxWidth='md' aria-labelledby={titleId}>
            <DialogTitle id={titleId}>{dialogTitle}</DialogTitle>
            <DialogContent>
               <DialogFormContext.Provider value={dialogForm}>{enhancedChildren}</DialogFormContext.Provider>
            </DialogContent>
            {hasFormActions ? (
               // A registered FormActions renders its row in here.
               <DialogActions ref={footerRef} sx={{ px: 3, pb: 2 }} />
            ) : (
               // Legacy footer for forms that do not render FormActions yet.
               <DialogActions>
                  <Button onClick={handleDialogClose}>Cancel</Button>
               </DialogActions>
            )}
         </Dialog>
      </>
   );
}

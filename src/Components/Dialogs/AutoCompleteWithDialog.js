import { cloneElement, Children, useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Autocomplete } from '@mui/material';

export default function AutoCompleteWithDialog({ dialogTitle, children, dialogOpen, setDialogOpen, autoCompleteProps, onAdded }) {
   const { autoCompleteLabel, autoCompleteOptionsList, onChangeKey, optionLabelProperty, valueTestProperty, addedOptionLabel, selectedOption, handleAutocompleteChange, onSearch, loading, error, remote, disabled, helperText } = autoCompleteProps;

   const [inputValue, setInputValue] = useState(selectedOption?.[optionLabelProperty] || '');

   const listWithAddOptions = () => {
      const addOption = {
         [optionLabelProperty]: addedOptionLabel,
         [valueTestProperty]: 0
      };
      return autoCompleteOptionsList && [...autoCompleteOptionsList, addOption];
   };

   const handleDialogClose = () => {
      setDialogOpen(false);
   };

   const handleChange = (_, value) => {
      if (value?.[valueTestProperty] === 0) {
         setInputValue(selectedOption?.[optionLabelProperty] || '');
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
            size='small'
            sx={{ width: 350 }}
            value={selectedOption || null}
            onChange={handleChange}
            getOptionLabel={option => (option ? option[optionLabelProperty] : '') || ''}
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

               return <li {...props}>{option[optionLabelProperty]}</li>;
            }}
            renderInput={params => <TextField {...params} label={autoCompleteLabel} variant='standard' error={!!error} helperText={helperText || error}/>}
         />

         <Dialog open={dialogOpen} onClose={handleDialogClose} maxWidth='md'>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogContent>{enhancedChildren}</DialogContent>
            <DialogActions>
               <Button onClick={handleDialogClose}>Cancel</Button>
            </DialogActions>
         </Dialog>
      </>
   );
}

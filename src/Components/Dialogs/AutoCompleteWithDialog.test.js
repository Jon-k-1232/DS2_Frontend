import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import AutoCompleteWithDialog from './AutoCompleteWithDialog';

test.each([['Job', 'keyboard'], ['Client', 'mouse']])('Add New %s opens its dialog by %s and preserves the selected record', async (kind, method) => {
   const change = jest.fn();
   const search = jest.fn();
   const record = { id: 5, name: 'Existing ' + kind };
   function Picker() {
      const [dialogOpen, setDialogOpen] = useState(false);
      return <AutoCompleteWithDialog dialogTitle={'New ' + kind} dialogOpen={dialogOpen} setDialogOpen={setDialogOpen}
         autoCompleteProps={{autoCompleteLabel: kind, autoCompleteOptionsList: [record], optionLabelProperty: 'name', valueTestProperty: 'id',
            addedOptionLabel: 'Add New ' + kind, selectedOption: record, handleAutocompleteChange: change, onSearch: search}}/>;
   }
   render(<Picker/>);
   const picker = screen.getByRole('combobox', {name: kind});
   fireEvent.change(picker, { target: { value: 'Add New' } });
   const add = await screen.findByRole('option', {name: 'Add New ' + kind});
   expect(search).toHaveBeenLastCalledWith('Add New');
   if (method === 'keyboard') {
      fireEvent.keyDown(picker, { key: 'ArrowDown' });
      fireEvent.keyDown(picker, { key: 'Enter' });
   } else {
      fireEvent.click(add);
   }
   expect(screen.getByRole('dialog')).toHaveTextContent('New ' + kind);
   expect(change).not.toHaveBeenCalled();
   expect(picker).toHaveValue(record.name);
   expect(search).toHaveBeenLastCalledWith('');
});

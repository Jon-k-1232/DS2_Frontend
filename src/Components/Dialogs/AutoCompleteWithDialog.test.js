import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AutoCompleteWithDialog from './AutoCompleteWithDialog';
import FormActions from '../Design/FormActions';

const pickerProps = { autoCompleteLabel: 'Job', autoCompleteOptionsList: [], optionLabelProperty: 'name', valueTestProperty: 'id', addedOptionLabel: 'Add New Job', selectedOption: null, handleAutocompleteChange: () => {} };
const dialogButtons = dialog => within(dialog).getAllByRole('button').map(button => button.textContent);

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

describe('the inner create dialog', () => {
   function Picker({ children }) {
      const [dialogOpen, setDialogOpen] = useState(true);
      return <AutoCompleteWithDialog dialogTitle='Add job' dialogOpen={dialogOpen} setDialogOpen={setDialogOpen} autoCompleteProps={pickerProps}>{children}</AutoCompleteWithDialog>;
   }
   // cloneElement hands the form an onSuccess prop, so the form is wrapped in a component.
   const JobForm = ({ save }) => <form onSubmit={save}><label>Name<input /></label><FormActions primaryLabel='Save job' /></form>;
   const Plain = () => <p>Plain form</p>;

   it('shows a registered FormActions once, Cancel then Save, in its DialogActions; Save submits and Cancel closes', async () => {
      const save = jest.fn(event => event.preventDefault());
      render(<Picker><JobForm save={save} /></Picker>);
      const dialog = await screen.findByRole('dialog', { name: 'Add job' });
      expect(dialogButtons(dialog)).toEqual(['Cancel', 'Save job']);
      const actions = dialog.querySelector('.MuiDialogActions-root');
      expect(within(actions).getAllByRole('button').map(button => button.textContent)).toEqual(['Cancel', 'Save job']);
      expect(dialog.querySelector('.MuiDialogContent-root').querySelectorAll('button')).toHaveLength(0);

      const saveButton = within(actions).getByRole('button', { name: 'Save job' });
      expect(saveButton.form).toBe(dialog.querySelector('form'));
      fireEvent.click(saveButton);
      expect(save).toHaveBeenCalledTimes(1);

      fireEvent.click(within(actions).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add job' })).not.toBeInTheDocument());
   });

   it('keeps its own Cancel row for a form without FormActions', async () => {
      render(<Picker><Plain /></Picker>);
      const dialog = await screen.findByRole('dialog', { name: 'Add job' });
      expect(dialogButtons(dialog)).toEqual(['Cancel']);
      expect(within(dialog).getByRole('button', { name: 'Cancel' }).closest('.MuiDialogActions-root')).not.toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add job' })).not.toBeInTheDocument());
   });
});

describe('the picker input', () => {
   const inputRoot = () => screen.getByRole('combobox', { name: 'Job' }).closest('.MuiInputBase-root');
   const mount = (extra, direct = {}) => render(<AutoCompleteWithDialog dialogTitle='Add job' dialogOpen={false} setDialogOpen={() => {}} autoCompleteProps={{ ...pickerProps, helperText: 'Choose a client first', ...extra }} {...direct} />);

   it('is outlined and small by default, with its label and helper text', () => {
      mount();
      expect(inputRoot()).toHaveClass('MuiOutlinedInput-root', 'MuiInputBase-sizeSmall');
      expect(inputRoot()).not.toHaveClass('MuiInput-underline');
      expect(screen.getByRole('combobox', { name: 'Job' })).toHaveAccessibleDescription('Choose a client first');
   });

   it('uses an explicit variant', () => {
      mount({ variant: 'standard' });
      expect(inputRoot()).toHaveClass('MuiInput-root');
      expect(inputRoot()).not.toHaveClass('MuiOutlinedInput-root');
   });

   it('uses a variant and size passed directly to the component', () => {
      mount({}, { variant: 'standard', size: 'medium' });
      expect(inputRoot()).toHaveClass('MuiInput-root');
      expect(inputRoot()).not.toHaveClass('MuiOutlinedInput-root');
      expect(inputRoot()).not.toHaveClass('MuiInputBase-sizeSmall');
   });

   it('prefers the direct props over the nested ones', () => {
      mount({ variant: 'outlined', size: 'small' }, { variant: 'standard', size: 'medium' });
      expect(inputRoot()).toHaveClass('MuiInput-root');
      expect(inputRoot()).not.toHaveClass('MuiOutlinedInput-root');
      expect(inputRoot()).not.toHaveClass('MuiInputBase-sizeSmall');
   });
});

import { useEffect, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataGrid } from '@mui/x-data-grid';
import CustomToolbar from './CustomToolbar';
import FormActions from '../Design/FormActions';
import { moneyColumn } from '../Design/gridFormatters';

const renderGrid = component =>
   render(
      <DataGrid
         autoHeight
         rows={[{ id: 1, name: 'Row one' }]}
         columns={[{ field: 'name', headerName: 'Name' }]}
         components={{ Toolbar: CustomToolbar }}
         componentsProps={{
            toolbar: {
               showGridTools: false,
               arrayOfButtons: [{ tooltipText: 'Add thing', dialogTitle: 'Add thing', icon: () => null, component }]
            }
         }}
      />
   );

const openAddDialog = () => {
   fireEvent.click(screen.getByRole('button', { name: 'Add thing' }));
   return screen.getByRole('dialog', { name: 'Add thing' });
};
const dialogButtons = dialog => within(dialog).getAllByRole('button').map(button => button.textContent);

it('renders the add button as the grid\'s contained primary action', () => {
   renderGrid(() => <p>Plain form</p>);
   const add = screen.getByRole('button', { name: 'Add thing' });
   expect(add).toHaveClass('MuiButton-contained');
   expect(add).toHaveClass('MuiButton-sizeSmall');
});

it('keeps the legacy Cancel row for a form without FormActions', async () => {
   renderGrid(() => <p>Plain form</p>);
   const dialog = openAddDialog();
   expect(within(dialog).getByText('Plain form')).toBeInTheDocument();
   expect(dialogButtons(dialog)).toEqual(['Cancel']);
   const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
   expect(cancel.closest('.MuiDialogActions-root')).not.toBeNull();
   expect(cancel).toHaveClass('MuiButton-text');
   fireEvent.click(cancel);
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('drops the legacy Cancel row while a FormActions is mounted, and FormActions closes the dialog', async () => {
   renderGrid(() => <FormActions primaryLabel='Save thing' />);
   const dialog = openAddDialog();
   expect(dialogButtons(dialog)).toEqual(['Cancel', 'Save thing']);
   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('shows the buttons once, only in DialogActions, and mounts a stateful extra once', () => {
   const save = jest.fn(event => event.preventDefault());
   const mounts = jest.fn();
   const Extra = () => {
      const [count] = useState(0);
      useEffect(() => { mounts(); }, []);
      return <span>Extra {count}</span>;
   };
   renderGrid(() => (
      <form onSubmit={save}><FormActions primaryLabel='Save thing' extra={<Extra />} /></form>
   ));
   const dialog = openAddDialog();
   expect(dialogButtons(dialog)).toEqual(['Cancel', 'Save thing']);
   const actions = dialog.querySelector('.MuiDialogActions-root');
   expect(within(actions).getAllByRole('button')).toHaveLength(2);
   expect(dialog.querySelector('.MuiDialogContent-root').querySelectorAll('button')).toHaveLength(0);
   expect(within(dialog).getAllByText('Extra 0')).toHaveLength(1);
   expect(mounts).toHaveBeenCalledTimes(1);

   fireEvent.click(within(dialog).getByRole('button', { name: 'Save thing' }));
   expect(save).toHaveBeenCalledTimes(1);
   expect(mounts).toHaveBeenCalledTimes(1);
});

it('renders a registered FormActions in DialogActions, outside the scrolling content, and still submits the form', () => {
   const save = jest.fn(event => event.preventDefault());
   renderGrid(() => (
      <form onSubmit={save}>
         <label>Thing name<input /></label>
         <FormActions primaryLabel='Save thing' />
      </form>
   ));
   const dialog = openAddDialog();
   const form = dialog.querySelector('form');
   const saveButton = within(dialog).getByRole('button', { name: 'Save thing' });
   for (const button of [saveButton, within(dialog).getByRole('button', { name: 'Cancel' })]) {
      expect(button.closest('.MuiDialogActions-root')).not.toBeNull();
      expect(button.closest('.MuiDialogContent-root')).toBeNull();
   }
   expect(form).toContainElement(within(dialog).getByLabelText('Thing name'));
   expect(form).not.toContainElement(saveButton);
   expect(saveButton.form).toBe(form);

   fireEvent.click(saveButton);
   expect(save).toHaveBeenCalledTimes(1);
});

it('exports only visible selected rows, printing currency and downloading the raw amount', async () => {
   const rows = [
      { id: 1, name: 'Hidden', amount: 50 },
      { id: 2, name: 'Match one', amount: '1234.50' },
      { id: 3, name: 'Match two', amount: 90 }
   ];
   const columns = [{ field: 'name', headerName: 'Name' }, moneyColumn({ field: 'amount', headerName: 'Amount' })];
   const grid = (selection, term) => (
      <DataGrid autoHeight disableVirtualization checkboxSelection rows={rows} columns={columns}
         rowSelectionModel={selection} filterModel={{ items: [{ field: 'name', operator: 'contains', value: term }] }}
         slots={{ toolbar: CustomToolbar }} />
   );
   const view = render(grid([1, 2], 'two'));
   const exportButton = () => screen.getByRole('button', { name: 'Export' });
   expect(screen.getByText('Match two')).toBeVisible();
   expect(exportButton()).toBeDisabled();
   view.rerender(grid([], 'two'));
   expect(exportButton()).toBeEnabled();
   view.rerender(grid([1, 2], 'Match'));

   const createUrl = window.URL.createObjectURL;
   const revokeUrl = window.URL.revokeObjectURL;
   window.URL.createObjectURL = jest.fn(() => 'blob:export');
   window.URL.revokeObjectURL = jest.fn();
   const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   const remove = document.body.removeChild.bind(document.body);
   const printed = [];
   const removeSpy = jest.spyOn(document.body, 'removeChild').mockImplementation(node => {
      if (node.tagName === 'IFRAME') {
         printed.push(within(node.contentDocument.body).queryAllByRole('cell').map(cell => cell.textContent));
      }
      return remove(node);
   });
   try {
      fireEvent.click(exportButton());
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
      const csv = await new Promise(resolve => {
         const reader = new FileReader();
         reader.onload = () => resolve(reader.result);
         reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
      });
      expect(csv.split('\r\n')).toEqual(['Name,Amount', 'Match one,1234.50']);

      fireEvent.click(exportButton());
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Print' }));
      await waitFor(() => expect(printed).toEqual([['Match one', '$1,234.50']]));
   } finally {
      removeSpy.mockRestore();
      click.mockRestore();
      window.URL.createObjectURL = createUrl;
      window.URL.revokeObjectURL = revokeUrl;
   }
});

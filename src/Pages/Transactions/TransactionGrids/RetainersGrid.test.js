import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../../App';
import RetainersGrid from './RetainersGrid';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../TransactionForms/AddTransaction/Retainer', () => {
   const FormActions = require('../../../Components/Design/FormActions').default;
   return ({ onSaved }) => <FormActions primaryLabel='Save retainer' primaryType='button' onPrimary={() => onSaved('Deposit saved.')} />;
});
// Stands in for the business picker: one button that chooses another business.
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ onChange }) => <button onClick={() => onChange(9)}>Choose business</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const retainer = (id, parent = null) => ({
   retainer_id: id, parent_retainer_id: parent, customer_id: 3, customer_name: 'Retainer client',
   display_name: 'Deposit', current_amount: -25, note: `Note ${id}`
});
const serve = activeRetainers =>
   axios.get.mockResolvedValue({ data: { status: 200, accountRetainersList: { activeRetainerData: { activeRetainers, pagination: { totalItems: activeRetainers.length } } } } });

function Destination() {
   return <div data-testid='destination'>{useLocation().pathname}</div>;
}
const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Routes>
               <Route path='/' element={<RetainersGrid customerData={{}} setCustomerData={() => {}} />} />
               <Route path='*' element={<Destination />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
const rowIds = () => screen.getAllByRole('row').map(row => row.getAttribute('data-id')).filter(Boolean);
const rowOf = id => within(screen.getAllByRole('row').find(row => row.getAttribute('data-id') === String(id)));

beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('the page is headed, and both amounts are right-aligned dollars explained as funds held', async () => {
   serve([{ ...retainer(10), starting_amount: '-2000', current_amount: '-1234.56' }]);
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Retainers and deposits' })).toBeInTheDocument();
   const current = await screen.findByRole('cell', { name: '$1,234.56' });
   const starting = screen.getByRole('cell', { name: '$2,000.00' });
   for (const cell of [current, starting]) expect(cell).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');

   const heading = screen.getByRole('columnheader', { name: /Balance as of this record/ });
   fireEvent.mouseOver(within(heading).getByText('Balance as of this record'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Funds held for the client as of this record.'
   );
   fireEvent.mouseLeave(within(heading).getByText('Balance as of this record'));
   await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());

   const first = screen.getByRole('columnheader', { name: /Deposit amount/ });
   fireEvent.mouseOver(within(first).getByText('Deposit amount'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('original deposit received from the client');
});

test('the one business picker sits in the page header, and choosing a business reads the list for it', async () => {
   serve([retainer(10)]);
   mount();
   await screen.findByText('Note 10');
   // `getByRole` fails if a second picker is left anywhere on the page.
   const picker = screen.getByRole('button', { name: 'Choose business' });
   // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
   expect(screen.getByRole('heading', { level: 1, name: 'Retainers and deposits' }).parentElement.parentElement).toContainElement(picker);
   // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
   expect(document.querySelector('.MuiDataGrid-toolbarContainer')).not.toContainElement(picker);
   fireEvent.click(picker);
   await waitFor(() => expect(axios.get.mock.calls.at(-1)[1].params).toMatchObject({ page: 1, entityId: 9 }));
   expect(axios.get).toHaveBeenCalledTimes(2);
});

test.each(['starting_amount', 'current_amount'])('the %s column filter matches part of the stored amount', async field => {
   serve([{ ...retainer(10), starting_amount: '-1234.56', current_amount: '-1234.56' }, { ...retainer(20), starting_amount: '-25.00', current_amount: '-25.00' }]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: field } });
   expect(screen.getByRole('combobox', { name: /^Operators?$/ })).toHaveValue('contains');
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '1234' } });
   await waitFor(() => expect(rowIds()).toEqual(['10']));
});

test('a parent retainer expands to its history on the page, newest first, and collapses again', async () => {
   serve([retainer(11, 10), retainer(10), retainer(20), retainer(12, 10)]);
   mount();
   await screen.findByText('Note 10');
   expect(rowIds()).toEqual(['10', '20']);
   expect(screen.getAllByRole('button', { name: 'Expand row' })).toHaveLength(1);

   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '12', '11', '20']));
   expect(screen.queryByTestId('destination')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Collapse row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));
   expect(axios.get).toHaveBeenCalledTimes(1);
});

test('the history expander points down when collapsed and up when expanded', async () => {
   serve([retainer(10), retainer(11, 10)]);
   mount();
   await screen.findByText('Note 10');
   const expander = screen.getByRole('button', { name: 'Expand row' });
   expect(within(expander).getByTestId('ExpandMoreIcon')).toBeInTheDocument();
   fireEvent.click(expander);
   expect(within(await screen.findByRole('button', { name: 'Collapse row' })).getByTestId('ExpandLessIcon')).toBeInTheDocument();
});

test('a negative amount shows as money', async () => {
   serve([retainer(10)]);
   mount();
   await screen.findByText('Note 10');
   expect(screen.getByRole('cell', { name: '$25.00' })).toBeInTheDocument();
});

test('a history row of a history row is listed under the top retainer', async () => {
   serve([retainer(10), retainer(11, 10), retainer(12, 11)]);
   mount();
   await screen.findByText('Note 10');
   expect(rowIds()).toEqual(['10']);
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '12', '11']));
});

test('a history row whose parent is on another page stays listed and opens its own details', async () => {
   serve([retainer(11, 10)]);
   mount();
   await screen.findByText('Note 11');
   expect(screen.queryByRole('button', { name: 'Expand row' })).not.toBeInTheDocument();
   fireEvent.click(screen.getByText('Note 11'));
   expect(screen.getByTestId('destination')).toHaveTextContent('/payments/retainers/11/view');
});

test('a column filter finds a history row that is collapsed, and clearing it collapses again', async () => {
   serve([retainer(10), retainer(11, 10), retainer(20)]);
   mount();
   await screen.findByText('Note 10');
   expect(rowIds()).toEqual(['10', '20']);
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'note' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'Note 11' } });
   await waitFor(() => expect(rowIds()).toEqual(['11']));
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '' } });
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));
});

test.each([
   ['an expanded', 'Note 1', ['10', '11'], 'Collapse row'],
   ['a collapsed', 'Note 2', ['20', '21'], 'Expand row']
])('a filter matching %s parent and its history disables its expander as expanded, and clearing restores it', async (_, value, matches, restored) => {
   serve([retainer(10), retainer(11, 10), retainer(20), retainer(21, 20)]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(rowOf(10).getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '11', '20']));
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'note' } });
   const filterBy = text => fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: text } });
   const parent = matches[0];

   filterBy(value);
   await waitFor(() => expect(rowIds()).toEqual(matches));
   await waitFor(() => expect(rowOf(parent).getByRole('button', { name: 'Collapse row' })).toBeDisabled());
   expect(rowOf(parent).getByRole('button', { name: 'Collapse row' })).toHaveAttribute('aria-expanded', 'true');

   filterBy('');
   await waitFor(() => expect(rowIds()).toEqual(['10', '11', '20']));
   await waitFor(() => expect(rowOf(parent).getByRole('button', { name: restored })).toBeEnabled());

   filterBy(value);
   await waitFor(() => expect(rowIds()).toEqual(matches));
   await waitFor(() => expect(rowOf(parent).getByRole('button', { name: 'Collapse row' })).toBeDisabled());
   // A browser sends a click on a disabled button to its wrapper.
   // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
   fireEvent.click(rowOf(parent).getByRole('button', { name: 'Collapse row' }).parentElement);
   expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
   expect(rowIds()).toEqual(matches);
});

test('a filter with no value to enter lists every history row and locks the expanders', async () => {
   serve([retainer(10), retainer(11, 10), retainer(20), retainer(21, 20)]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'note' } });
   fireEvent.change(screen.getByRole('combobox', { name: /^Operators?$/ }), { target: { value: 'isNotEmpty' } });
   await waitFor(() => expect(rowIds()).toEqual(['10', '11', '20', '21']));
   for (const id of [10, 20]) expect(rowOf(id).getByRole('button', { name: 'Collapse row' })).toBeDisabled();
});

test('removing the last "is any of" value restores what was expanded before', async () => {
   serve([retainer(10), retainer(11, 10), retainer(20), retainer(21, 20)]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(rowOf(10).getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '11', '20']));
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'note' } });
   fireEvent.change(screen.getByRole('combobox', { name: /^Operators?$/ }), { target: { value: 'isAnyOf' } });
   const input = screen.getByPlaceholderText('Filter value');
   fireEvent.change(input, { target: { value: 'Note 20' } });
   fireEvent.keyDown(input, { key: 'Enter' });
   await waitFor(() => expect(rowIds()).toEqual(['20']));
   await waitFor(() => expect(rowOf(20).getByRole('button', { name: 'Collapse row' })).toBeDisabled());

   // Backspace in the empty input removes the last value.
   fireEvent.keyDown(input, { key: 'Backspace' });
   await waitFor(() => expect(rowIds()).toEqual(['10', '11', '20']));
   await waitFor(() => expect(rowOf(10).getByRole('button', { name: 'Collapse row' })).toBeEnabled());
   expect(rowOf(20).getByRole('button', { name: 'Expand row' })).toBeEnabled();
});

test('no retainer column is sortable and no sort param is ever sent', async () => {
   // The flags make the grid add its Statement status and Duplicate review columns.
   const flagged = { ...retainer(10), sent_locked: true, locked_invoice_number: 'INV-10', possible_duplicate: true, duplicate_ids: [8] };
   serve([flagged, retainer(20)]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: 'Retainer ID' });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   fireEvent.keyDown(toggle, { key: 'Escape' });
   const headers = screen.getAllByRole('columnheader');
   expect(headers.map(cell => cell.getAttribute('data-field'))).toEqual(
      expect.arrayContaining(['sent_lock_status', 'possible_duplicate', 'customer_name', 'current_amount', 'retainer_id', 'note'])
   );
   for (const cell of headers) {
      expect(cell).not.toHaveClass('MuiDataGrid-columnHeader--sortable');
      fireEvent.click(cell);
   }
   // A sorted read would start on the next timer tick.
   await act(() => new Promise(resolve => setTimeout(resolve, 20)));
   expect(axios.get).toHaveBeenCalledTimes(1);
   expect(axios.get.mock.calls[0][1].params).not.toHaveProperty('sort');
});

// Saves the file "Export this page" produces and returns its text.
const exportPage = async () => {
   window.URL.createObjectURL = jest.fn(() => 'blob:retainers');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Export this page' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1));
   return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
   });
};

test('Export this page includes collapsed history rows, and the page stays collapsed', async () => {
   serve([retainer(10), retainer(11, 10), retainer(20)]);
   mount();
   await screen.findByText('Note 10');
   const csv = await exportPage();
   expect(csv.split('\r\n')[0]).toMatch(/,Retainer ID,Parent retainer ID,Client ID$/);
   expect(csv.split('\r\n').find(line => line.includes('Note 11'))).toMatch(/,11,10,3$/);
   for (const id of [10, 11, 20]) expect(csv).toContain(`Note ${id}`);
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));
});

test('a selected history row is still the one exported after its parent collapses', async () => {
   serve([retainer(10), retainer(11, 10), retainer(20)]);
   mount();
   await screen.findByText('Note 10');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await screen.findByText('Note 11');
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[1]);
   await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Unselect row' })).toBeChecked());
   fireEvent.click(screen.getByRole('button', { name: 'Collapse row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));

   const csv = await exportPage();
   expect(csv).toContain('Note 11');
   expect(csv).not.toContain('Note 10');
   expect(csv).not.toContain('Note 20');
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));
});

test('checkboxes select without opening the retainer, and a selection survives collapsing', async () => {
   serve([retainer(10), retainer(11, 10)]);
   mount();
   await screen.findByText('Note 10');
   expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await screen.findByText('Note 11');
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[1]);
   await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Unselect row' })).toBeChecked());
   expect(screen.queryByTestId('destination')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Collapse row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10']));
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowOf(11).getByRole('checkbox', { name: 'Unselect row' })).toBeChecked());

   fireEvent.click(screen.getByText('Note 10'));
   expect(screen.getByTestId('destination')).toHaveTextContent('/payments/retainers/10/view');
});

test.each([false, true])('saving closes Add retainer and shows success, including when Cancel is clicked during exit: %s', async cancelDuringExit => {
   serve([retainer(10)]);
   mount();
   fireEvent.click(await screen.findByRole('button', { name: 'Add retainer' }));
   const dialog = await screen.findByRole('dialog', { name: 'Add retainer' });
   // eslint-disable-next-line testing-library/no-node-access -- Verify label clearance on the scrolling element.
   expect(getComputedStyle(dialog.querySelector('.MuiDialogContent-root')).paddingTop).toBe('16px');
   fireEvent.click(within(dialog).getByRole('button', { name: 'Save retainer' }));
   if (cancelDuringExit) fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
   expect(screen.getByRole('alert')).toHaveTextContent('Deposit saved.');
});

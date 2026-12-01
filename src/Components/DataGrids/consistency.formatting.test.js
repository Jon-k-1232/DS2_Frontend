import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DataGrid from './DataGrid';
import { toCsv } from './exportCsv';
import gridRowFilter from './gridRowFilter';
import { presentationColumns } from './presentationColumns';

// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});
beforeEach(() => {
   window.URL.createObjectURL = jest.fn(() => 'blob:consistency');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const mount = (rows, fields) => render(<MemoryRouter><DataGrid tableData={{ rows, columns: fields.map(field => ({ field })) }} /></MemoryRouter>);
const rowIds = () => [...document.querySelectorAll('[role="row"][data-id]')].map(row => row.getAttribute('data-id'));
const texts = field => [...document.querySelectorAll(`.MuiDataGrid-cell[data-field="${field}"]`)].map(cell => cell.textContent);
const filterColumn = async (field, value) => {
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: field } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value } });
};
const downloadedCsv = async () => {
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalled());
   return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(window.URL.createObjectURL.mock.calls.at(-1)[0]);
   });
};
const csvRows = csv => csv.trim().split(/\r?\n/).slice(1);

const amounts = [{ id: 1, total_amount_due: 1000 }, { id: 2, total_amount_due: '99' }, { id: 3, total_amount_due: '1234.56' }, { id: 4, total_amount_due: -75.5 }];

test('a contains filter on an amount finds the stored digits of a formatted value', async () => {
   mount(amounts, ['total_amount_due']);
   expect(await screen.findByRole('cell', { name: '$1,234.56' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '-$75.50' })).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   await filterColumn('total_amount_due', '1234');
   await waitFor(() => expect(rowIds()).toEqual(['3']));
});

test('amounts sort as numbers', async () => {
   mount(amounts, ['total_amount_due']);
   fireEvent.click(await screen.findByRole('columnheader', { name: /Total amount due/ }));
   await waitFor(() => expect(texts('total_amount_due')).toEqual(['-$75.50', '$99.00', '$1,000.00', '$1,234.56']));
});

test('both exports hold the stored amounts and quantities', async () => {
   const rows = [
      { id: 1, total_amount_due: 75.5, quantity: '0.1667' },
      { id: 2, total_amount_due: '-1234.56', quantity: 1.5 },
      { id: 3, total_amount_due: 0, quantity: null },
      { id: 4, total_amount_due: '-100.10', quantity: '-0.50' }
   ];
   const fields = ['total_amount_due', 'quantity'];
   mount(rows, fields);
   expect(await screen.findByRole('cell', { name: '$75.50' })).toBeInTheDocument();
   expect(texts('quantity')).toEqual(['0.1667', '1.50', '—', '-0.50']);
   const expected = ['75.5,0.1667', '-1234.56,1.5', '0,', '-100.10,-0.50'];
   expect(csvRows(await downloadedCsv())).toEqual(expected);
   expect(csvRows(toCsv(presentationColumns(fields.map(field => ({ field }))), rows, line => line.id))).toEqual(expected);
});

test('both exports still neutralise text in an amount column that is not a number', async () => {
   const rows = [{ id: 1, total_amount_due: '=1+1' }, { id: 2, total_amount_due: '-1+1' }];
   mount(rows, ['total_amount_due']);
   await screen.findByRole('columnheader', { name: /Total amount due/ });
   const expected = ["'=1+1", "'-1+1"];
   expect(csvRows(await downloadedCsv())).toEqual(expected);
   expect(csvRows(toCsv(presentationColumns([{ field: 'total_amount_due' }]), rows, line => line.id))).toEqual(expected);
});

test('a quantity filters by its stored digits', async () => {
   mount([{ id: 1, quantity: '0.1667' }, { id: 2, quantity: 1.5 }], ['quantity']);
   await screen.findByRole('cell', { name: '0.1667' });
   await filterColumn('quantity', '.1667');
   await waitFor(() => expect(rowIds()).toEqual(['1']));
});

// Mid-month, midday times keep the month the same in every time zone.
const dates = [
   { id: 1, invoice_date: '2026-09-15T00:00:00.000Z', created_at: '2026-09-15T19:30:00' },
   { id: 2, invoice_date: '2026-10-15T00:00:00.000Z', created_at: '2026-10-15T09:15:00' }
];

test.each(['invoice_date', 'created_at'].flatMap(field => ['September', 'Sep', 'Sep 15, 2026'].map(term => [field, term])))(
   'the %s filter matches "%s"',
   async (field, term) => {
      mount(dates, ['invoice_date', 'created_at']);
      await screen.findByRole('columnheader', { name: /Invoice date/ });
      await filterColumn(field, term);
      await waitFor(() => expect(rowIds()).toEqual(['1']));
   }
);

test('a creation time filters by its full local time, on screen and for rows the grid does not hold', async () => {
   mount(dates, ['created_at']);
   await screen.findByRole('columnheader', { name: /Created at/ });
   await filterColumn('created_at', '07:30 PM');
   await waitFor(() => expect(rowIds()).toEqual(['1']));
   // "Export all matching" applies the same column operators through gridRowFilter.
   const [column] = presentationColumns([{ field: 'created_at' }]);
   const apiRef = { current: { state: { filter: { filterModel: { items: [{ field: 'created_at', operator: 'contains', value: '07:30 PM' }] } } }, getColumn: () => column } };
   const matches = gridRowFilter(apiRef);
   expect(dates.filter(row => matches(row, row.id)).map(row => row.id)).toEqual([1]);
});

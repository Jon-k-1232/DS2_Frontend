import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { getGridNumericOperators } from '@mui/x-data-grid';
import DataGrid from './DataGrid';
import getDynamicColumnWidths from './DynamicColumnSizing';
import ExpandableGrid from './ExpandableGrid';
import PaginationGrid from './PaginationGrid';
import { toCsv } from './exportCsv';
import gridHeight from './gridHeight';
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

const shown = (field, value) => presentationColumns([{ field }])[0].valueFormatter({ value });
const cellOf = (field, value) => presentationColumns([{ field }])[0].renderCell({ value, tabIndex: -1 });

test.each([
   'invoice_total', 'total_amount_due', 'beginning_balance', 'remaining_balance_on_invoice', 'total_transaction', 'unit_cost', 'total_charges',
   'total_payments', 'total_write_offs', 'total_retainers', 'starting_amount', 'current_amount', 'writeoff_amount', 'payment_amount',
   'book_rate', 'billing_rate', 'cost_rate', 'recurring_bill_amount', 'labor_cost'
])('%s is a right-aligned money column', field => {
   const [column] = presentationColumns([{ field }]);
   expect(column).toMatchObject({ type: 'number', align: 'right', headerAlign: 'right' });
   expect(cellOf(field, '1234.5')).toBe('$1,234.50');
   expect(shown(field, '1234.5')).toBe('1234.5');
   expect(cellOf(field, null)).toBe('—');
   expect(shown(field, null)).toBe('');
});

test('quantity shows as hours, keeping a billing increment, and is filed as stored', () => {
   expect(cellOf('quantity', 1.5)).toBe('1.50');
   expect(cellOf('quantity', '0.1667')).toBe('0.1667');
   expect(shown('quantity', '0.1667')).toBe('0.1667');
});

test.each(['writeoff_amount', 'total_write_offs', 'starting_amount', 'current_amount', 'total_retainers'])(
   '%s displays, sorts and searches by magnitude and exports the signed decimal', field => {
      const [column] = presentationColumns([{ field }]);
      const row = { id: 1, [field]: '-125.00' };
      const value = column.valueGetter ? column.valueGetter({ row, value: row[field] }) : row[field];
      expect(column.renderCell({ value })).toBe('$125.00');
      expect(toCsv([column], [row], r => r.id).split('\r\n')[1]).toBe('-125.00');
      expect(column.sortComparator(value, '-99.00')).toBeGreaterThan(0);
      expect(column.sortComparator(value, 125)).toBe(0);
      expect(column.getApplyQuickFilterFn('$125.00')({ value })).toBe(true);
      expect(column.getApplyQuickFilterFn('-125')({ value })).toBe(false);
   }
);

test.each([
   ['>', '1000', true],
   ['<', '1000', false],
   ['=', '1250', true],
   ['=', '-1250', false],
   ['isAnyOf', ['10', '1250'], true],
   ['equals', '1250.00', true],
   ['contains', '-', false]
])('the signed amount export filter "%s %s" compares the magnitude', (operator, value, expected) => {
   const field = 'writeoff_amount';
   const [column] = presentationColumns([{ field }]);
   const apiRef = { current: { state: { filter: { filterModel: { items: [{ field, operator, value }] } } }, getColumn: () => column } };
   expect(gridRowFilter(apiRef)({ [field]: '-1250.00' }, 1)).toBe(expected);
});

// eslint-disable-next-line testing-library/no-node-access -- The formatter returns React elements here.
const timestampText = (field, value) => cellOf(field, value).props.children.props.children;

test.each(['created_at', 'updated_at', 'completed_date'])('%s shows as a short date with a tooltip', field => {
   expect(timestampText(field, '2026-05-22T12:00:00')).toBe('May 22, 2026');
   expect(shown(field, null)).toBe('');
});

test.each(['created_at', 'updated_at'])('%s is filed with its time', field => {
   expect(shown(field, '2026-05-22T12:00:00')).toBe('May 22, 2026 12:00 PM');
});

test.each(['invoice_date', 'due_date', 'date', 'as_of', 'period_end'])('the DATE field %s shows and files only its day, without a tooltip', field => {
   for (const value of ['2026-05-22', '2026-05-22T00:00:00.000Z', '2026-05-22T15:05:00.000Z']) {
      expect(cellOf(field, value)).toBe('May 22, 2026');
      expect(shown(field, value)).toBe('May 22, 2026');
   }
   expect(cellOf(field, null)).toBe('—');
   expect(shown(field, null)).toBe('');
});

test('names, running counts and ID columns are not formatted', () => {
   const columns = presentationColumns(['display_name', 'trackers_to_date', 'transaction_count', 'customer_id', 'retainer_id'].map(field => ({ field })));
   columns.forEach(column => {
      expect(column.valueFormatter).toBeUndefined();
      expect(column.renderCell).toBeUndefined();
   });
});

test('a column with its own formatter or cell keeps it', () => {
   const valueFormatter = () => 'own value';
   const renderCell = () => 'own cell';
   const [amount, date] = presentationColumns([{ field: 'payment_amount', valueFormatter }, { field: 'due_date', renderCell }]);
   expect(amount.valueFormatter).toBe(valueFormatter);
   expect(amount.type).toBeUndefined();
   expect(date.renderCell).toBe(renderCell);
   expect(date.valueFormatter).toBeUndefined();
});

test('a flag with its own formatter keeps its text for values but shows a dash for null', () => {
   const own = ({ value }) => (value ? 'Active' : 'Inactive');
   const [column] = presentationColumns([{ field: 'is_active', valueFormatter: own }]);
   expect(column.valueFormatter({ value: true })).toBe('Active');
   expect(column.valueFormatter({ value: false })).toBe('Inactive');
   expect(column.valueFormatter({ value: null })).toBe('—');
   expect(column.valueFormatter({ value: undefined })).toBe('—');
   const renderCell = () => 'custom control';
   expect(presentationColumns([{ field: 'is_active', renderCell, valueFormatter: own }])[0].renderCell).toBe(renderCell);
});

test('DataGrid shows and exports an unprefixed flag as Yes, No and a dash', () => {
   const rows = [{ id: 1, paid: true }, { id: 2, paid: false }, { id: 3, paid: null }];
   render(<MemoryRouter><DataGrid tableData={{ rows, columns: [{ field: 'paid' }] }} passedHeight={2000} /></MemoryRouter>);
   for (const text of ['Yes', 'No', '—']) expect(screen.getByRole('cell', { name: text })).toBeInTheDocument();
   expect(screen.queryByRole('cell', { name: /^(true|false)$/ })).not.toBeInTheDocument();
   const [column] = presentationColumns([{ field: 'paid' }], rows);
   expect([true, false, null].map(value => column.valueFormatter({ value }))).toEqual(['Yes', 'No', '—']);
});

test.each(['boolean', 'string'])('a %s-typed flag with a formatter shows that text for true and false and a dash for null, in the cell and the export', type => {
   const own = ({ value }) => (value ? 'Active' : 'Inactive');
   const rows = [{ id: 1, status: true }, { id: 2, status: false }, { id: 3, status: null }];
   render(<MemoryRouter><DataGrid tableData={{ rows, columns: [{ field: 'status', type, valueFormatter: own }] }} passedHeight={2000} /></MemoryRouter>);
   for (const text of ['Active', 'Inactive', '—']) expect(screen.getByRole('cell', { name: text })).toBeInTheDocument();
   // The grid toolbar has its own close icon; only the cells must not draw MUI's tick/cross.
   for (const cell of screen.getAllByRole('cell')) {
      expect(within(cell).queryByTestId('CheckIcon')).not.toBeInTheDocument();
      expect(within(cell).queryByTestId('CloseIcon')).not.toBeInTheDocument();
   }
   const [column] = presentationColumns([{ field: 'status', type, valueFormatter: own }], rows);
   expect([true, false, null].map(value => column.valueFormatter({ value }))).toEqual(['Active', 'Inactive', '—']);
});

test('a boolean-typed flag keeps a cell the caller supplies', () => {
   const renderCell = () => 'custom control';
   const [column] = presentationColumns([{ field: 'status', type: 'boolean', renderCell, valueFormatter: ({ value }) => (value ? 'Active' : 'Inactive') }]);
   expect(column.renderCell).toBe(renderCell);
});

const row = { id: 1, customer_id: 33, invoice_date: '2026-05-22T00:00:00.000Z', total_amount_due: '1234.5', quantity: 1.5 };
const columns = ['customer_id', 'invoice_date', 'total_amount_due', 'quantity'].map(field => ({ field }));

test.each([
   ['simple', <DataGrid tableData={{ rows: [row], columns }} />],
   ['expandable', <ExpandableGrid idField='id' parentColumnName='parent_id' tableData={{ treeGrid: { rows: [row], columns } }} />]
])('the %s grid formats money, dates and hours and offers its hidden ID in Columns', async (_, grid) => {
   render(<MemoryRouter>{grid}</MemoryRouter>);
   expect(await screen.findByRole('cell', { name: '$1,234.50' })).toBeInTheDocument();
   expect(screen.getByText('May 22, 2026')).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '1.50' })).toBeInTheDocument();
   expect(screen.queryByRole('cell', { name: '33' })).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: /client id|customer_id/i });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(screen.getByRole('cell', { name: '33' })).toBeInTheDocument();
});

test('an export keeps a negative amount as money and still neutralises typed formulas', () => {
   const csv = toCsv([{ field: 'amount', headerName: 'Amount', valueFormatter: () => '-$1,234.50' }, { field: 'note', headerName: 'Note' }],
      [{ id: 1, note: '=1+1' }], line => line.id);
   expect(csv).toBe('Amount,Note\r\n"-$1,234.50",\'=1+1');
});

test('plans billed on day 1 and day 31 show distinct days', async () => {
   const rows = [{ id: 1, bill_on_date: 1 }, { id: 2, bill_on_date: 31 }];
   render(<MemoryRouter><DataGrid tableData={{ rows, columns: [{ field: 'bill_on_date', headerName: 'Bill day' }] }} /></MemoryRouter>);
   expect(await screen.findByRole('cell', { name: '1' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '31' })).toBeInTheDocument();
   expect(screen.queryByText(/1970/)).not.toBeInTheDocument();
});

test.each(['34.5', '1,234'])('quick search finds an amount by the part "%s"', async term => {
   const rows = [{ id: 1, display_name: 'Alpha', total_amount_due: '1234.50' }, { id: 2, display_name: 'Beta', total_amount_due: 99 }];
   render(<MemoryRouter><DataGrid tableData={{ rows, columns: [{ field: 'display_name' }, { field: 'total_amount_due' }] }} /></MemoryRouter>);
   expect(await screen.findByText('Beta')).toBeInTheDocument();
   fireEvent.change(screen.getByRole('searchbox'), { target: { value: term } });
   await waitFor(() => expect(screen.queryByText('Beta')).not.toBeInTheDocument());
   expect(screen.getByText('Alpha')).toBeInTheDocument();
});

test('exports and printouts keep the times of two records created on one day', async () => {
   const rows = [{ id: 1, created_at: '2026-05-22T09:30:00' }, { id: 2, created_at: '2026-05-22T17:45:00' }];
   const columns = [{ field: 'created_at' }];
   window.URL.createObjectURL = jest.fn(() => 'blob:grid');
   window.URL.revokeObjectURL = jest.fn();
   const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   render(<MemoryRouter><DataGrid tableData={{ rows, columns }} /></MemoryRouter>);

   // On screen the two share the short day. A printout swaps in `data-print` (gridFormatters.css).
   const cells = await screen.findAllByText('May 22, 2026');
   expect(cells.map(cell => cell.getAttribute('data-print'))).toEqual(['May 22, 2026 9:30 AM', 'May 22, 2026 5:45 PM']);
   cells.forEach(cell => expect(cell).toHaveClass('ds2-date'));

   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalled());
   const thisPage = await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
   });
   // The same column definitions write "Export all matching".
   const allMatching = toCsv(presentationColumns(columns), rows, line => line.id);
   for (const csv of [thisPage, allMatching]) {
      expect(csv).toContain('May 22, 2026 09:30 AM');
      expect(csv).toContain('May 22, 2026 05:45 PM');
   }
   click.mockRestore();
});

test('column sizing measures raw values and never calls a formatter that needs the grid', () => {
   const needsGrid = { field: '__check__', headerName: 'Checkbox selection', valueFormatter: ({ api }) => api.getLocaleText('booleanCellTrueLabel') };
   expect(() => getDynamicColumnWidths([{ __check__: true }], [needsGrid])).not.toThrow();
});

const scrollerStyle = limit => ({ '& .MuiDataGrid-virtualScroller': { maxHeight: limit, overflowY: 'auto !important' } });

test.each([
   [undefined, 'clamp(240px, calc(100vh - 320px), 520px)'],
   [600, 440],
   // A short window must still leave room for rows.
   [250, 240],
   ['350px', 'calc(350px - 160px)']
])('a grid asked for height %s sizes to its rows, up to a limit', (passedHeight, limit) => {
   expect(gridHeight(passedHeight)).toEqual({ autoHeight: true, sx: scrollerStyle(limit) });
});

test('a grid asked for a percentage fills the box the page sized', () => {
   expect(gridHeight('100%')).toEqual({ autoHeight: false, sx: { height: '100%' } });
});

test('a full page of 100 rows is bounded, and filtering it to three leaves a content-sized grid', async () => {
   const rows = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, display_name: index < 3 ? `Match ${index + 1}` : `Other ${index + 1}` }));
   const tableData = { rows, columns: [{ field: 'display_name' }], totalCount: 100 };
   render(
      <MemoryRouter><PaginationGrid tableData={tableData} passedHeight={600} paginationModel={{ page: 0, pageSize: 100 }} onPaginationModelChange={() => {}} /></MemoryRouter>
   );
   // The grid has one column, so each row has exactly one cell.
   const shownRows = () => screen.queryAllByRole('cell');
   await screen.findByText('Other 100');
   expect(shownRows()).toHaveLength(100);
   // jsdom has no layout, so the height rules are checked rather than measured: the grid is content-sized, and
   // PaginationGrid writes the 440px scroller cap on the Box that encloses the grid, so look for it on the grid's ancestors.
   const expectBounded = () => {
      const grid = screen.getByRole('grid');
      expect(grid).toHaveClass('MuiDataGrid-autoHeight');
      const css = document.head.textContent;
      const capsScroller = name => new RegExp(`\\.${name} \\.MuiDataGrid-virtualScroller\\s*\\{[^}]*max-height:\\s*440px`).test(css);
      const enclosing = [];
      // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
      for (let node = grid.parentElement; node; node = node.parentElement) enclosing.push(node);
      expect(enclosing.some(node => [...node.classList].some(name => name.startsWith('css-') && capsScroller(name)))).toBe(true);
   };
   expectBounded();

   fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Match' } });
   await waitFor(() => expect(shownRows()).toHaveLength(3));
   expectBounded();
});

test('a column filter finds part of one amount, and still compares numbers', async () => {
   // Both rows hold "34", in different amount columns.
   const rows = [{ id: 1, display_name: 'Alpha', total_amount_due: '1234.50', payment_amount: 5 }, { id: 2, display_name: 'Beta', total_amount_due: 99, payment_amount: '34.00' }];
   const columns = ['display_name', 'total_amount_due', 'payment_amount'].map(field => ({ field }));
   render(<MemoryRouter><DataGrid tableData={{ rows, columns }} /></MemoryRouter>);
   await screen.findByText('Beta');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'total_amount_due' } });
   const operator = () => screen.getByRole('combobox', { name: /^Operators?$/ });
   const offered = within(operator()).getAllByRole('option').map(option => option.value);
   expect(offered).toEqual(expect.arrayContaining(['contains', 'equals', 'startsWith', 'endsWith', '=', '!=', '>', '<', 'isEmpty', 'isAnyOf']));
   expect(new Set(offered).size).toBe(offered.length);

   fireEvent.change(operator(), { target: { value: 'contains' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '34' } });
   await waitFor(() => expect(screen.queryByText('Beta')).not.toBeInTheDocument());
   expect(screen.getByText('Alpha')).toBeInTheDocument();

   fireEvent.change(operator(), { target: { value: '<' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '100' } });
   await waitFor(() => expect(screen.queryByText('Alpha')).not.toBeInTheDocument());
   expect(await screen.findByText('Beta')).toBeInTheDocument();
});

test.each([
   ['=', '250', [true, false]],
   ['!=', '250', [false, true]],
   ['isAnyOf', ['250'], [true, false]]
])('an export filter parses the typed value of "%s" as the column does', (operator, value, kept) => {
   const column = { field: 'count', type: 'number', valueParser: Number, filterOperators: getGridNumericOperators() };
   const apiRef = { current: { state: { filter: { filterModel: { items: [{ field: 'count', operator, value }] } } }, getColumn: () => column } };
   const matches = gridRowFilter(apiRef);
   expect([250, 99].map((count, id) => matches({ count }, id))).toEqual(kept);
});

const Where = () => <div data-testid='where'>{useLocation().pathname}</div>;
const openable = { id: 1, name: 'Fixture', created_at: '2026-05-22T15:05:00' };
const openableColumns = [{ field: 'name' }, { field: 'created_at' }, { field: 'action', renderCell: () => <button>Act</button> }];
const flatData = { rows: [openable], columns: openableColumns };
const treeData = { treeGrid: { rows: [openable], columns: openableColumns } };
const opens = { enableSingleRowClick: true, routeToPass: '/open' };

test.each([
   ['simple', <DataGrid {...opens} tableData={flatData} />],
   ['paged', <PaginationGrid {...opens} tableData={flatData} paginationModel={{ page: 0, pageSize: 10 }} />],
   ['expandable', <ExpandableGrid {...opens} idField='id' parentColumnName='parent_id' tableData={treeData} />]
])('in the %s grid, Enter on a focused date opens the record and a button keeps its own Enter', async (_, grid) => {
   render(
      <MemoryRouter>
         <Routes>
            <Route path='/' element={grid} />
            <Route path='/open' element={<Where />} />
         </Routes>
      </MemoryRouter>
   );
   fireEvent.keyDown(await screen.findByRole('button', { name: 'Act' }), { key: 'Enter' });
   expect(screen.queryByTestId('where')).not.toBeInTheDocument();

   const name = screen.getByRole('cell', { name: 'Fixture' });
   fireEvent.mouseUp(name);
   fireEvent.keyDown(name, { key: 'ArrowRight' });
   const date = screen.getByText('May 22, 2026');
   await waitFor(() => expect(date).toHaveFocus());
   expect(await screen.findByRole('tooltip')).toHaveTextContent('May 22, 2026 3:05 PM');
   fireEvent.keyDown(date, { key: 'Enter' });
   expect(screen.getByTestId('where')).toHaveTextContent('/open');
});

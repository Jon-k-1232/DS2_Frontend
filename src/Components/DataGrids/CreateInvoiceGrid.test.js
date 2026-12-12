import { render, screen, fireEvent, within, createEvent } from '@testing-library/react';
import CreateInvoiceGridTable from './CreateInvoiceGrid';

// Only the column-widths test turns this on: jsdom has no layout, so its last
// column (the note input) is otherwise not mounted. Every other test keeps the
// real, virtualized grid.
let mockRenderEveryColumn = false;
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} {...(mockRenderEveryColumn ? { disableVirtualization: true } : {})} /> };
});

// getDynamicColumnWidths measures text on a canvas 2D context, which jsdom
// doesn't implement — stub it the same way across every test in this file.
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const gridData = {
   columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }],
   rows: [
      { id: 0, customer_id: 10, display_name: 'Fresh customer', invoice_total: 100, billed_today: false },
      { id: 1, customer_id: 20, display_name: 'Already billed', invoice_total: 200, billed_today: true }
   ]
};

test('caps a full candidate list and shrinks to the three matching rows', () => {
   const rows = Array.from({ length: 20 }, (_, i) => ({
      customer_id: i + 1, display_name: i < 3 ? `Match ${i}` : `Other ${i}`, invoice_total: 100
   }));
   const { container } = render(<CreateInvoiceGridTable gridData={{ columns: gridData.columns, rows }} passedHeight={600} setSelectedRowsToInvoice={jest.fn()} />);
   const expectLayout = count => {
      expect(container.querySelectorAll('.MuiDataGrid-row')).toHaveLength(count);
      expect(container.querySelector('.MuiDataGrid-root')).toHaveClass('MuiDataGrid-autoHeight');
      expect(container.querySelector('.MuiDataGrid-virtualScroller')).toHaveStyle({ maxHeight: '440px' });
   };
   expectLayout(20);
   fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value: 'Match' } });
   expectLayout(3);
});

// E2 — CreateInvoiceGrid checked rows must always equal the customers actually
// submitted via setSelectedRowsToInvoice. Before the fix, the DataGrid's
// selection was uncontrolled (no rowSelectionModel), so the header "select
// all" checkbox could leave a billed-today row visibly checked even though
// the row-count-based guard silently dropped it from the submitted payload —
// and a header select-all over a SINGLE billed-today row bypassed the guard
// entirely (guard only fired when more than one id was added at once) and
// submitted it anyway.
describe('CreateInvoiceGrid — bulk selection excludes billed-today rows, individual selection does not', () => {
   const headerCheckbox = () => screen.getByRole('checkbox', { name: 'Select all visible debit or zero clients not billed today' });

   it('header select-all with one fresh and one billed-today row submits only the fresh one, and the UI shows the same', () => {
      const setSelectedRowsToInvoice = jest.fn();
      render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      fireEvent.click(headerCheckbox());

      // Payload: only the fresh customer.
      const lastPayload = setSelectedRowsToInvoice.mock.calls.at(-1)[0];
      expect(lastPayload.map(row => row.customer_id)).toEqual([10]);

      // UI: checked state agrees with the payload — the billed-today row's own
      // checkbox is NOT checked, the fresh row's is.
      expect(within(screen.getByRole('row', { name: /Fresh customer/ })).getByRole('checkbox', { name: 'Unselect row' })).toBeChecked();
      expect(within(screen.getByRole('row', { name: /Already billed/ })).getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();

      // The header itself reflects "all eligible rows selected", not "all rows".
      expect(headerCheckbox()).toBeChecked();
   });

   it('a single billed-today row does not get swept in by header select-all (header is disabled with nothing eligible)', () => {
      const setSelectedRowsToInvoice = jest.fn();
      const billedOnly = { ...gridData, rows: [gridData.rows[1]] };
      render(<CreateInvoiceGridTable gridData={billedOnly} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      const header = headerCheckbox();
      expect(header).toBeDisabled();

      fireEvent.click(header);

      const lastPayload = setSelectedRowsToInvoice.mock.calls.at(-1)[0];
      expect(lastPayload.map(row => row.customer_id)).toEqual([]);
      expect(within(screen.getByRole('row', { name: /Already billed/ })).getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();
   });

   it('individual selection of a billed-today row stays possible via its own row checkbox', () => {
      const setSelectedRowsToInvoice = jest.fn();
      render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      fireEvent.click(within(screen.getByRole('row', { name: /Already billed/ })).getByRole('checkbox', { name: 'Select row' }));

      const lastPayload = setSelectedRowsToInvoice.mock.calls.at(-1)[0];
      expect(lastPayload.map(row => row.customer_id)).toEqual([20]);
      expect(within(screen.getByRole('row', { name: /Already billed/ })).getByRole('checkbox', { name: 'Unselect row' })).toBeChecked();
      // Picking the one billed-today row individually is exactly one (of one)
      // eligible-excluded row selected — the bulk header must stay unchecked,
      // not read as "all done".
      expect(headerCheckbox()).not.toBeChecked();
   });
});

// R1 — the replacement header Checkbox must work from the keyboard (MUI's
// DataGrid cancels a bubbled Space to mean "page down", so this header must
// own Space itself with preventDefault/stopPropagation) and must expose a
// partial selection accessibly via aria-checked="mixed", not just a visual
// indeterminate icon.
describe('CreateInvoiceGrid — header checkbox keyboard operation and accessible mixed state', () => {
   // Two eligible (fresh) rows so "select all eligible" is a meaningful
   // plural, plus one billed-today row that must stay excluded either way.
   const multiRowGridData = {
      columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }],
      rows: [
         { customer_id: 10, display_name: 'Fresh Alpha', invoice_total: 100, billed_today: false },
         { customer_id: 11, display_name: 'Fresh Beta', invoice_total: 100, billed_today: false },
         { customer_id: 20, display_name: 'Billed', invoice_total: 100, billed_today: true }
      ]
   };
   const headerCheckbox = () => screen.getByRole('checkbox', { name: 'Select all visible debit or zero clients not billed today' });

   it('Space on the focused header checkbox selects all eligible rows, and Space again deselects them', () => {
      const setSelectedRowsToInvoice = jest.fn();
      render(<CreateInvoiceGridTable gridData={multiRowGridData} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      const header = headerCheckbox();
      header.focus();

      const keyDownEvent = createEvent.keyDown(header, { key: ' ', code: 'Space', keyCode: 32, charCode: 32, bubbles: true, cancelable: true });
      fireEvent(header, keyDownEvent);

      // DataGrid's own handler would otherwise treat this Space as "page
      // down" — the fix must own preventDefault/stopPropagation itself.
      expect(keyDownEvent.defaultPrevented).toBe(true);
      expect(header).toBeChecked();
      expect(setSelectedRowsToInvoice.mock.calls.at(-1)[0].map(row => row.customer_id)).toEqual([10, 11]);

      fireEvent.keyDown(header, { key: ' ', code: 'Space' });

      expect(header).not.toBeChecked();
      expect(setSelectedRowsToInvoice.mock.calls.at(-1)[0]).toEqual([]);
   });

   it('key-repeat while Space is held does not re-toggle the selection on every repeat tick', () => {
      const setSelectedRowsToInvoice = jest.fn();
      render(<CreateInvoiceGridTable gridData={multiRowGridData} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      const header = headerCheckbox();
      header.focus();

      fireEvent.keyDown(header, { key: ' ', code: 'Space' });
      expect(header).toBeChecked();

      fireEvent.keyDown(header, { key: ' ', code: 'Space', repeat: true });
      fireEvent.keyDown(header, { key: ' ', code: 'Space', repeat: true });

      // Still just the one toggle from the initial (non-repeat) Space.
      expect(header).toBeChecked();
      expect(setSelectedRowsToInvoice.mock.calls.at(-1)[0].map(row => row.customer_id)).toEqual([10, 11]);
   });

   it('a partial selection exposes aria-checked="mixed" (assistive tech reads this; MUI\'s indeterminate prop is visual-only)', () => {
      const setSelectedRowsToInvoice = jest.fn();
      render(<CreateInvoiceGridTable gridData={multiRowGridData} setSelectedRowsToInvoice={setSelectedRowsToInvoice} />);

      fireEvent.click(within(screen.getByRole('row', { name: /Fresh Alpha/ })).getByRole('checkbox', { name: 'Select row' }));

      const header = headerCheckbox();
      expect(header).toHaveAttribute('data-indeterminate', 'true');
      expect(header).toHaveAttribute('aria-checked', 'mixed');

      // Fully deselecting clears the mixed state back to a plain "false".
      fireEvent.click(within(screen.getByRole('row', { name: /Fresh Alpha/ })).getByRole('checkbox', { name: 'Unselect row' }));
      expect(header).not.toHaveAttribute('aria-checked', 'mixed');
   });

   it('keeps checked clients across search and deselects only visible eligible clients', () => {
      const onSelect = jest.fn();
      render(<CreateInvoiceGridTable gridData={multiRowGridData} setSelectedRowsToInvoice={onSelect} />);
      const toolbar = screen.getByRole('checkbox', { name: 'Select all eligible clients' });
      const search = screen.getByPlaceholderText('Search by name or business');
      const submitted = () => onSelect.mock.calls.at(-1)[0].map(row => row.customer_id);
      fireEvent.click(toolbar);
      expect(headerCheckbox()).toBeChecked();
      fireEvent.change(search, { target: { value: 'Alpha' } });
      expect(submitted()).toEqual([10, 11]);
      expect(screen.getByText('2 selected, Invoice total $200.00')).toBeVisible();
      expect(screen.getByText('1 selected client hidden by filters')).toBeVisible();

      fireEvent.click(headerCheckbox());
      expect(submitted()).toEqual([11]);
      expect(toolbar).not.toBeChecked();
      fireEvent.change(search, { target: { value: '' } });
      expect(toolbar).toHaveAttribute('aria-checked', 'mixed');
      expect(screen.queryByText(/selected client hidden/)).toBeNull();
      expect(within(screen.getByRole('row', { name: /Fresh Beta/ })).getByRole('checkbox', { name: 'Unselect row' })).toBeChecked();
   });

   it('applies the MUI column filter to selection and deselection from either bulk control', async () => {
      const onSelect = jest.fn();
      const data = { ...multiRowGridData, rows: [...multiRowGridData.rows, { customer_id: 12, display_name: 'Gamma', invoice_total: 10 }] };
      render(<CreateInvoiceGridTable gridData={data} setSelectedRowsToInvoice={onSelect} />);
      const toolbar = screen.getByRole('checkbox', { name: 'Select all eligible clients' });
      const submitted = () => onSelect.mock.calls.at(-1)[0].map(row => row.customer_id);
      fireEvent.click(within(screen.getByRole('row', { name: /Fresh Beta/ })).getByRole('checkbox', { name: 'Select row' }));
      const nameColumn = screen.getByRole('columnheader', { name: /Customer/ });
      fireEvent.click(within(nameColumn).getByLabelText('Menu'));
      fireEvent.click(await screen.findByRole('menuitem', { name: /Filter/ }));
      const value = await screen.findByPlaceholderText('Filter value');
      fireEvent.change(value, { target: { value: 'Alpha' } });
      expect(await screen.findByText('1 selected client hidden by filters')).toBeVisible();
      fireEvent.keyDown(value, { key: 'Escape' });

      fireEvent.click(toolbar);
      expect(submitted()).toEqual([10, 11]);
      fireEvent.click(headerCheckbox());
      expect(submitted()).toEqual([11]);
      fireEvent.click(headerCheckbox());
      expect(submitted()).toEqual([10, 11]);
      fireEvent.click(toolbar);
      expect(submitted()).toEqual([11]);
      fireEvent.keyDown(screen.getByRole('cell', { name: 'Fresh Alpha' }), { key: 'a', ctrlKey: true });
      expect(submitted()).toEqual([10, 11]);
   });
});

it('keeps zero-dollar customers with pending retainer events selectable',()=>{
 const selected=jest.fn();
 const data={columns:[{field:'customer_id',headerName:'ID'},{field:'display_name',headerName:'Customer'},{field:'invoice_total',headerName:'Total'}],rows:[{customer_id:55,display_name:'Refund statement',invoice_total:0,retainer_event_count:1,billed_today:false}]};
 render(<CreateInvoiceGridTable gridData={data} setSelectedRowsToInvoice={selected}/>);
 const row=screen.getByRole('row',{name:/Refund statement/});fireEvent.click(within(row).getByRole('checkbox',{name:'Select row'}));
 expect(selected.mock.calls.at(-1)[0].map(r=>r.customer_id)).toEqual([55]);
});

describe('owner decision 2: explicit credit selection', () => {
   const creditGrid = {columns:[{field:'display_name',headerName:'Customer'},{field:'invoice_total',headerName:'Total'}],rows:[
      {customer_id:1,display_name:'Debit client',invoice_total:100},
      {customer_id:2,display_name:'Credit client',invoice_total:-25,is_credit_statement:true}
   ]};
   it('shows credit, excludes it from bulk selection and includes it only after an individual choice',()=>{
      const onSelect=jest.fn();render(<CreateInvoiceGridTable gridData={creditGrid} setSelectedRowsToInvoice={onSelect}/>);
      expect(onSelect.mock.calls.at(-1)[0]).toEqual([]);
      expect(screen.getByText(/Credit balances are not selected/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('checkbox',{name:'Select all visible debit or zero clients not billed today'}));
      expect(onSelect.mock.calls.at(-1)[0].map(r=>r.customer_id)).toEqual([1]);
      const row=screen.getByRole('row',{name:/Credit client/});
      fireEvent.click(within(row).getByRole('checkbox',{name:'Select row'}));
      expect(onSelect.mock.calls.at(-1)[0].find(r=>r.customer_id===2)).toMatchObject({includeCreditStatement:true,invoice_total:-25});
      expect(onSelect.mock.calls.at(-1)[0].find(r=>r.customer_id===2).issueReason).toMatch(/explicitly selected credit/);
      fireEvent.click(within(row).getByRole('checkbox',{name:'Unselect row'}));
      expect(onSelect.mock.calls.at(-1)[0].map(r=>r.customer_id)).toEqual([1]);
   });
   it('never selects a sole credit by keyboard bulk selection',()=>{
      const onSelect=jest.fn();render(<CreateInvoiceGridTable gridData={{...creditGrid,rows:[creditGrid.rows[1]]}} setSelectedRowsToInvoice={onSelect}/>);
      const header=screen.getByRole('checkbox',{name:'Select all visible debit or zero clients not billed today'});
      expect(header).toBeDisabled();fireEvent.keyDown(header,{key:' '});expect(onSelect.mock.calls.at(-1)[0]).toEqual([]);
   });
});

it('a selected debit becoming credit after refresh does not silently gain credit authorization',()=>{
 const onSelect=jest.fn();const positive={columns:[{field:'display_name',headerName:'Customer'}],rows:[{customer_id:1,display_name:'Changing balance',invoice_total:25}]};
 const {rerender}=render(<CreateInvoiceGridTable gridData={positive} setSelectedRowsToInvoice={onSelect}/>);
 fireEvent.click(screen.getByRole('checkbox',{name:'Select all visible debit or zero clients not billed today'}));
 const credit={...positive,rows:[{...positive.rows[0],invoice_total:-25}]};
 rerender(<CreateInvoiceGridTable gridData={credit} setSelectedRowsToInvoice={onSelect}/>);
 expect(onSelect.mock.calls.at(-1)[0]).toEqual([]);
 const row=screen.getByRole('row',{name:/Changing balance/});fireEvent.click(within(row).getByRole('checkbox',{name:'Select row'}));
 expect(onSelect.mock.calls.at(-1)[0][0].includeCreditStatement).toBe(true);
});

describe('CreateInvoiceGrid — column widths', () => {
   const sizing = require('./DynamicColumnSizing');
   beforeEach(() => { mockRenderEveryColumn = true; });
   afterEach(() => {
      mockRenderEveryColumn = false;
      jest.restoreAllMocks();
   });

   it('measures the rows once, not again for a selection or a typed note, and again when the rows change', () => {
      const measure = jest.spyOn(sizing, 'default');
      // The currency column must not opt the grid out of the width cache.
      const withTotal = { ...gridData, columns: [...gridData.columns, { field: 'invoice_total', headerName: 'Invoice Total' }] };
      const { rerender } = render(<CreateInvoiceGridTable gridData={withTotal} setSelectedRowsToInvoice={jest.fn()} />);
      const first = measure.mock.calls.length;
      expect(first).toBeGreaterThan(0);

      fireEvent.click(within(screen.getByRole('row', { name: /Fresh customer/ })).getByRole('checkbox', { name: 'Select row' }));
      fireEvent.change(within(screen.getByRole('row', { name: /Fresh customer/ })).getByLabelText('(Optional) note to appear on invoice'), { target: { value: 'Keep me' } });
      expect(measure).toHaveBeenCalledTimes(first);

      rerender(<CreateInvoiceGridTable gridData={{ ...withTotal, rows: [{ ...gridData.rows[0], display_name: 'A much longer customer name' }] }} setSelectedRowsToInvoice={jest.fn()} />);
      expect(measure.mock.calls.length).toBeGreaterThan(first);
   });
});

describe('CreateInvoiceGrid — internal clients note', () => {
   it('says how many internal clients (the firm itself) were left out', () => {
      render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={jest.fn()} internalExcludedCount={2} />);
      expect(screen.getByText('2 internal clients (the firm itself) not billed')).toBeInTheDocument();
   });

   it('shows nothing when no internal client was left out', () => {
      render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={jest.fn()} />);
      expect(screen.queryByText(/internal client/)).not.toBeInTheDocument();
   });
});

it('keeps a selected zero balance when hidden and counts only unchecked nonzero clients as held', () => {
   const rows = [
      { customer_id: 1, display_name: 'Zero', invoice_total: '0.00' },
      { customer_id: 2, display_name: 'Debit', invoice_total: '10.20' },
      { customer_id: 3, display_name: 'Credit', invoice_total: '-0.10' },
      { customer_id: 4, display_name: 'Billed', invoice_total: '2.30', billed_today: true }
   ];
   const onSelect = jest.fn();
   render(<CreateInvoiceGridTable gridData={{ columns: gridData.columns, rows }} setSelectedRowsToInvoice={onSelect} />);
   expect(screen.getByText('3 held (carry forward to the next bill)')).toBeVisible();
   const hideZero = screen.getByRole('checkbox', { name: 'Hide zero balance' });
   fireEvent.click(hideZero);
   fireEvent.click(screen.getByRole('checkbox', { name: 'Select all eligible clients' }));
   fireEvent.click(hideZero);
   expect(screen.getByText('2 held (carry forward to the next bill)')).toBeVisible();
   expect(screen.getByText('1 selected client hidden by filters')).toBeVisible();
   expect(screen.getByText('2 selected, Invoice total $10.20')).toBeVisible();
   fireEvent.click(within(screen.getByRole('row', { name: /Credit/ })).getByRole('checkbox', { name: 'Select row' }));
   expect(onSelect.mock.calls.at(-1)[0].map(row => row.customer_id)).toEqual([1, 2, 3]);
   expect(screen.getByText('3 selected, Invoice total $10.10')).toBeVisible();
   expect(screen.getByText('1 held (carry forward to the next bill)')).toBeVisible();
});

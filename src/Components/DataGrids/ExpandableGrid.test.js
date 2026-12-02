import { useState } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExpandableGrid from './ExpandableGrid';

// jsdom does not lay out the grid, so render the hidden ID when the Columns menu enables it.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

// getDynamicColumnWidths measures text on a canvas 2D context, which jsdom
// doesn't implement.
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const tableData = {
   treeGrid: {
      columns: [{ field: 'name', headerName: 'Name' }],
      rows: [{ id: 1, name: 'Row One', children: [] }]
   }
};

const arrayOfButtons = [
   {
      dialogTitle: 'Add Thing',
      tooltipText: 'Add Thing',
      icon: () => 'Add Thing',
      component: () => <div>Dialog content for the new thing</div>
   }
];

// Same remount hazard as PaginationGrid.js (see its test for the full
// explanation) — ExpandableGrid built its Toolbar the identical inline-arrow-
// function way.
function Harness() {
   const [tick, setTick] = useState(0);
   return (
      <>
         <button onClick={() => setTick(value => value + 1)}>Re-render parent ({tick})</button>
         <ExpandableGrid tableData={tableData} idField='id' parentColumnName='parentId' arrayOfButtons={arrayOfButtons} />
      </>
   );
}

test('the configured expand column formats parent and child labels and changes arrow direction when opened', () => {
   const treeGrid = {
      columns: [{ field: 'name', headerName: 'Name', valueFormatter: ({value}) => value.toUpperCase() }],
      rows: [{ id: 1, parentId: null, name: 'Parent', children: [{ id: 2, parentId: 1, name: 'Child' }] }]
   };
   render(
      <MemoryRouter>
         <ExpandableGrid tableData={{ treeGrid }} idField='id' expandColumn='name' parentColumnName='parentId' />
      </MemoryRouter>
   );
   const expander = within(screen.getByRole('cell', { name: /PARENT/ })).getByRole('button', { name: 'Expand row' });
   expect(within(expander).getByTestId('ExpandMoreIcon')).toBeInTheDocument();
   fireEvent.click(expander);
   expect(screen.getByRole('cell', { name: 'CHILD' })).toBeVisible();
   expect(within(screen.getByRole('button', { name: 'Collapse row' })).getByTestId('ExpandLessIcon')).toBeInTheDocument();
});

test.each([
   ['invoice_date', 'Sep 15, 2026', 'Sep 16, 2026', {}],
   ['invoice_total', '$1,234.56', '$2.00', {}],
   ['sent_lock_status', 'Sent — locked · INV-7', 'Sep 16, 2026', { sent_locked: true, locked_invoice_number: 'INV-7' }],
   ['possible_duplicate', 'Possible duplicate', 'Sep 16, 2026', { possible_duplicate: true }]
])('the hidden ID moves the expander to the first visible column, %s, preserving its content', (first, parentText, childText, flags) => {
   const fields = ['customer_invoice_id', ...(first === 'invoice_total' ? ['invoice_total', 'invoice_date'] : ['invoice_date', 'invoice_total'])];
   const treeGrid = {
      columns: fields.map(field => ({ field, headerName: field })),
      rows: [{ customer_invoice_id: 7, parent_invoice_id: null, invoice_date: '2026-09-15', invoice_total: '1234.56', ...flags,
         children: [{ customer_invoice_id: 19, parent_invoice_id: 7, invoice_date: '2026-09-16', invoice_total: '2.00' }] }]
   };
   const grid = data => (
      <MemoryRouter>
         <ExpandableGrid tableData={{ treeGrid: data }} idField='customer_invoice_id' parentColumnName='parent_invoice_id' />
      </MemoryRouter>
   );
   const { rerender } = render(grid({ columns: [], rows: [] }));
   rerender(grid(treeGrid));
   expect(screen.queryByRole('columnheader', { name: 'customer_invoice_id' })).not.toBeInTheDocument();
   const cell = screen.getByRole('cell', { name: name => name.includes(parentText) });
   expect(cell).toHaveAttribute('data-field', first);
   fireEvent.click(within(cell).getByRole('button', { name: 'Expand row' }));
   const child = screen.getAllByRole('row').find(row => row.getAttribute('data-id') === '19');
   expect(within(child).getByText(childText)).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Collapse row' }));
   expect(screen.queryByText(childText)).not.toBeInTheDocument();
});

describe('ExpandableGrid — toolbar stays mounted across parent re-renders', () => {
   it('keeps an open "Add" dialog open after the parent re-renders', () => {
      render(
         <MemoryRouter>
            <Harness />
         </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Add Thing' }));
      expect(screen.getByText('Dialog content for the new thing')).toBeInTheDocument();

      // Modal Dialog marks the rest of the page aria-hidden — query by text,
      // not role, the same way PaginationGrid.test.js does.
      fireEvent.click(screen.getByText(/Re-render parent/));

      expect(screen.getByText('Dialog content for the new thing')).toBeInTheDocument();
   });

   // Same remount hazard as PaginationGrid.test.js's quick-filter test:
   // ExpandableGrid doesn't pass showQuickFilter/hideGridTools, so
   // CustomToolbar's quick filter defaults on — an inline Toolbar component
   // identity would remount it (and MUI's own quick-filter input echo, which
   // is local state) on every unrelated parent re-render, silently dropping
   // in-progress typing.
   it('keeps in-progress quick-filter text after the parent re-renders', () => {
      render(
         <MemoryRouter>
            <Harness />
         </MemoryRouter>
      );

      const searchBox = screen.getByPlaceholderText('Search…');
      fireEvent.change(searchBox, { target: { value: 'partial search' } });
      expect(searchBox).toHaveValue('partial search');

      fireEvent.click(screen.getByRole('button', { name: /Re-render parent/ }));

      expect(screen.getByPlaceholderText('Search…')).toHaveValue('partial search');
   });
});

test('a tree shows Client headers and Yes/No, and exports the checked row with its hidden ID', async () => {
   const treeGrid = {
      columns: [{ field: 'customer_job_id' }, { field: 'label', headerName: 'Customer ACH PO' }, { field: 'active' }],
      rows: [{ customer_job_id: 81, label: 'Alpha', active: true }, { customer_job_id: 82, label: 'Beta', active: false }]
   };
   const select = jest.fn();
   const table = rows => <MemoryRouter><ExpandableGrid tableData={{ treeGrid: { ...treeGrid, rows }, activeInvoices: rows }}
      idField='customer_job_id' checkboxSelection setArrayOfSelectedRows={select} /></MemoryRouter>;
   const view = render(table([]));
   expect(screen.getByText('No records to show for this selection.')).toBeInTheDocument();
   view.rerender(table(treeGrid.rows));
   expect(screen.getByRole('columnheader', { name: 'Client ACH PO' })).toBeVisible();
   expect(screen.getByRole('cell', { name: 'Yes' })).toBeVisible();
   const row = screen.getByRole('row', { name: /Beta No/ });
   fireEvent.click(within(row).getByRole('checkbox'));
   expect(select).toHaveBeenLastCalledWith([treeGrid.rows[1]]);
   expect(screen.queryByRole('columnheader', { name: 'Client job ID' })).not.toBeInTheDocument();

   window.URL.createObjectURL = jest.fn(() => 'blob:tree');
   window.URL.revokeObjectURL = jest.fn();
   const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   try {
      fireEvent.click(screen.getByRole('button', { name: 'Export' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
      await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalled());
      const csv = await new Promise(resolve => {
         const reader = new FileReader();
         reader.onload = () => resolve(reader.result);
         reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
      });
      expect(csv.trim().split(/\r?\n/)).toEqual(['Client ACH PO,Active,Client job ID', 'Beta,No,82']);
   } finally {
      click.mockRestore();
   }

   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: 'Client job ID' });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(await screen.findByRole('columnheader', { name: 'Client job ID' })).toBeVisible();
});

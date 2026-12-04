import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PaginationGrid from './PaginationGrid';

// getDynamicColumnWidths measures text on a canvas 2D context, which jsdom
// doesn't implement.
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const tableData = { rows: [{ id: 1, name: 'Row One' }], columns: [{ field: 'name', headerName: 'Name' }], totalCount: 1 };

const arrayOfButtons = [
   {
      dialogTitle: 'Add Thing',
      tooltipText: 'Add Thing',
      // Real text content (not an icon glyph) so the IconButton gets a plain,
      // unambiguous accessible name for the test — production callers pass a
      // real MUI icon here instead.
      icon: () => 'Add Thing',
      component: () => <div>Dialog content for the new thing</div>
   }
];

// Renders PaginationGrid behind a parent that can be forced to re-render
// (e.g. simulating context updating after some unrelated successful submit
// elsewhere on the page) without any of PaginationGrid's OWN props changing.
function Harness() {
   const [tick, setTick] = useState(0);
   return (
      <>
         <button onClick={() => setTick(value => value + 1)}>Re-render parent ({tick})</button>
         <PaginationGrid
            tableData={tableData}
            getRowId={row => row.id}
            arrayOfButtons={arrayOfButtons}
            paginationModel={{ page: 0, pageSize: 10 }}
            onPaginationModelChange={() => {}}
         />
      </>
   );
}

const manyRows = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }));
const manyData = { rows: manyRows, columns: [{ field: 'name', headerName: 'Name' }], totalCount: 60 };

describe('PaginationGrid — page filter scope', () => {
   const caption = 'Search, filter and sort apply to the rows on this page only.';

   it('qualifies the server total while the grid quick search is active', async () => {
      render(<MemoryRouter><PaginationGrid tableData={{ ...manyData, rows: manyRows.slice(0, 20) }}
         paginationModel={{ page: 0, pageSize: 20 }} /></MemoryRouter>);
      expect(screen.getByText(caption)).toBeVisible();
      expect(screen.getByText('1–20 of 60')).toBeVisible();

      const search = screen.getByPlaceholderText('Search…');
      fireEvent.change(search, { target: { value: 'Row 12' } });
      expect(await screen.findByText('1–20 of 60 before page filters')).toBeVisible();
      fireEvent.change(search, { target: { value: '' } });
      expect(await screen.findByText('1–20 of 60')).toBeVisible();
   });

   it('keeps the standard footer when a grid handles filters on the server', () => {
      render(<MemoryRouter><PaginationGrid tableData={{ ...manyData, rows: manyRows.slice(0, 20) }}
         paginationModel={{ page: 0, pageSize: 20 }} onFilterModelChange={jest.fn()} /></MemoryRouter>);
      expect(screen.queryByText(caption)).not.toBeInTheDocument();
      expect(screen.getByText('1–20 of 60')).toBeVisible();
   });

   it.each([
      ['server sorting', { onSortModelChange: jest.fn(), sortableFields: ['name'] }],
      ['no sortable fields', { sortableFields: [] }]
   ])('describes only the local column filters on a register with %s', (_, sortProps) => {
      render(<MemoryRouter><PaginationGrid tableData={tableData}
         paginationModel={{ page: 0, pageSize: 20 }} showQuickFilter={false} {...sortProps} /></MemoryRouter>);
      expect(screen.getByText('Column filters apply to the rows on this page only.')).toBeVisible();
   });

   it('lets a caller provide the only caption while still qualifying the total during filtering', async () => {
      render(<MemoryRouter>
         <span>{caption}</span>
         <PaginationGrid tableData={{ ...manyData, rows: manyRows.slice(0, 20) }}
            paginationModel={{ page: 0, pageSize: 20 }} hidePageScopeNote />
      </MemoryRouter>);
      expect(screen.getByText(caption)).toBeVisible();
      fireEvent.change(screen.getByPlaceholderText('Search…'), { target: { value: 'Row 12' } });
      expect(await screen.findByText('1–20 of 60 before page filters')).toBeVisible();
   });

   it('omits the caption when the server page has no rows', () => {
      render(<MemoryRouter><PaginationGrid tableData={{ ...tableData, rows: [], totalCount: 0 }}
         paginationModel={{ page: 0, pageSize: 20 }} /></MemoryRouter>);
      expect(screen.queryByText(/rows on this page only/)).not.toBeInTheDocument();
   });

   it('keeps client-paged grids free of the page-only caption', () => {
      render(<MemoryRouter><PaginationGrid tableData={manyData} useClientPagination pageSize={20} /></MemoryRouter>);
      expect(screen.queryByText(caption)).not.toBeInTheDocument();
      expect(screen.getByText('1–20 of 60')).toBeVisible();
   });
});

describe('PaginationGrid — page size', () => {
   it('a client grid starts at its intended page size, not 100, and keeps all rows-per-page choices', () => {
      render(<MemoryRouter><PaginationGrid tableData={manyData} useClientPagination pageSize={20} passedHeight={2000} /></MemoryRouter>);
      expect(screen.getByText(/1–20 of 60/)).toBeInTheDocument();
      fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
      expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['20', '25', '50', '100']);
   });

   it('a client grid without a page size starts at the shared default of 25', () => {
      render(<MemoryRouter><PaginationGrid tableData={manyData} useClientPagination passedHeight={2000} /></MemoryRouter>);
      expect(screen.getByText(/1–25 of 60/)).toBeInTheDocument();
      fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
      expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['25', '50', '100']);
   });

   it('a client grid can advance a page at its page size', () => {
      render(<MemoryRouter><PaginationGrid tableData={manyData} useClientPagination pageSize={20} passedHeight={2000} /></MemoryRouter>);
      expect(screen.getByText(/1–20 of 60/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(screen.getByText(/21–40 of 60/)).toBeInTheDocument();
   });

   it('a client grid can change its rows per page, then advance', () => {
      render(<MemoryRouter><PaginationGrid tableData={manyData} useClientPagination pageSize={20} passedHeight={2000} /></MemoryRouter>);
      fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
      fireEvent.click(screen.getByRole('option', { name: '50' }));
      expect(screen.getByText(/1–50 of 60/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(screen.getByText(/51–60 of 60/)).toBeInTheDocument();
   });

   it('a client grid given a model follows it, so a reset to page zero shows the first rows', () => {
      const Controlled = () => {
         const [model, setModel] = useState({ page: 0, pageSize: 20 });
         return (
            <MemoryRouter>
               <button onClick={() => setModel({ page: 0, pageSize: 20 })}>Reset page</button>
               <PaginationGrid tableData={manyData} useClientPagination paginationModel={model} onPaginationModelChange={setModel} passedHeight={2000} />
            </MemoryRouter>
         );
      };
      render(<Controlled />);
      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(screen.getByText(/21–40 of 60/)).toBeInTheDocument();
      fireEvent.click(screen.getByText('Reset page'));
      expect(screen.getByText(/1–20 of 60/)).toBeInTheDocument();
      expect(screen.getByText('Row 1')).toBeInTheDocument();
   });

   it('a server grid keeps following its paginationModel', () => {
      const { rerender } = render(<MemoryRouter><PaginationGrid tableData={{ ...manyData, rows: manyRows.slice(0, 10) }} paginationModel={{ page: 0, pageSize: 10 }} onPaginationModelChange={() => {}} /></MemoryRouter>);
      expect(screen.getByText(/1–10 of 60/)).toBeInTheDocument();
      rerender(<MemoryRouter><PaginationGrid tableData={{ ...manyData, rows: manyRows.slice(0, 50) }} paginationModel={{ page: 0, pageSize: 50 }} onPaginationModelChange={() => {}} /></MemoryRouter>);
      expect(screen.getByText(/1–50 of 60/)).toBeInTheDocument();
   });
});

describe('PaginationGrid — toolbar stays mounted across parent re-renders', () => {
   it('keeps an open "Add" dialog open after the parent re-renders', () => {
      render(
         <MemoryRouter>
            <Harness />
         </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Add Thing' }));
      expect(screen.getByText('Dialog content for the new thing')).toBeInTheDocument();

      // A parent re-render (context updating, an unrelated state change, etc.)
      // must not remount CustomToolbar — an inline `Toolbar: props => <CustomToolbar ... />`
      // is a NEW component identity every render, which DataGrid treats as a
      // different component type and unmounts/remounts, silently resetting
      // CustomToolbar's own `openDialog` state and closing the dialog.
      //
      // The open MUI Dialog marks the rest of the page aria-hidden (correct
      // modal behavior for screen readers), so the trigger button is queried
      // by its text rather than getByRole — aria-hidden removes it from the
      // accessibility tree but the element, and the click, are still real.
      fireEvent.click(screen.getByText(/Re-render parent/));

      expect(screen.getByText('Dialog content for the new thing')).toBeInTheDocument();
   });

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

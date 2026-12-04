import { useState } from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DataGridTable from './DataGrid';
import PaginationGrid from './PaginationGrid';
import { DataGrid } from '@mui/x-data-grid';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from './pageSizes';

// jsdom has no layout: render every row so a whole page can be counted.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const TOTAL = 250;
const allRows = Array.from({ length: TOTAL }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}`, n: i + 1 }));
const columns = [{ field: 'name', headerName: 'Name' }, { field: 'n', headerName: 'Number', type: 'number' }];
// Every grid row has role=row, and so does the one header row.
const shownRows = () => screen.queryAllByRole('row').slice(1);
const shownNames = () => shownRows().map(row => within(row).queryByText(/^Row \d+$/)?.textContent).filter(Boolean);
const choose = async size => {
   fireEvent.mouseDown(screen.getByRole('combobox', { name: /rows per page/i }));
   fireEvent.click(await screen.findByRole('option', { name: String(size) }));
};
const readBlob = blob => new Promise(resolve => {
   const reader = new FileReader();
   reader.onload = () => resolve(reader.result);
   reader.readAsText(blob);
});

describe('pagination at the largest shared page size', () => {
   it('a client grid shows 100 rows, then the next 100, then the rest', async () => {
      render(<MemoryRouter><DataGridTable tableData={{ rows: allRows, columns }} passedHeight={2000} /></MemoryRouter>);
      expect(screen.getByText(`1–${DEFAULT_PAGE_SIZE} of ${TOTAL}`)).toBeInTheDocument();
      await choose(100);
      expect(screen.getByText(`1–100 of ${TOTAL}`)).toBeInTheDocument();
      expect(shownRows()).toHaveLength(100);
      expect(shownNames()[0]).toBe('Row 1');
      expect(shownNames()[99]).toBe('Row 100');

      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(screen.getByText(`101–200 of ${TOTAL}`)).toBeInTheDocument();
      expect(shownRows()).toHaveLength(100);
      expect(shownNames()[0]).toBe('Row 101');
      expect(screen.queryByText('Row 100')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(screen.getByText(`201–250 of ${TOTAL}`)).toBeInTheDocument();
      expect(shownRows()).toHaveLength(50);
      expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();

      await choose(50);
      expect(shownRows()).toHaveLength(50);
   }, 30000);

   it('a client grid at 100 rows sorts every row, not only the page shown', async () => {
      render(<MemoryRouter><DataGridTable tableData={{ rows: allRows, columns }} passedHeight={2000} /></MemoryRouter>);
      await choose(100);
      const header = within(screen.getByRole('columnheader', { name: /^Number/ })).getByText('Number');
      fireEvent.click(header);
      fireEvent.click(header);
      await waitFor(() => expect(shownNames()[0]).toBe('Row 250'));
      expect(shownNames()[99]).toBe('Row 151');
      fireEvent.click(screen.getByRole('button', { name: /next page/i }));
      expect(shownNames()[0]).toBe('Row 150');
   }, 30000);

   it('a client grid at 100 rows searches every row and counts only the matches', async () => {
      render(<MemoryRouter><DataGridTable tableData={{ rows: allRows, columns }} passedHeight={2000} /></MemoryRouter>);
      await choose(100);
      fireEvent.change(screen.getByPlaceholderText('Search…'), { target: { value: '44' } });
      await waitFor(() => expect(screen.getByText('1–3 of 3')).toBeInTheDocument(), { timeout: 3000 });
      expect(shownNames()).toEqual(['Row 44', 'Row 144', 'Row 244']);
   }, 30000);

   it('a server grid asks for 100 rows and the next page by page and limit, and shows the 100 it gets', async () => {
      const requests = [];
      const ServerGrid = () => {
         const [model, setModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
         requests.push(`page=${model.page + 1}&limit=${model.pageSize}`);
         const rows = allRows.slice(model.page * model.pageSize, (model.page + 1) * model.pageSize);
         return <MemoryRouter><PaginationGrid tableData={{ rows, columns, totalCount: TOTAL }} paginationModel={model} onPaginationModelChange={setModel} passedHeight={2000} /></MemoryRouter>;
      };
      render(<ServerGrid />);
      expect(shownRows()).toHaveLength(DEFAULT_PAGE_SIZE);
      await choose(100);
      expect(requests[requests.length - 1]).toBe('page=1&limit=100');
      expect(screen.getByText(`1–100 of ${TOTAL}`)).toBeInTheDocument();
      expect(shownRows()).toHaveLength(100);

      await act(async () => fireEvent.click(screen.getByRole('button', { name: /next page/i })));
      expect(requests[requests.length - 1]).toBe('page=2&limit=100');
      expect(screen.getByText(`101–200 of ${TOTAL}`)).toBeInTheDocument();
      expect(shownRows()).toHaveLength(100);
      expect(shownNames()[0]).toBe('Row 101');
   }, 30000);

   it('a client grid at 100 rows exports and selects every row, not only the page shown', async () => {
      const selected = jest.fn();
      window.URL.createObjectURL = jest.fn(() => 'blob:rows');
      window.URL.revokeObjectURL = jest.fn();
      const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      try {
         render(<MemoryRouter><DataGridTable tableData={{ rows: allRows, columns }} passedHeight={2000} checkboxSelection setArrayOfSelectedRows={selected} /></MemoryRouter>);
         await choose(100);
         fireEvent.click(screen.getByRole('button', { name: /next page/i }));
         expect(screen.getByText(`101–200 of ${TOTAL}`)).toBeInTheDocument();

         fireEvent.click(screen.getByRole('button', { name: 'Export' }));
         fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
         const csv = await readBlob(window.URL.createObjectURL.mock.calls[0][0]);
         expect(csv.match(/Row \d+/g)).toEqual(allRows.map(row => row.name));

         fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
         expect(selected).toHaveBeenLastCalledWith(allRows);
         expect(screen.getByRole('checkbox', { name: 'Unselect all rows' })).toBeChecked();
         fireEvent.click(screen.getByRole('checkbox', { name: 'Unselect all rows' }));
         expect(selected).toHaveBeenLastCalledWith([]);
      } finally {
         click.mockRestore();
      }
   }, 30000);

   it('a server grid at 100 rows whose count drops below its page asks for the last page that remains', async () => {
      const changes = [];
      const ServerGrid = ({ count }) => {
         const [model, setModel] = useState({ page: 1, pageSize: 100 });
         const rows = allRows.slice(model.page * model.pageSize, Math.min(count, (model.page + 1) * model.pageSize));
         return (
            <DataGrid
               rows={rows}
               columns={columns}
               paginationMode='server'
               rowCount={count}
               paginationModel={model}
               onPaginationModelChange={next => {
                  changes.push(next);
                  setModel(next);
               }}
               pageSizeOptions={PAGE_SIZE_OPTIONS}
               disableVirtualization
            />
         );
      };
      const { rerender } = render(<ServerGrid count={101} />);
      expect(screen.getByText('101–101 of 101')).toBeInTheDocument();
      expect(changes).toEqual([]);

      // The only row on page two is approved: 100 remain, all on page one.
      rerender(<ServerGrid count={100} />);
      await waitFor(() => expect(screen.getByText('1–100 of 100')).toBeInTheDocument());
      expect(changes).toEqual([{ page: 0, pageSize: 100 }]);
      expect(shownRows()).toHaveLength(100);
      expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();
   }, 30000);
});

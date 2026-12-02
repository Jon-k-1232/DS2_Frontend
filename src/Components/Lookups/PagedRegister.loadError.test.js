import { act, fireEvent, render, screen, within } from '@testing-library/react';
import axios from 'axios';
import { context } from '../../App';
import JobsGrid from '../../Pages/Jobs/JobGrids/JobsGrid';
import RetainersGrid from '../../Pages/Transactions/TransactionGrids/RetainersGrid';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Pages/Jobs/JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../Pages/Transactions/TransactionForms/AddTransaction/Retainer', () => () => null);
jest.mock('../BillingEntities/EntityPicker', () => ({ value, onChange }) => (
   <button aria-pressed={value === 9} onClick={() => onChange(9)}>Scope to one business</button>
));
jest.mock('../DataGrids/PaginationGrid', () => props => (
   <div role='grid'>
      <button onClick={() => props.onPaginationModelChange({ page: 1, pageSize: 20 })}>Next page</button>
      {props.onSortModelChange && <button onClick={() => props.onSortModelChange([{ field: 'customer_name', sort: 'asc' }])}>Sort by client</button>}
      {props.renderToolbarContent?.()}
      <p data-testid='empty-label'>{props.emptyLabel || 'No records to show for this selection.'}</p>
      {props.tableData.rows.map(row => (
         <button key={props.getRowId(row)}>{`${props.getRowId(row)} · ${row.customer_name}`}</button>
      ))}
   </div>
));

const pages = [
   {
      name: 'JobsGrid',
      Page: JobsGrid,
      url: '/jobs/getJobs/9001/90013',
      searchLabel: 'Search jobs',
      data: { status: 200, accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 12, customer_name: 'Job client' }], pagination: { totalItems: 1 } } } },
      row: '12 · Job client'
   },
   {
      name: 'RetainersGrid',
      Page: RetainersGrid,
      url: '/retainers/getRetainers/9001/90013',
      searchLabel: 'Search retainers and deposits',
      data: { status: 200, accountRetainersList: { activeRetainerData: { activeRetainers: [{ retainer_id: 34, customer_name: 'Retainer client' }], pagination: { totalItems: 1 } } } },
      row: '34 · Retainer client'
   }
];
const mount = Page =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Page customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );

test.each(pages)('$name: an initial failure shows no empty result, and Try again loads the row', async ({ Page, url, searchLabel, data, row }) => {
   axios.get.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ data });
   mount(Page);
   expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
   expect(screen.getByTestId('empty-label')).toHaveTextContent('Records could not be loaded.');
   expect(screen.getByLabelText(searchLabel)).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

   expect(await screen.findByRole('button', { name: row })).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(axios.get.mock.calls.at(-1)[0]).toContain(url);
});

test.each(pages)('$name: a failed search removes the previous row until a read succeeds', async ({ Page, searchLabel, data, row }) => {
   axios.get.mockResolvedValue({ data });
   mount(Page);
   await screen.findByRole('button', { name: row });

   axios.get.mockRejectedValueOnce(new Error('Offline'));
   fireEvent.change(screen.getByLabelText(searchLabel), { target: { value: 'tax' } });

   expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
   expect(screen.queryByRole('button', { name: row })).not.toBeInTheDocument();
   expect(screen.getByTestId('empty-label')).toHaveTextContent('Records could not be loaded.');

   fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

   expect(await screen.findByRole('button', { name: row })).toBeInTheDocument();
   expect(axios.get.mock.calls.at(-1)[1].params.search).toBe('tax');
});

test.each(pages)('$name debounces search, returns to page one and keeps the business on clear', async ({ Page, searchLabel, data }) => {
   jest.useFakeTimers();
   try {
      axios.get.mockResolvedValue({ data });
      mount(Page);
      const filters = screen.getByRole('group', { name: 'Filters' });
      const search = within(filters).getByRole('textbox', { name: searchLabel });
      const clear = within(filters).getByRole('button', { name: 'Clear filters' });
      const grid = screen.getByRole('grid');
      expect(filters.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const business = screen.getByRole('button', { name: 'Scope to one business' });
      fireEvent.click(business);
      const sort = within(grid).queryByRole('button', { name: 'Sort by client' });
      if (sort) fireEvent.click(sort);
      const sortParams = sort ? { sort: 'customer_name', direction: 'asc' } : {};
      expect(clear).toBeDisabled();
      fireEvent.click(within(grid).getByRole('button', { name: 'Next page' }));
      const advance = ms => act(async () => { jest.advanceTimersByTime(ms); });
      await advance(0);
      expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ page: 2, limit: 20, search: '', entityId: 9, ...sortParams });

      axios.get.mockClear();
      fireEvent.change(search, { target: { value: 'Tax' } });
      expect(within(filters).getByText('1 active')).toBeVisible();
      await advance(199);
      expect(axios.get).not.toHaveBeenCalled();
      await advance(1);
      expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ page: 1, limit: 20, search: 'Tax', entityId: 9, ...sortParams });

      fireEvent.click(clear);
      await advance(0);
      expect(search).toHaveValue('');
      expect(clear).toBeDisabled();
      expect(business).toHaveAttribute('aria-pressed', 'true');
      expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ page: 1, limit: 20, search: '', entityId: 9 });
   } finally {
      jest.useRealTimers();
   }
});

test('the jobs header still opens the add form above the grid', async () => {
   axios.get.mockResolvedValue({ data: pages[0].data });
   mount(JobsGrid);
   await screen.findByRole('button', { name: pages[0].row });
   const add = screen.getByRole('button', { name: 'Add client job' });
   expect(add.compareDocumentPosition(screen.getByRole('group', { name: 'Filters' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   fireEvent.click(add);
   const dialog = await screen.findByRole('dialog', { name: 'Add client job' });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

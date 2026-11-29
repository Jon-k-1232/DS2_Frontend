import { fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { context } from '../../App';
import JobsGrid from '../../Pages/Jobs/JobGrids/JobsGrid';
import RetainersGrid from '../../Pages/Transactions/TransactionGrids/RetainersGrid';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Pages/Jobs/JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../Pages/Transactions/TransactionForms/AddTransaction/Retainer', () => () => null);
jest.mock('../BillingEntities/EntityPicker', () => () => null);
jest.mock('../DataGrids/PaginationGrid', () => props => (
   <div>
      {props.renderToolbarContent()}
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

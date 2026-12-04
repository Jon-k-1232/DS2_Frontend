import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import AccountsReceivablePage from './AccountsReceivablePage';
import { context } from '../../App';
import { fetchARAging, downloadARAgingCsv } from '../../Services/ApiCalls/AccountsReceivableCalls';
import { DEFAULT_PAGE_SIZE } from '../../Components/DataGrids/pageSizes';

jest.mock('axios');
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AccountsReceivableCalls', () => ({ fetchARAging: jest.fn(), downloadARAgingCsv: jest.fn() }));

const customers = [
   {
      customer_id: 1, billing_entity_name: 'Fixture Tax', display_name: 'Row one', business_name: 'Company one', customer_name: 'Contact one',
      bucket_0_30: 1000.5, bucket_31_60: 200, bucket_61_90: 0, bucket_over_90: 50, bucket_unknown: 5, total_outstanding: 1255.5,
      last_payment_date: '2026-11-02T12:00:00Z', last_payment_amount: 2500
   },
   {
      customer_id: 2, billing_entity_name: 'Fixture Tax', display_name: 'Row two', business_name: 'Row two',
      bucket_0_30: 234.25, bucket_31_60: 0, bucket_61_90: 300, bucket_over_90: 25.1, bucket_unknown: 0, total_outstanding: 559.35
   }
];
const answer = pagination => ({ arAging: { customers, pagination } });
const show = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountsReceivablePage />
      </context.Provider>
   );
const mount = async (pagination = { totalPages: 3, totalItems: 120 }) => {
   fetchARAging.mockResolvedValue(answer(pagination));
   show();
   await screen.findByText('Row one');
};
const tile = name => screen.getByRole('group', { name });
const row = () => screen.getByRole('row', { name: /Row one/ });
const cell = name => row().cells[screen.getByRole('columnheader', { name }).cellIndex];
const lastFilters = () => fetchARAging.mock.calls[fetchARAging.mock.calls.length - 1][2];
const searchBox = () => screen.getByPlaceholderText(/Search by business/);

test('titles the page and shows the page totals and client count as tiles', async () => {
   await mount();

   expect(screen.getByRole('heading', { level: 1, name: 'Accounts receivable' })).toBeVisible();
   for (const [name, value] of [
      ['Total on this page', '$1,814.85'], ['0–30 days on this page', '$1,234.75'], ['31–60 days on this page', '$200.00'],
      ['61–90 days on this page', '$300.00'], ['> 90 days on this page', '$75.10'], ['Clients with balance', '120']
   ]) expect(within(tile(name)).getByText(value)).toBeVisible();
   expect(within(tile('> 90 days on this page')).getByText('$75.10')).toHaveStyle({ color: 'rgb(211, 47, 47)' });
   expect(tile('Total on this page')).toHaveTextContent('This page only');
   expect(screen.queryByRole('group', { name: 'Total outstanding' })).not.toBeInTheDocument();
   fireEvent.mouseOver(tile('Total on this page'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Totals are for the page shown; other pages are not included.');
});

test('does not call the totals page totals when every balance is on one page', async () => {
   await mount({ totalPages: 1, totalItems: 2 });

   expect(tile('Total outstanding')).toHaveTextContent('All matching balances');
   expect(tile('0–30 days')).toHaveTextContent('All matching balances');
   expect(screen.queryByText('This page only')).not.toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Total on this page' })).not.toBeInTheDocument();
});

test('asks for the shared default page size first', async () => {
   await mount();
   expect(lastFilters()).toEqual(expect.objectContaining({ page: 1, limit: DEFAULT_PAGE_SIZE }));
});

test('shows no totals while loading or after a failed read', async () => {
   let fail;
   fetchARAging.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
   show();

   expect(screen.getByRole('status', { name: 'Loading totals' })).toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Total outstanding' })).not.toBeInTheDocument();

   await act(async () => fail(new Error('Network Error')));
   expect(screen.getByRole('alert')).toHaveTextContent('Network Error');
   expect(screen.queryByRole('status', { name: 'Loading totals' })).not.toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Total outstanding' })).not.toBeInTheDocument();
});

test('renders the totals skeleton before the first request and shows zeros after an empty response', async () => {
   let firstStatus, firstTotal, firstCount;
   fetchARAging.mockImplementationOnce(async () => {
      // Observe the first commit before the load effect's state updates render.
      firstStatus = screen.queryByRole('status', { name: 'Loading totals' });
      firstTotal = screen.queryByRole('group', { name: 'Total outstanding' });
      firstCount = screen.queryByRole('group', { name: 'Clients with balance' });
      return { arAging: { customers: [], pagination: { totalItems: 0, totalPages: 1 } } };
   });
   show();
   expect(firstStatus).toBeInTheDocument();
   expect(firstTotal).toBeNull();
   expect(firstCount).toBeNull();
   expect(screen.queryByText('0 clients with outstanding balance')).not.toBeInTheDocument();
   await screen.findByRole('group', { name: 'Total outstanding' });
   expect(within(tile('Total outstanding')).getByText('$0.00')).toBeVisible();
   expect(within(tile('Clients with balance')).getByText('0')).toBeVisible();
   expect(screen.getByText('0 clients with outstanding balance')).toBeVisible();
});

test('formats and right-aligns amounts under a sticky header', async () => {
   await mount();

   for (const name of ['0–30 days', '31–60 days', '61–90 days', '> 90 days', 'Unknown age', 'Issued credit', 'Held receipt credit', 'Balance / credit']) expect(cell(name)).toHaveClass('MuiTableCell-alignRight');
   expect(cell('0–30 days')).toHaveTextContent('$1,000.50');
   expect(cell('> 90 days')).toHaveTextContent('$50.00');
   expect(cell('Unknown age')).toHaveTextContent('$5.00');
   expect(cell('Balance / credit')).toHaveTextContent('$1,255.50');
   expect(within(cell('Last payment')).getByText('$2,500.00')).toHaveStyle({ textAlign: 'right' });
   expect(screen.getByRole('columnheader', { name: 'Client' })).toHaveClass('MuiTableCell-stickyHeader');
});

test.each(['2026-11-05', '2026-11-05T00:00:00.000Z'])('shows the last payment date %s as Nov 5 in America/Phoenix', async date => {
   expect(process.env.TZ).toBe('America/Phoenix');
   fetchARAging.mockResolvedValue({ arAging: { customers: [{ ...customers[0], last_payment_date: date }], pagination: { totalPages: 1, totalItems: 1 } } });
   show();
   await screen.findByText('Row one');
   expect(cell('Last payment')).toHaveTextContent('Nov 5, 2026');
});

test('explains a balance with the sum of its age buckets', async () => {
   await mount();

   fireEvent.mouseOver(within(row()).getByText('$1,255.50'));

   const tooltip = await screen.findByRole('tooltip');
   expect(tooltip).toHaveTextContent('0–30 days$1,000.50');
   expect(tooltip).toHaveTextContent('Unknown age$5.00');
   expect(tooltip).toHaveTextContent('Sum of age buckets$1,255.50');
});

test('hides the business column only while a single business is selected', async () => {
   await mount();
   expect(screen.getByRole('columnheader', { name: 'Billing business' })).toBeVisible();
   expect(screen.getByText('Page totals')).toHaveAttribute('colspan', '2');

   await screen.findByRole('option', { name: 'Fixture Tax' });
   fireEvent.change(screen.getByLabelText('Billing business'), { target: { value: '900101' } });
   await waitFor(() => expect(lastFilters().entityId).toBe(900101));
   await screen.findByText('Row one');

   expect(screen.queryByRole('columnheader', { name: 'Billing business' })).not.toBeInTheDocument();
   expect(within(row()).queryByText('Fixture Tax')).not.toBeInTheDocument();
   expect(row().cells).toHaveLength(12);
   expect(cell('0–30 days')).toHaveTextContent('$1,000.50');
   expect(screen.getByText('Page totals')).toHaveAttribute('colspan', '1');

   fireEvent.change(screen.getByLabelText('Billing business'), { target: { value: '' } });
   await screen.findByText('Row one');
   expect(screen.getByRole('columnheader', { name: 'Billing business' })).toBeVisible();
});

test('searches once after typing pauses, from the first page, and leaves later page changes alone', async () => {
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
   await screen.findByText('Row one');
   expect(screen.queryByRole('button', { name: 'Search', exact: true })).not.toBeInTheDocument();
   const before = fetchARAging.mock.calls.length;

   fireEvent.change(searchBox(), { target: { value: 'Ro' } });
   fireEvent.change(searchBox(), { target: { value: ' Row ' } });
   expect(fetchARAging).toHaveBeenCalledTimes(before);

   await waitFor(() => expect(fetchARAging).toHaveBeenCalledTimes(before + 1));
   expect(lastFilters()).toEqual(expect.objectContaining({ search: 'Row', page: 1 }));

   await screen.findByText('Row one');
   fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
   await act(() => new Promise(resolve => setTimeout(resolve, 450)));
   expect(fetchARAging).toHaveBeenCalledTimes(before + 2);
   expect(lastFilters()).toEqual(expect.objectContaining({ search: 'Row', page: 2 }));
});

test('holds Export CSV until the typed search is applied and its rows load', async () => {
   await mount();
   const exportButton = () => screen.getByRole('button', { name: 'Export CSV' });
   expect(exportButton()).toBeEnabled();
   let finish;
   fetchARAging.mockImplementation(() => new Promise(resolve => { finish = resolve; }));

   fireEvent.change(searchBox(), { target: { value: 'Row' } });
   expect(exportButton()).toBeDisabled();

   // The earlier rows leave the table once the filtered read is under way.
   await waitFor(() => expect(screen.queryByText('Row one')).not.toBeInTheDocument());
   expect(lastFilters()).toEqual(expect.objectContaining({ search: 'Row' }));
   expect(exportButton()).toBeDisabled();
   await act(async () => finish(answer({ totalPages: 1, totalItems: 2 })));
   expect(exportButton()).toBeEnabled();

   fireEvent.click(exportButton());
   await waitFor(() => expect(exportButton()).toBeEnabled());
   expect(downloadARAgingCsv).toHaveBeenCalledTimes(1);
   expect(downloadARAgingCsv).toHaveBeenCalledWith(9001, 90013, expect.objectContaining({ search: 'Row' }), 'local');
});

test('pressing Enter searches once, before the typing pause ends, and Clear removes the search', async () => {
   await mount();
   const before = fetchARAging.mock.calls.length;

   jest.useFakeTimers();
   try {
      fireEvent.change(searchBox(), { target: { value: 'Row' } });
      expect(fetchARAging).toHaveBeenCalledTimes(before);

      // No time has passed, so only Enter can have sent this request.
      fireEvent.keyDown(searchBox(), { key: 'Enter', code: 'Enter' });
      expect(fetchARAging).toHaveBeenCalledTimes(before + 1);
      expect(lastFilters()).toEqual(expect.objectContaining({ search: 'Row', page: 1 }));

      await act(async () => { jest.advanceTimersByTime(300); });
      expect(fetchARAging).toHaveBeenCalledTimes(before + 1);
   } finally {
      jest.useRealTimers();
   }
   await screen.findByText('Row one');

   fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

   expect(searchBox()).toHaveValue('');
   expect(lastFilters()).toEqual(expect.objectContaining({ search: '' }));
   await screen.findByText('Row one');
});


test('shows the display name and a distinct company together in the single Client column', async () => {
   await mount();
   const client = cell('Client');
   expect(screen.getByRole('columnheader', { name: 'Client' })).toHaveAttribute('id', 'ar-col-display_name');
   expect(client).toHaveAttribute('headers', 'ar-col-display_name');
   expect(within(client).getByText('Row one')).toBeVisible();
   expect(within(client).getByText('Company one')).toHaveStyle({ display: 'block' });
   expect(screen.getAllByText('Row two')).toHaveLength(1);
   expect(screen.queryByText('Contact one')).not.toBeInTheDocument();
   expect(screen.queryByRole('columnheader', { name: /Client company|Client name/ })).not.toBeInTheDocument();
});

test.each([
   ['Display name', 'display_name'],
   ['Client name', 'customer_name'],
   ['Client company', 'business_name']
])('sorts by %s descending, ascending, then clears the sort', async (label, field) => {
   await mount();
   const header = screen.getByRole('columnheader', { name: 'Client' });
   for (const [sort, direction] of [[field, 'desc'], [field, 'asc'], [null, 'desc']]) {
      fireEvent.click(within(header).getByRole('button'));
      fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(label) }));
      await screen.findByText('Row one');
      expect(lastFilters()).toMatchObject({ sort, direction, page: 1 });
      const buttonName = sort ? `Client · ${label} ${direction === 'desc' ? '↓' : '↑'}` : 'Client';
      expect(within(header).getByRole('button', { name: buttonName })).toBeVisible();
   }
});

test('Export CSV downloads the server columns verbatim, including all three client fields', async () => {
   await mount();
   const csv = 'business_name,customer_name,display_name,bucket_0_30\r\nCompany one,Contact one,Row one,1000.50\r\n';
   axios.get.mockResolvedValue({ data: new Blob([csv]), headers: {} });
   downloadARAgingCsv.mockImplementationOnce(jest.requireActual('../../Services/ApiCalls/AccountsReceivableCalls').downloadARAgingCsv);
   const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   const createURL = window.URL.createObjectURL;
   const revokeURL = window.URL.revokeObjectURL;
   window.URL.createObjectURL = jest.fn(() => 'blob:fixture');
   window.URL.revokeObjectURL = jest.fn();
   try {
      const exportButton = screen.getByRole('button', { name: 'Export CSV' });
      fireEvent.click(exportButton);
      await waitFor(() => expect(exportButton).toBeEnabled());
      expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/accountsReceivable/aging/9001/90013/export?'), expect.objectContaining({ responseType: 'blob' }));
      expect(click).toHaveBeenCalledTimes(1);
      const reader = new FileReader();
      const contents = new Promise((resolve, reject) => {
         reader.onload = () => resolve(reader.result);
         reader.onerror = () => reject(reader.error);
      });
      reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
      expect(await contents).toBe(csv);
   } finally {
      click.mockRestore();
      window.URL.createObjectURL = createURL;
      window.URL.revokeObjectURL = revokeURL;
   }
});

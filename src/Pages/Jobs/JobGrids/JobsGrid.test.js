import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import dayjs from 'dayjs';
import { context } from '../../../App';
import JobsGrid from './JobsGrid';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../JobForms/AddJob/NewJob', () => () => null);
// Stands in for the business picker: one button that chooses another business.
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ onChange }) => <button onClick={() => onChange(9)}>Choose business</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const CREATED = '2026-05-22T17:30:00.000Z';
const SHOWN_DATE = dayjs(CREATED).format('MMM D, YYYY');
// Files keep the time of day.
const filed = value => dayjs(value).format('MMMM D, YYYY hh:mm A');
const job = (id, extra = {}) => ({
   customer_job_id: id, parent_job_id: null, customer_id: 3, customer_name: 'Family client', job_description: 'Bookkeeping',
   customer_job_category: 'Accounting', agreed_job_amount: 500, current_job_total: 250, book_rate: 100, is_job_complete: false,
   is_quote: false, job_quote_amount: 0, created_at: CREATED, created_by_user: 'Admin Person', notes: `Notes ${id}`, ...extra
});
const version = (id, parent = 10) => job(id, { parent_job_id: parent });

const registerPage = (list, { page, limit }) => ({
   data: { status: 200, accountJobsList: { activeJobData: { activeJobs: list.slice((page - 1) * limit, page * limit), pagination: { totalItems: list.length } } } }
});
const profile = jobs => ({ data: { status: 200, customerJobData: { customerJobs: jobs } } });
const serve = (list, history = []) => axios.get.mockImplementation(async (url, options) => (url.includes('/customerByID/') ? profile(history) : registerPage(list, options.params)));
const profileCalls = () => axios.get.mock.calls.filter(([url]) => url.includes('/customerByID/'));

function Destination() {
   return <div data-testid='destination'>{useLocation().pathname}</div>;
}
const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Routes>
               <Route path='/' element={<JobsGrid customerData={{}} setCustomerData={() => {}} />} />
               <Route path='*' element={<Destination />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
const rowIds = () => screen.getAllByRole('row').map(row => row.getAttribute('data-id')).filter(Boolean);
const header = field => screen.getAllByRole('columnheader').find(cell => cell.getAttribute('data-field') === field);

beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('a parent job expands to its versions, newest first, loading them from the client record', async () => {
   serve([job(10), job(20, { customer_id: 4, customer_name: 'Other client' })], [job(10), version(11), version(12), job(30)]);
   mount();
   await screen.findByText('Notes 10');
   expect(profileCalls()).toHaveLength(0);
   fireEvent.click(screen.getAllByRole('button', { name: 'Expand row' })[0]);
   expect(await screen.findByText('Notes 12')).toBeInTheDocument();
   expect(rowIds()).toEqual(['10', '12', '11', '20']);
   expect(profileCalls()[0][0]).toMatch(/customerByID\/9001\/90013\/3$/);
   expect(screen.queryByTestId('destination')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Collapse row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '20']));
   fireEvent.click(screen.getAllByRole('button', { name: 'Expand row' })[0]);
   await waitFor(() => expect(rowIds()).toEqual(['10', '12', '11', '20']));
   expect(profileCalls()).toHaveLength(1);
});

test('a version already on the page sits under its parent and the family is completed on expand', async () => {
   serve([version(11), job(10)], [job(10), version(11), version(12)]);
   mount();
   await screen.findByText('Notes 10');
   expect(rowIds()).toEqual(['10']);
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '12', '11']));
});

test('a version whose parent is on another page stays listed and opens its own edit form', async () => {
   serve([version(11)]);
   mount();
   await screen.findByText('Notes 11');
   expect(screen.queryByRole('button', { name: 'Expand row' })).not.toBeInTheDocument();
   fireEvent.click(screen.getByText('Notes 11'));
   expect(screen.getByTestId('destination')).toHaveTextContent('/work/jobs/11/edit');
});

// The register answers; reading the client's jobs fails until `recover` is called.
const serveFailingHistory = (list, history) => {
   let fail = true;
   axios.get.mockImplementation(async (url, options) => {
      if (!url.includes('/customerByID/')) return registerPage(list, options.params);
      if (fail) throw new Error('Offline');
      return profile(history);
   });
   jest.spyOn(console, 'error').mockImplementation(() => {});
   return () => (fail = false);
};

test('a failed version read is explained and can be tried again', async () => {
   const recover = serveFailingHistory([job(10)], [job(10), version(11)]);
   mount();
   await screen.findByText('Notes 10');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the versions of job 10. Offline');
   recover();
   fireEvent.click(await screen.findByRole('button', { name: 'Retry loading versions' }));
   expect(await screen.findByText('Notes 11')).toBeInTheDocument();
   await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

test('versions already on the page open at once, stay open when the history fails, and the rest can be retried', async () => {
   const recover = serveFailingHistory([job(10), version(11)], [job(10), version(11), version(12)]);
   mount();
   await screen.findByText('Notes 10');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
   await waitFor(() => expect(rowIds()).toEqual(['10', '11']));
   expect(await screen.findByRole('button', { name: 'Collapse row' })).toBeInTheDocument();
   recover();
   fireEvent.click(screen.getByRole('button', { name: 'Retry loading versions' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '12', '11']));
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('versions on the page are listed while the history is still loading', async () => {
   axios.get.mockImplementation((url, options) => (url.includes('/customerByID/') ? new Promise(() => {}) : Promise.resolve(registerPage([job(10), version(11)], options.params))));
   mount();
   await screen.findByText('Notes 10');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await waitFor(() => expect(rowIds()).toEqual(['10', '11']));
   expect(await screen.findByRole('progressbar', { name: 'Loading job versions' })).toBeInTheDocument();
});

test('Created at shows the day, with the full timestamp in a tooltip', async () => {
   serve([job(10)]);
   mount();
   const date = await screen.findByText(SHOWN_DATE);
   expect(screen.queryByText(CREATED)).not.toBeInTheDocument();
   fireEvent.mouseOver(date);
   expect(await screen.findByRole('tooltip')).toHaveTextContent(dayjs(CREATED).format('MMM D, YYYY h:mm A'));
});

test('the version expander points down when collapsed and up when expanded', async () => {
   serve([job(10)], [job(10), version(11)]);
   mount();
   await screen.findByText('Notes 10');
   const expander = screen.getByRole('button', { name: 'Expand row' });
   expect(within(expander).getByTestId('ExpandMoreIcon')).toBeInTheDocument();
   fireEvent.click(expander);
   expect(within(await screen.findByRole('button', { name: 'Collapse row' })).getByTestId('ExpandLessIcon')).toBeInTheDocument();
});

test('the page is headed Client jobs', async () => {
   serve([job(10)]);
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Client jobs' })).toBeInTheDocument();
   await screen.findByText('Notes 10');
});

test.each(['agreed_job_amount', 'current_job_total', 'book_rate', 'job_quote_amount'])('%s is shown as right-aligned dollars', async field => {
   serve([job(10, { [field]: '1234.56' })]);
   mount();
   const cell = await screen.findByRole('cell', { name: '$1,234.56' });
   expect(cell).toHaveAttribute('data-field', field);
   expect(cell).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
});

// The sort keys the server accepts, in alphabetical order.
const SORT_KEYS = ['created_at', 'current_job_total', 'customer_job_id', 'customer_name', 'is_job_complete', 'job_description'];
const isSortable = cell => cell.classList.contains('MuiDataGrid-columnHeader--sortable');
const showId = name => {
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   fireEvent.keyDown(toggle, { key: 'Escape' });
};
const lastParams = () => axios.get.mock.calls.at(-1)[1].params;

test('the paged register keeps a shown job ID when the selected business reloads', async () => {
   serve([job(10)]);
   mount();
   await screen.findByText('Notes 10');
   showId('Client job ID');
   expect(header('customer_job_id')).toBeVisible();
   serve([job(20)]);
   fireEvent.click(screen.getByRole('button', { name: 'Choose business' }));
   await screen.findByText('Notes 20');
   expect(header('customer_job_id')).toBeVisible();
});

test('only the columns the server can sort by are sortable, and each sends its own key', async () => {
   serve([job(10)]);
   mount();
   await screen.findByText('Notes 10');
   showId('Client job ID');
   const sortable = screen.getAllByRole('columnheader').filter(isSortable).map(cell => cell.getAttribute('data-field'));
   expect(sortable.sort()).toEqual(SORT_KEYS);
   for (const field of SORT_KEYS) {
      fireEvent.click(header(field));
      await waitFor(() => expect(lastParams()).toMatchObject({ page: 1, sort: field, direction: 'asc' }));
   }
});

test.each(['notes', 'book_rate', 'parent_job_id'])('%s is not sortable and sends no sort param', async field => {
   serve([job(10)]);
   mount();
   await screen.findByText('Notes 10');
   if (field === 'parent_job_id') showId('Parent job ID');
   expect(isSortable(header(field))).toBe(false);
   fireEvent.click(header(field));
   // A sorted read would start on the next timer tick.
   await act(() => new Promise(resolve => setTimeout(resolve, 20)));
   expect(axios.get).toHaveBeenCalledTimes(1);
   expect(lastParams()).not.toHaveProperty('sort');
});

// 25 jobs whose totals are in a different order from their IDs.
const unordered = Array.from({ length: 25 }, (_, index) => job(index + 1, { current_job_total: 1000 + ((index * 7) % 25), customer_id: index + 1000 }));
const idsByTotal = [...unordered].sort((a, b) => a.current_job_total - b.current_job_total).map(row => String(row.customer_job_id));

test.each([
   ['asc', 1, idsByTotal],
   ['desc', 2, [...idsByTotal].reverse()]
])('Current job total sorts %s across the page boundary, in the order the server returns', async (direction, clicks, expected) => {
   // Stands in for the server: sorts the whole list, then cuts the page.
   axios.get.mockImplementation(async (_url, { params }) => {
      const ordered = [...unordered];
      if (params.sort === 'current_job_total') ordered.sort((a, b) => (a.current_job_total - b.current_job_total) * (params.direction === 'desc' ? -1 : 1));
      return registerPage(ordered, params);
   });
   mount();
   await screen.findByText('Notes 1');
   for (let click = 0; click < clicks; click++) {
      fireEvent.click(header('current_job_total'));
      await waitFor(() => expect(lastParams().direction).toBe(click ? 'desc' : 'asc'));
   }
   await waitFor(() => expect(rowIds()).toEqual(expected.slice(0, 20)));
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   await waitFor(() => expect(rowIds()).toEqual(expected.slice(20)));
   expect(lastParams()).toMatchObject({ page: 2, sort: 'current_job_total', direction });
});

test('rows have checkboxes that select without opening the job; a row click still opens Edit', async () => {
   serve([job(10), job(20, { customer_id: 4, customer_name: 'Other client' })]);
   mount();
   await screen.findByText('Notes 10');
   expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toBeInTheDocument();
   expect(screen.getAllByRole('checkbox', { name: 'Select row' })).toHaveLength(2);
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
   await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Unselect row' })).toBeChecked());
   expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
   fireEvent.click(screen.getByText('Notes 10'));
   expect(screen.getByTestId('destination')).toHaveTextContent('/work/jobs/10/edit');
});

const manyJobs = Array.from({ length: 150 }, (_, index) => job(index + 1, { customer_id: index + 1000, customer_name: `Client ${index + 1}` }));
const startExport = async () => {
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Export all matching' }));
};
const readBlob = blob =>
   new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
   });

test('Export all matching fetches every page before saving the file', async () => {
   serve(manyJobs);
   window.URL.createObjectURL = jest.fn(() => 'blob:jobs');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   mount();
   await startExport();
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1));
   expect(axios.get.mock.calls.slice(-2).map(([, options]) => options.params)).toEqual([{ page: 1, limit: 100, search: '' }, { page: 2, limit: 100, search: '' }]);
   const lines = (await readBlob(window.URL.createObjectURL.mock.calls[0][0])).split('\r\n');
   expect(lines).toHaveLength(151);
   expect(lines[0]).toContain('Client name');
   expect(lines[0]).not.toContain('Versions');
   expect(lines[150]).toContain('Client 150');
   // The file keeps the full time and the stored amounts, whatever the cells show.
   expect(lines[150]).toContain(filed(CREATED));
   expect(lines[150]).not.toContain('$');
});

test('Export all matching applies the active column filter to every page', async () => {
   const quotes = [2, 130, 145];
   serve(manyJobs.map(row => ({ ...row, is_quote: quotes.includes(row.customer_job_id) })));
   window.URL.createObjectURL = jest.fn(() => 'blob:jobs');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'is_quote' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'true' } });
   // Only one match is on the page being shown.
   await waitFor(() => expect(rowIds()).toEqual(['2']));
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Export all matching' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1));
   const lines = (await readBlob(window.URL.createObjectURL.mock.calls[0][0])).split('\r\n');
   expect(lines.slice(1).map(line => line.split(',')[0])).toEqual(['Client 2', 'Client 130', 'Client 145']);
});

const captureDownloads = () => {
   window.URL.createObjectURL = jest.fn(() => 'blob:jobs');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
};
const exportCsv = async item => {
   const saved = window.URL.createObjectURL.mock.calls.length;
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: item }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(saved + 1));
   return readBlob(window.URL.createObjectURL.mock.calls.at(-1)[0]);
};
const occurrences = (text, part) => text.split(part).length - 1;

test.each([
   ['=', ['10', '30']],
   ['!=', ['20']]
])('both exports keep the jobs the screen keeps for Current job total %s 250', async (operator, expected) => {
   serve([job(10), job(20, { current_job_total: 99 }), job(30, { current_job_total: '250.00' })]);
   captureDownloads();
   mount();
   await screen.findByText('Notes 10');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'current_job_total' } });
   fireEvent.change(screen.getByRole('combobox', { name: /^Operators?$/ }), { target: { value: operator } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '250' } });
   await waitFor(() => expect(rowIds()).toEqual(expected));
   for (const item of ['Export this page', 'Export all matching']) {
      const csv = await exportCsv(item);
      expect(['10', '20', '30'].filter(id => csv.includes(`Notes ${id}`))).toEqual(expected);
   }
});

test.each([
   ['only the parent', [job(10)]],
   ['the parent and one version', [job(10), version(11)]]
])('Export this page includes each expanded version once when the register returns %s', async (_, register) => {
   serve(register, [job(10), version(11), version(12)]);
   captureDownloads();
   mount();
   await screen.findByText('Notes 10');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await screen.findByText('Notes 12');
   const csv = await exportCsv('Export this page');
   for (const id of [10, 11, 12]) expect(occurrences(csv, `Notes ${id}`)).toBe(1);
});

test('Export all matching saves only the rows the search returns, not the expanded versions', async () => {
   // The search matches the parent and none of its versions.
   serve([job(10)], [job(10), version(11), version(12)]);
   captureDownloads();
   mount();
   await screen.findByText('Notes 10');
   fireEvent.change(screen.getByRole('textbox', { name: 'Search jobs' }), { target: { value: 'Notes 10' } });
   await waitFor(() => expect(axios.get.mock.calls.at(-1)[1].params.search).toBe('Notes 10'));
   await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   await screen.findByText('Notes 12');
   const csv = await exportCsv('Export all matching');
   expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ page: 1, limit: 100, search: 'Notes 10' });
   expect(csv.split('\r\n')).toHaveLength(2);
   expect(occurrences(csv, 'Notes 10')).toBe(1);
   expect(csv).not.toContain('Notes 11');
   expect(csv).not.toContain('Notes 12');
});

test.each(['Export this page', 'Export all matching'])('%s keeps the listed job IDs with Columns untouched', async item => {
   serve([version(11)]);
   captureDownloads();
   mount();
   await screen.findByText('Notes 11');
   expect(screen.queryByRole('columnheader', { name: 'Client job ID' })).not.toBeInTheDocument();
   const csv = await exportCsv(item);
   const [headings, row] = csv.trim().split('\r\n');
   // Dates can contain a quoted comma, so match the final two columns together.
   expect(headings).toMatch(/,Client job ID,Parent job ID$/);
   expect(row).toMatch(/,11,10$/);
   expect(headings).not.toMatch(/Versions|Client ID/);
});

test.each(['Export this page', 'Export all matching'])('%s keeps the times that tell two records of one day apart', async item => {
   const later = '2026-05-22T19:45:00.000Z';
   serve([job(10), job(20, { customer_id: 4, created_at: later })]);
   captureDownloads();
   mount();
   await screen.findByText('Notes 10');
   const csv = await exportCsv(item);
   expect(csv).toContain(filed(CREATED));
   expect(csv).toContain(filed(later));
});

test('a repeated final page with a stale total ends the export without saving a file', async () => {
   // The list holds 150 jobs but reports 200, and repeats its last page.
   axios.get.mockImplementation(async (_url, { params }) => {
      const reply = registerPage(manyJobs, { ...params, page: Math.min(params.page, Math.ceil(manyJobs.length / params.limit)) });
      reply.data.accountJobsList.activeJobData.pagination.totalItems = 200;
      return reply;
   });
   captureDownloads();
   mount();
   await startExport();
   expect(await screen.findByRole('alert')).toHaveTextContent('The list changed during the export, so no file was saved.');
   expect(axios.get.mock.calls.filter(([, options]) => options.params.limit === 100).map(([, options]) => options.params.page)).toEqual([1, 2, 3]);
   expect(window.URL.createObjectURL).not.toHaveBeenCalled();
});

test.each([
   ['no', undefined],
   ['a null', null]
])('a later export page with %s total ends the export without saving a file', async (_, totalItems) => {
   axios.get.mockImplementation(async (_url, { params }) => {
      const reply = registerPage(manyJobs, params);
      // The second export page is empty and reports no usable total.
      if (params.limit === 100 && params.page === 2) reply.data.accountJobsList.activeJobData = { activeJobs: [], pagination: { totalItems } };
      return reply;
   });
   captureDownloads();
   mount();
   await startExport();
   expect(await screen.findByRole('alert')).toHaveTextContent('The list changed during the export, so no file was saved.');
   expect(window.URL.createObjectURL).not.toHaveBeenCalled();
});

test.each([
   ['repeats the first under a lower total', 1, 100],
   ['holds the remaining jobs but reports no total', 2, undefined],
   ['holds the remaining jobs under a higher total', 2, 151]
])('a later export page that %s ends the export without saving a file', async (_, served, totalItems) => {
   axios.get.mockImplementation(async (_url, { params }) => {
      const later = params.limit === 100 && params.page === 2;
      const reply = registerPage(manyJobs, later ? { ...params, page: served } : params);
      if (later) reply.data.accountJobsList.activeJobData.pagination.totalItems = totalItems;
      return reply;
   });
   captureDownloads();
   mount();
   await startExport();
   expect(await screen.findByRole('alert')).toHaveTextContent('The list changed during the export, so no file was saved.');
   expect(axios.get.mock.calls.filter(([, options]) => options.params.limit === 100)).toHaveLength(2);
   expect(window.URL.createObjectURL).not.toHaveBeenCalled();
});

test('a later export page that takes the list past its total ends the export without saving a file', async () => {
   // Both export pages report 101 jobs, and the second brings the count to 102.
   axios.get.mockImplementation(async (_url, { params }) => {
      const reply = registerPage(manyJobs.slice(0, 102), params);
      reply.data.accountJobsList.activeJobData.pagination.totalItems = 101;
      return reply;
   });
   captureDownloads();
   mount();
   await startExport();
   expect(await screen.findByRole('alert')).toHaveTextContent('The list changed during the export, so no file was saved.');
   expect(axios.get.mock.calls.filter(([, options]) => options.params.limit === 100).map(([, options]) => options.params.page)).toEqual([1, 2]);
   expect(window.URL.createObjectURL).not.toHaveBeenCalled();
});

test('filtering Created at by the displayed month matches on every page and in the export', async () => {
   // Mid-month times, so the month is the same in every time zone.
   const may = [2, 23, 130];
   serve(manyJobs.map(row => ({ ...row, created_at: may.includes(row.customer_job_id) ? '2026-05-15T12:00:00.000Z' : '2026-01-15T12:00:00.000Z' })));
   captureDownloads();
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'created_at' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'May' } });
   await waitFor(() => expect(rowIds()).toEqual(['2']));
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   await waitFor(() => expect(rowIds()).toEqual(['23']));
   const csv = await exportCsv('Export all matching');
   expect(csv.split('\r\n').slice(1).map(line => line.split(',')[0])).toEqual(['Client 2', 'Client 23', 'Client 130']);
});

test.each([
   ['07:30 PM', ['2'], [2, 130]],
   ['Nov 15, 2026', ['2', '3'], [2, 3, 130, 140]]
])('filtering Created at by "%s" matches on screen and in the export, with two times on one day', async (value, shown, exported) => {
   // Local times, so each falls on the same day in every time zone.
   const morning = dayjs('2026-11-15T09:15:00').toISOString();
   const evening = dayjs('2026-11-15T19:30:00').toISOString();
   const otherDay = dayjs('2026-01-15T12:00:00').toISOString();
   const times = { 2: evening, 3: morning, 130: evening, 140: morning };
   serve(manyJobs.map(row => ({ ...row, created_at: times[row.customer_job_id] || otherDay })));
   captureDownloads();
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'created_at' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value } });
   await waitFor(() => expect(rowIds()).toEqual(shown));
   const csv = await exportCsv('Export all matching');
   expect(csv.split('\r\n').slice(1).map(line => line.split(',')[0])).toEqual(exported.map(id => `Client ${id}`));
});

const selectedBoxes = () => screen.queryAllByRole('checkbox', { name: 'Unselect row' });
const selectThenPage = async () => {
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
   await waitFor(() => expect(selectedBoxes()).toHaveLength(1));
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   await screen.findByText('Notes 21');
};

test('sorting from page two requests page one with the chosen sort key', async () => {
   serve(manyJobs);
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   await screen.findByText('Notes 21');
   expect(lastParams().page).toBe(2);
   fireEvent.click(header('customer_name'));
   await waitFor(() => expect(lastParams()).toMatchObject({ page: 1, sort: 'customer_name', direction: 'asc' }));
   // No sorted read ever asked for the page that was being shown.
   expect(axios.get.mock.calls.filter(([, options]) => options.params.sort).map(([, options]) => options.params.page)).toEqual([1]);
});

test('a selection is kept after visiting another page', async () => {
   serve(manyJobs);
   mount();
   await selectThenPage();
   expect(selectedBoxes()).toHaveLength(0);
   fireEvent.click(screen.getByRole('button', { name: 'Go to previous page' }));
   await screen.findByText('Notes 1');
   await waitFor(() => expect(selectedBoxes()).toHaveLength(1));
   expect(screen.getAllByRole('row').find(row => row.getAttribute('data-id') === '1')).toContainElement(selectedBoxes()[0]);
});

test('Export this page still lists the page when the selection is on another one', async () => {
   serve(manyJobs);
   captureDownloads();
   mount();
   await selectThenPage();
   const csv = await exportCsv('Export this page');
   expect(csv).toContain('Notes 21');
   expect(csv).toContain('Notes 40');
});

test('a new search clears the selection', async () => {
   serve(manyJobs);
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
   await waitFor(() => expect(selectedBoxes()).toHaveLength(1));
   // The stand-in server returns the same rows, so only the reset can clear it.
   fireEvent.change(screen.getByRole('textbox', { name: 'Search jobs' }), { target: { value: 'Client' } });
   await waitFor(() => expect(axios.get.mock.calls.at(-1)[1].params.search).toBe('Client'));
   await waitFor(() => expect(selectedBoxes()).toHaveLength(0));
});

test('another business clears the selection', async () => {
   serve(manyJobs);
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
   await waitFor(() => expect(selectedBoxes()).toHaveLength(1));
   fireEvent.click(screen.getByRole('button', { name: 'Choose business' }));
   await waitFor(() => expect(axios.get.mock.calls.at(-1)[1].params.entityId).toBe(9));
   await waitFor(() => expect(selectedBoxes()).toHaveLength(0));
});

test('the one business picker sits in the page header, and choosing a business reads page one for it', async () => {
   serve(manyJobs);
   mount();
   await screen.findByText('Notes 1');
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   await screen.findByText('Notes 21');
   // `getByRole` fails if a second picker is left anywhere on the page.
   const picker = screen.getByRole('button', { name: 'Choose business' });
   // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
   expect(screen.getByRole('heading', { level: 1, name: 'Client jobs' }).parentElement.parentElement).toContainElement(picker);
   // eslint-disable-next-line testing-library/no-node-access -- Check the grid layout and its surrounding containers.
   expect(document.querySelector('.MuiDataGrid-toolbarContainer')).not.toContainElement(picker);
   fireEvent.click(picker);
   await waitFor(() => expect(lastParams()).toMatchObject({ page: 1, entityId: 9 }));
   // No read for the chosen business ever asked for the page that was being shown.
   expect(axios.get.mock.calls.filter(([, options]) => options.params.entityId).map(([, options]) => options.params.page)).toEqual([1]);
});

test('a failed export page saves no partial file', async () => {
   axios.get.mockImplementation(async (_url, options) => {
      if (options.params.page === 2) throw new Error('Offline');
      return registerPage(manyJobs, options.params);
   });
   window.URL.createObjectURL = jest.fn();
   mount();
   await startExport();
   expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
   expect(window.URL.createObjectURL).not.toHaveBeenCalled();
});

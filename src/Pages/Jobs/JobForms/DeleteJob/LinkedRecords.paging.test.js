import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../../../App';
import DeleteJob from './DeleteJob';
import DeleteJobCategory from './DeleteJobCategory';
import DeleteJobTypes from './DeleteJobTypes';
import { deleteJobCategory, deleteJobType } from '../../../../Services/ApiCalls/DeleteCalls';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJobCategory: jest.fn(), deleteJobType: jest.fn() }));
jest.mock('../../../../Components/DataGrids/DataGrid', () => ({ title, tableData }) => <div>{`${title}: ${tableData.rows.length} rows`}</div>);

const range = (count, build) => Array.from({ length: count }, (_, index) => build(index + 1));
const mount = page =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
      </MemoryRouter>
   );

const jobs = range(250, id => ({ customer_job_id: id, customer_id: id }));
const jobsPage = ({ page, limit }) => ({ data: { accountJobsList: { activeJobData: { activeJobs: jobs.slice((page - 1) * limit, page * limit), pagination: { totalItems: jobs.length } } } } });

describe.each([
   ['category', 'categoryId', <DeleteJobCategory customerData={{}} jobCategoryData={{ customer_job_category_id: 1, customer_job_category: 'Tax' }} />, 'Delete job category “Tax”'],
   ['job type', 'jobTypeId', <DeleteJobTypes customerData={{}} jobTypeData={{ job_type_id: 1, job_description: 'Return' }} />, 'Delete job type “Return”']
])('linked jobs on the %s screen', (_, kind, page, confirmTitle) => {
   test('load past the first 100 until all are listed', async () => {
      axios.get.mockImplementation(async (_url, options) => jobsPage(options.params));
      mount(page);
      expect(await screen.findByText('Showing 100 of 250 linked jobs.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByText('Showing 200 of 250 linked jobs.')).toBeInTheDocument();
      expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ [kind]: 1, page: 2, limit: 100 });
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByText('Showing 250 of 250 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 250 rows')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Load more linked jobs' })).not.toBeInTheDocument();
   });

   test('a failed page keeps the listed jobs and can be tried again', async () => {
      axios.get.mockImplementation(async (_url, options) => jobsPage(options.params));
      mount(page);
      await screen.findByText('Showing 100 of 250 linked jobs.');
      axios.get.mockRejectedValueOnce(new Error('Offline'));
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load more linked jobs.');
      expect(screen.getByText('Linked Jobs: 100 rows')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByText('Showing 200 of 250 linked jobs.')).toBeInTheDocument();
   });

   test('a page with nothing new keeps the listed jobs and offers Retry for that page', async () => {
      axios.get.mockImplementation(async (_url, options) => jobsPage(options.params));
      mount(page);
      await screen.findByText('Showing 100 of 250 linked jobs.');
      // The second page repeats the first, under the same total.
      axios.get.mockImplementationOnce(async (_url, options) => jobsPage({ ...options.params, page: 1 }));
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(screen.getByText('Showing 100 of 250 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 100 rows')).toBeInTheDocument();
      fireEvent.click(retry);
      expect(await screen.findByText('Showing 200 of 250 linked jobs.')).toBeInTheDocument();
      expect(axios.get.mock.calls.at(-1)[1].params.page).toBe(2);
      expect(screen.getByRole('button', { name: 'Load more linked jobs' })).toBeEnabled();
   });

   const deleteButton = () => screen.getByRole('button', { name: /^Delete job (category|type)$/ });
   const reply = (activeJobs, totalItems) =>({ data: { accountJobsList: { activeJobData: { activeJobs, pagination: { totalItems } } } } });

   test('an empty first page short of its total offers Retry, which reads page 1 again', async () => {
      axios.get.mockImplementation(async (_url, options) => jobsPage(options.params));
      axios.get.mockResolvedValueOnce(reply([], 250));
      mount(page);
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(screen.getByText('Showing 0 of 250 linked jobs.')).toBeInTheDocument();
      expect(deleteButton()).toBeDisabled();
      fireEvent.click(retry);
      expect(await screen.findByText('Showing 100 of 250 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 100 rows')).toBeInTheDocument();
      expect(axios.get.mock.calls.map(([, options]) => options.params.page)).toEqual([1, 1]);
      expect(screen.getByRole('button', { name: 'Load more linked jobs' })).toBeEnabled();
      expect(deleteButton()).toBeDisabled();
   });

   test('an empty retry with no total keeps the count, Delete disabled and page 1 next', async () => {
      axios.get.mockResolvedValueOnce(reply([], 250)).mockResolvedValue(reply([], undefined));
      mount(page);
      fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled());
      expect(screen.getByText('Showing 0 of 250 linked jobs.')).toBeInTheDocument();
      expect(deleteButton()).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled());
      expect(axios.get.mock.calls.map(([, options]) => options.params.page)).toEqual([1, 1, 1]);
   });

   test.each([
      ['a repeated', jobs.slice(0, 100)],
      ['an empty', []]
   ])('%s later page with no total keeps the count, and Retry asks for that page again', async (_name, activeJobs) => {
      axios.get.mockImplementation(async (_url, options) => jobsPage(options.params));
      mount(page);
      await screen.findByText('Showing 100 of 250 linked jobs.');
      axios.get.mockResolvedValueOnce(reply(activeJobs, undefined));
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(screen.getByText('Showing 100 of 250 linked jobs.')).toBeInTheDocument();
      fireEvent.click(retry);
      expect(await screen.findByText('Showing 200 of 250 linked jobs.')).toBeInTheDocument();
      expect(axios.get.mock.calls.map(([, options]) => options.params.page)).toEqual([1, 2, 2]);
   });

   test('Delete is enabled once the lookup reports no linked jobs', async () => {
      axios.get.mockResolvedValue(reply([], 0));
      mount(page);
      await waitFor(() => expect(screen.queryByText('Loading linked jobs…')).not.toBeInTheDocument());
      expect(deleteButton()).toBeEnabled();
   });

   // Opens the confirmation while the lookup is pending, then answers the lookup.
   const confirmBeforeTheLookupAnswers = async answer => {
      let finish;
      axios.get.mockImplementation(() => new Promise(resolve => (finish = resolve)));
      mount(page);
      fireEvent.click(deleteButton());
      const confirm = within(screen.getByRole('dialog', { name: confirmTitle })).getByRole('button', { name: /^Delete job (category|type)$/ });
      expect(confirm).toBeEnabled();
      await act(async () => finish(answer));
      return confirm;
   };

   test('a lookup reporting links after the confirmation opens disables it, and nothing is deleted', async () => {
      const confirm = await confirmBeforeTheLookupAnswers(reply([], 250));
      expect(confirm).toBeDisabled();
      fireEvent.click(confirm);
      expect(deleteJobCategory).not.toHaveBeenCalled();
      expect(deleteJobType).not.toHaveBeenCalled();
   });

   test('a lookup reporting no links after the confirmation opens leaves it able to delete', async () => {
      const remove = kind === 'categoryId' ? deleteJobCategory : deleteJobType;
      remove.mockResolvedValue({ status: 500, message: 'Refused' });
      const confirm = await confirmBeforeTheLookupAnswers(reply([], 0));
      fireEvent.click(confirm);
      expect(await screen.findByText('Refused')).toBeInTheDocument();
      expect(remove).toHaveBeenCalledTimes(1);
   });

   test('a stalled page whose revised total is below 100 still shows the count and Retry', async () => {
      axios.get.mockResolvedValue(reply(jobs.slice(0, 80), 150));
      mount(page);
      await screen.findByText('Showing 80 of 150 linked jobs.');
      axios.get.mockResolvedValue(reply(jobs.slice(0, 80), 90));
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByRole('button', { name: 'Retry' })).toBeEnabled();
      expect(screen.getByText('Showing 80 of 90 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 80 rows')).toBeInTheDocument();
   });

   test('a job repeated within a later page is listed once', async () => {
      axios.get.mockResolvedValueOnce(reply(jobs.slice(0, 100), 102)).mockResolvedValueOnce(reply([jobs[100], jobs[100]], 102));
      mount(page);
      await screen.findByText('Showing 100 of 102 linked jobs.');
      fireEvent.click(screen.getByRole('button', { name: 'Load more linked jobs' }));
      expect(await screen.findByText('Showing 101 of 102 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 101 rows')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Load more linked jobs' })).toBeEnabled();
   });

   test('a job repeated within the first page is listed once', async () => {
      axios.get.mockResolvedValue(reply([...jobs.slice(0, 99), jobs[0]], 100));
      mount(page);
      expect(await screen.findByText('Showing 99 of 100 linked jobs.')).toBeInTheDocument();
      expect(screen.getByText('Linked Jobs: 99 rows')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Load more linked jobs' })).toBeEnabled();
   });
});

const transactions = range(150, id => ({ transaction_id: id, customer_id: 3, customer_job_id: id % 2 ? 9 : 10 }));
const jobData = { customer_job_id: 9, customer_id: 3, dependencies: { transactions: transactions.slice(0, 100), writeoffs: [], paymentsCount: 0 } };
const deleteJobPage = (data, extra) => {
   const customerData = { teamMembersList: { activeUserData: { activeUsers: [] } }, customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } }, ...extra };
   return mount(<DeleteJob customerData={customerData} setCustomerData={() => {}} jobData={data} />);
};
const history = {
   status: 200,
   customerJobData: { customerJobs: [{ customer_job_id: 9 }, { customer_job_id: 10, parent_job_id: 9 }, { customer_job_id: 50 }] },
   customerTransactionData: { customerTransactions: [...transactions, { transaction_id: 900, customer_id: 3, customer_job_id: 50 }] }
};

const withTotal = total => ({ ...jobData, dependencies: { ...jobData.dependencies, transactionsCount: total } });
const onlyFirst100 = { ...history, customerTransactionData: { customerTransactions: transactions.slice(0, 100) } };
const loadAll = async () => fireEvent.click(await screen.findByRole('button', { name: 'Load all linked transactions' }));
const loadButton = () => screen.queryByRole('button', { name: 'Load all linked transactions' });

// The paged transaction list covers every job, so other jobs' records are mixed in.
const elsewhere = range(150, id => ({ transaction_id: 1000 + id, customer_id: 4, customer_job_id: 50 }));
const everyTransaction = [...transactions.slice(0, 115), ...elsewhere, ...transactions.slice(115, 130)];
const transactionPage = (list, { page, limit }) => ({
   data: { status: 200, transactionsList: { activeTransactionsData: { activeTransactions: list.slice((page - 1) * limit, page * limit), pagination: { totalItems: list.length } } } }
});
const isTransactionList = url => url.includes('/transactions/getTransactions/');
const serve = (profile, list = []) => axios.get.mockImplementation(async (url, options) => (isTransactionList(url) ? transactionPage(list, options.params) : { data: profile }));
const listCalls = () => axios.get.mock.calls.filter(([url]) => isTransactionList(url)).map(([, options]) => options.params);

beforeEach(() => axios.get.mockReset());
afterEach(() => jest.restoreAllMocks());

test('linked transactions load past 100 across every version of the job', async () => {
   serve(history);
   deleteJobPage(withTotal(150));
   expect(await screen.findByText('Linked Transactions: 100 rows')).toBeInTheDocument();
   expect(screen.getByText('Showing 100 of 150 linked transactions.')).toBeInTheDocument();
   await loadAll();
   expect(await screen.findByText('Showing 150 of 150 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 150 rows')).toBeInTheDocument();
   expect(loadButton()).not.toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(listCalls()).toHaveLength(0);
});

test('when the client history stops at 100 of 130, the transaction list supplies the final 30', async () => {
   serve(onlyFirst100, everyTransaction);
   deleteJobPage(withTotal(130));
   await loadAll();
   expect(await screen.findByText('Showing 130 of 130 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 130 rows')).toBeInTheDocument();
   expect(listCalls()).toEqual([1, 2, 3].map(page => ({ page, limit: 100 })));
   expect(loadButton()).not.toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a failed transaction page keeps the loaded rows and can be tried again', async () => {
   let fail = true;
   axios.get.mockImplementation(async (url, options) => {
      if (!isTransactionList(url)) return { data: onlyFirst100 };
      if (fail && options.params.page === 3) throw new Error('Offline');
      return transactionPage(everyTransaction, options.params);
   });
   jest.spyOn(console, 'error').mockImplementation(() => {});
   deleteJobPage(withTotal(130));
   await loadAll();
   expect(await screen.findByText('Unable to load all linked transactions. Try again.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 115 rows')).toBeInTheDocument();
   expect(screen.getByText('Showing 115 of 130 linked transactions.')).toBeInTheDocument();
   fail = false;
   await loadAll();
   expect(await screen.findByText('Showing 130 of 130 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 130 rows')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a repeated transaction page ends the read, is reported as incomplete and can be tried again', async () => {
   // Every page repeats the first, under a total that is never reached.
   axios.get.mockImplementation(async (url, options) => {
      if (!isTransactionList(url)) return { data: onlyFirst100 };
      const reply = transactionPage(everyTransaction, { ...options.params, page: 1 });
      reply.data.transactionsList.activeTransactionsData.pagination.totalItems = 5000;
      return reply;
   });
   deleteJobPage(withTotal(130));
   await loadAll();
   expect(await screen.findByRole('alert')).toHaveTextContent('This list is incomplete: only 100 of 130 linked transactions could be loaded.');
   expect(listCalls()).toHaveLength(2);
   expect(loadButton()).toBeEnabled();
});

test('a total that neither read can reach is reported as incomplete', async () => {
   serve(history, transactions);
   deleteJobPage(withTotal(175));
   await loadAll();
   expect(await screen.findByRole('alert')).toHaveTextContent('only 150 of 175 linked transactions');
   expect(screen.getByText('Linked Transactions: 150 rows')).toBeInTheDocument();
   expect(listCalls()).toHaveLength(2);
});

test('without a total, the same 100 transactions are never called complete', async () => {
   serve(onlyFirst100, transactions.slice(0, 100));
   deleteJobPage(jobData);
   await loadAll();
   expect(await screen.findByRole('alert')).toHaveTextContent('This list may be incomplete: no further linked transactions were returned.');
   expect(screen.getByText('Showing 100 linked transactions.')).toBeInTheDocument();
   expect(screen.queryByText(/of 100 linked transactions/)).not.toBeInTheDocument();
   expect(listCalls()).toHaveLength(2);
   expect(loadButton()).toBeEnabled();
});

test('without a total, a 101st transaction in the transaction list is reached', async () => {
   // A whole page of other jobs' records comes before it.
   serve(onlyFirst100, [...transactions.slice(0, 100), ...elsewhere, transactions[100]]);
   deleteJobPage(jobData);
   await loadAll();
   expect(await screen.findByText('Showing 101 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 101 rows')).toBeInTheDocument();
   expect(await screen.findByRole('alert')).toHaveTextContent('This list may be incomplete: no total was reported');
   expect(listCalls()).toEqual([1, 2, 3, 4].map(page => ({ page, limit: 100 })));
   expect(loadButton()).toBeEnabled();
});

test('100 transactions from the client data, with no total, still lead to the 101st', async () => {
   const own = range(101, id => ({ transaction_id: id, customer_id: 3, customer_job_id: 9 }));
   serve({ ...history, customerTransactionData: { customerTransactions: own.slice(0, 100) } }, own);
   deleteJobPage({ customer_job_id: 9, customer_id: 3 }, { transactionsList: { activeTransactionsData: { grid: { rows: own.slice(0, 100) } } } });
   expect(await screen.findByText('Linked Transactions: 100 rows')).toBeInTheDocument();
   await loadAll();
   expect(await screen.findByText('Showing 101 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 101 rows')).toBeInTheDocument();
});

test('without a total, further transactions are listed but not called complete', async () => {
   serve(history, transactions);
   deleteJobPage(jobData);
   await loadAll();
   expect(await screen.findByRole('alert')).toHaveTextContent('This list may be incomplete: no total was reported');
   expect(screen.getByText('Showing 150 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 150 rows')).toBeInTheDocument();
});

test('without a transaction history in the client data, a 101st transaction in the transaction list is reached', async () => {
   serve({ ...history, customerTransactionData: undefined }, [...transactions.slice(0, 100), ...elsewhere, transactions[100]]);
   deleteJobPage(jobData);
   await loadAll();
   expect(await screen.findByText('Showing 101 linked transactions.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 101 rows')).toBeInTheDocument();
   expect(listCalls()).toEqual([1, 2, 3, 4].map(page => ({ page, limit: 100 })));
   expect(screen.queryByText('Unable to load all linked transactions. Try again.')).not.toBeInTheDocument();
});

test('a transaction list reply without records is reported and the listed transactions stay', async () => {
   axios.get.mockResolvedValue({ data: { ...history, customerTransactionData: undefined } });
   deleteJobPage(jobData);
   fireEvent.click(await screen.findByRole('button', { name: 'Load all linked transactions' }));
   expect(await screen.findByText('Unable to load all linked transactions. Try again.')).toBeInTheDocument();
   expect(screen.getByText('Linked Transactions: 100 rows')).toBeInTheDocument();
   await waitFor(() => expect(screen.getByRole('button', { name: 'Load all linked transactions' })).toBeEnabled());
});

test('fewer than 100 linked transactions need no further load', async () => {
   deleteJobPage({ ...jobData, dependencies: { ...jobData.dependencies, transactions: transactions.slice(0, 3) } });
   expect(await screen.findByText('Linked Transactions: 3 rows')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Load all linked transactions' })).not.toBeInTheDocument();
});

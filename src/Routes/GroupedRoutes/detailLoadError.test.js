import { fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../App';
import { fetchSingleJobType, fetchSingleJobCategory, fetchSinglePayment, fetchCustomerProfileInformation } from '../../Services/ApiCalls/FetchCalls';
import JobTypeSubRoutes from './JobRoutes/JobTypeSubRoutes';
import JobCategorySubRoutes from './JobRoutes/JobCategorySubRoutes';
import PaymentSubRoutes from './TransactionRoutes/PaymentSubRoutes';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/FetchCalls', () => ({
   fetchSingleJobType: jest.fn(),
   fetchSingleJobCategory: jest.fn(),
   fetchSinglePayment: jest.fn(),
   fetchCustomerProfileInformation: jest.fn()
}));
jest.mock('../../Pages/Jobs/JobForms/EditJob/EditJobTypes', () => () => null);
jest.mock('../../Pages/Jobs/JobForms/EditJob/EditJobCategory', () => () => null);
jest.mock('../../Pages/Jobs/JobForms/DeleteJob/DeleteJobTypes', () => ({ jobTypeData }) => <div>{jobTypeData.name}</div>);
jest.mock('../../Pages/Jobs/JobForms/DeleteJob/DeleteJobCategory', () => ({ jobCategoryData }) => <div>{jobCategoryData.name}</div>);
jest.mock('../../Pages/Transactions/TransactionForms/ReversePayment/ReversePayment', () => () => null);
jest.mock('../../Pages/Transactions/TransactionForms/DeleteTransaction/DeletePayment', () => ({ paymentData, customerProfileData }) => (
   <div>{paymentData.name} {customerProfileData.name}</div>
));
jest.mock('../../Components/ReceiptApplicationNotice', () => () => null);

const payment = { activePaymentData: { activePayments: [{ name: 'Loaded payment' }] } };
const paymentCase = {
   Page: PaymentSubRoutes, base: '/transactions/customerPayments', initial: 'reversePayment', tab: 'Delete payment',
   fetchRecord: fetchSinglePayment, record: payment, expected: 'Loaded payment Loaded client', rowData: { payment_id: 42, customer_id: 77 }
};
const cases = [
   {
      Page: JobTypeSubRoutes, base: '/jobs/jobTypesList', initial: 'editJobType', tab: 'Delete job type',
      fetchRecord: fetchSingleJobType, record: { activeJobData: { activeJobs: [{ name: 'Loaded type' }] } },
      expected: 'Loaded type', rowData: { job_type_id: 42 }
   },
   {
      Page: JobCategorySubRoutes, base: '/jobs/jobCategoriesList', initial: 'editJobCategory', tab: 'Delete job category',
      fetchRecord: fetchSingleJobCategory, record: { activeJobCategoriesData: { activeJobCategory: [{ name: 'Loaded category' }] } },
      expected: 'Loaded category', rowData: { customer_job_category_id: 42 }
   },
   paymentCase,
   { ...paymentCase, initial: 'deletePayment', profileFailure: true }
];

function renderPage({ Page, base, initial, rowData }) {
   window.history.replaceState({ usr: { rowData } }, '', base + '/' + initial);
   render(
      <BrowserRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'admin' } }}>
            <Routes><Route path={base + '/*'} element={<Page />} /></Routes>
         </context.Provider>
      </BrowserRouter>
   );
}

afterEach(() => jest.restoreAllMocks());

test.each(cases)('$base/$initial keeps navigation and recovers on Retry', async ({
   Page, base, initial, tab, fetchRecord, record, expected, rowData, profileFailure
}) => {
   const failure = { status: 503, message: 'Temporarily unavailable' };
   fetchRecord.mockResolvedValue(record);
   fetchCustomerProfileInformation.mockResolvedValue({ name: 'Loaded client' });
   let rejectRetry;
   const retry = new Promise((resolve, reject) => { rejectRetry = reject; });
   (profileFailure ? fetchCustomerProfileInformation : fetchRecord)
      .mockResolvedValueOnce(failure)
      .mockReturnValueOnce(retry);

   // jsdom retains history state by reference. Browsers serialize it on pushState.
   const pushState = window.history.pushState.bind(window.history);
   jest.spyOn(window.history, 'pushState').mockImplementation((state, title, url) =>
      pushState(JSON.parse(JSON.stringify(state)), title, url)
   );
   renderPage({ Page, base, initial, rowData });

   expect(await screen.findByRole('alert')).toHaveTextContent(failure.message);
   fireEvent.click(screen.getByRole('tab', { name: tab }));
   expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(screen.getByRole('status')).toHaveTextContent('Loading');
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.getByRole('tab', { name: tab })).toBeVisible();
   rejectRetry(new Error('Unexpected failure'));
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load');
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText(expected)).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchRecord).toHaveBeenCalledTimes(3);
   expect(fetchRecord).toHaveBeenLastCalledWith(42, 1, 2, undefined);
   const expectedProfileLoads = Page === PaymentSubRoutes ? (profileFailure ? 3 : 1) : 0;
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(expectedProfileLoads);
});

test('loads a payment without a client ID', async () => {
   fetchSinglePayment.mockResolvedValue(payment);
   renderPage({ ...paymentCase, initial: 'deletePayment', rowData: { payment_id: 42 } });

   expect(screen.getByRole('status')).toHaveTextContent('Loading payment');
   expect(await screen.findByText('Loaded payment')).toBeVisible();
   expect(fetchSinglePayment).toHaveBeenCalledWith(42, 1, 2, undefined);
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();
});

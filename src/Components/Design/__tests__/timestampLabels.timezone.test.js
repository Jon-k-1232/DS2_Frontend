/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../../App';
import EmployeeTrackerDashboard from '../../../Pages/Transactions/TransactionGrids/EmployeeTrackerDashboard';
import PossibleDuplicates from '../../../Pages/Transactions/Duplicates/PossibleDuplicates';
import ReceiptDetailPage from '../../../Pages/Payments/ReceiptDetailPage';
import { fetchOutstandingTimesheetCounts, fetchAllEmployeeTimesheetsByID } from '../../../Services/ApiCalls/FetchCalls';
import { duplicatesCall } from '../../../Services/ApiCalls/LedgerReviewCalls';
import { receiptCall } from '../../../Services/ApiCalls/ReceiptCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchOutstandingTimesheetCounts: jest.fn(), fetchAllEmployeeTimesheetsByID: jest.fn() }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ downloadTimeTrackerByName: jest.fn() }));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ duplicatesCall: jest.fn() }));
jest.mock('../../../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn(), receiptError: e => e.message }));

// A calendar date as the server sends it, and an instant that is still the previous evening in Phoenix.
const DAY = '2026-11-20T00:00:00.000Z';
const CREATED = '2026-11-20T02:30:00.000Z';
const TIME = 'November 19, 2026 07:30 PM';

const signedIn = (page, path = '/') => render(
   <MemoryRouter initialEntries={[path]}>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'admin' } }}>{page}</context.Provider>
   </MemoryRouter>
);
const closed = () => waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
const expectTimeTooltip = async label => {
   fireEvent.mouseOver(label);
   expect(await screen.findByRole('tooltip')).toHaveTextContent(TIME);
   fireEvent.mouseLeave(label);
   await closed();

   expect(label).toHaveAttribute('tabindex', '0');
   fireEvent.keyDown(document.body, { key: 'Tab' });
   act(() => label.focus());
   expect(await screen.findByRole('tooltip')).toHaveTextContent(TIME);
   act(() => label.blur());
   await closed();
};
const expectNoTooltip = async element => {
   expect(element.querySelector('.ds2-date')).toBeNull();
   fireEvent.mouseOver(element);
   // Longer than the tooltip's opening delay.
   await act(() => new Promise(resolve => setTimeout(resolve, 200)));
   expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
};

test('runs west of UTC', () => {
   expect(new Date(DAY).getTimezoneOffset()).toBe(420);
});

test('a tracker upload shows its time; the tracker period beside it has none', async () => {
   // Fixed clock, so the upload (Nov 19, 2026 in Phoenix) is always a past month: the group is the upload month.
   const RealDate = Date;
   global.Date = class extends RealDate {
      constructor(...args) {
         if (args.length) super(...args);
         else super('2026-12-15T19:00:00.000Z');
      }
      static now() {
         return new RealDate('2026-12-15T19:00:00.000Z').getTime();
      }
   };
   try {
      fetchOutstandingTimesheetCounts.mockResolvedValue({ timesheetsByEmployees: [{ user_id: 4, display_name: 'Pat Lee', trackers_by_month: 0, trackers_to_date: 1 }] });
      fetchAllEmployeeTimesheetsByID.mockResolvedValue({ allEmployeeTimesheets: [{ timesheet_name: 'pat.xlsx', time_tracker_start_date: '2020-11-01T00:00:00.000Z', time_tracker_end_date: '2020-11-15T00:00:00.000Z', created_at: CREATED }] });
      signedIn(<EmployeeTrackerDashboard />);
      fireEvent.click(await screen.findByText('Pat Lee'));
      fireEvent.click(await screen.findByText('November 2026'));

      await expectNoTooltip(screen.getByText('Period Nov 1, 2020 – Nov 15, 2020'));
      await expectTimeTooltip(screen.getByText('Nov 19, 2026'));
   } finally {
      global.Date = RealDate;
   }
});

test('a duplicate without its own date shows its creation time; a dated record has none', async () => {
   duplicatesCall.mockResolvedValue({ status: 200, duplicates: [{ duplicate_id: 3, customer_name: 'Client Nine', kind: 'payment', record_id: 8, canonical_id: 7, status: 'open', reason: 'Matching check',
      record: { payment_amount: -100, created_at: CREATED }, canonical: { payment_amount: -100, payment_date: DAY, created_at: CREATED } }] });
   signedIn(<PossibleDuplicates />);
   const created = await screen.findByText('Nov 19, 2026');

   await expectNoTooltip(screen.getByText(/date Nov 20, 2026/));
   await expectTimeTooltip(created);
});

test('receipt history shows the event time; the payment date has none', async () => {
   receiptCall.mockImplementation(async url => (url.includes('open-obligations') ? { obligations: [] } : {
      receipt: { receipt_id: 9, source_kind: 'manual', amount: 10, method: 'check', receipt_date: DAY, customer_id: 7, billing_entity_id: 1 },
      applications: [], credits: [], events: [{ event_id: 1, kind: 'exception_flagged', reason: 'Returned check', created_at: CREATED }]
   }));
   signedIn(<Routes><Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage />} /></Routes>, '/payments/receipts/9');
   const recorded = await screen.findByText('Nov 19, 2026');

   await expectNoTooltip(screen.getByRole('definition', { name: 'Payment date' }));
   expect(screen.getByRole('definition', { name: 'Payment date' })).toHaveTextContent(/^Nov 20, 2026$/);
   await expectTimeTooltip(recorded);
});

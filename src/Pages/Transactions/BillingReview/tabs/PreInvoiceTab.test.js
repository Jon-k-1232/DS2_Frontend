import { fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import PreInvoiceTab from './PreInvoiceTab';
import { fetchPreInvoiceReview } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPreInvoiceReview: jest.fn() }));

test('billed hours show up to four decimals and money two', async () => {
   fetchPreInvoiceReview.mockResolvedValue({ transactions: [{ transaction_id: 1, transaction_date: '2026-11-20', general_work_description: 'Payroll', quantity: '0.1667', total_transaction: '8.34' }], totalSum: 8.34, anomaly: null });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <PreInvoiceTab />
      </context.Provider>
   );
   for (const [label, value] of [['Client ID', '5'], ['Period start', '2026-11-01'], ['Period end', '2026-11-30']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
   }
   fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
   expect(screen.getByRole('status', { name: 'Loading invoice review' })).toBeVisible();
   expect(await screen.findByText('0.1667')).toBeInTheDocument();
   expect(screen.getByText('$8.34')).toBeInTheDocument();

   fetchPreInvoiceReview.mockResolvedValueOnce({ error: 'Offline' }).mockResolvedValueOnce({ transactions: [] });
   fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
   expect(screen.getByRole('progressbar', { name: 'Refreshing invoice review' })).toBeVisible();
   expect(screen.getByText('Payroll')).toBeVisible();
   expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('No work entries in this period.')).toBeVisible();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

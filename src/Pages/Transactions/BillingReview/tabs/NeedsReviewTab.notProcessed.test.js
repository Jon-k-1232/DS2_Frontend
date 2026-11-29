import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn(), applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({ ...workspace, referencesLoading: false, referencesError: '' }));
jest.mock('../../TransactionForms/AddTransaction/Time', () => () => null);

// No AI suggestion, no employee, nothing matched.
const unprocessed = {
   timesheet_entry_id: 91,
   date: '2026-11-20',
   duration: 30,
   hold_reason: 'not_processed',
   notes: null,
   category: null,
   employee_name: null,
   matched_user_id: null,
   suggested_customer_id: null,
   suggested_general_work_description_id: null,
   ai_suggested_category: null,
   ai_confidence: null,
   ai_reason: null,
   hold_detail: null,
   ai_payload: null
};

beforeEach(() => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [unprocessed], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   fetchDistinctEntities.mockResolvedValue([]);
});

const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <NeedsReviewTab customerData={{}} />
      </context.Provider>
   );

test('a not-processed row is labeled, opens for review, and offers no job creation', async () => {
   mount();
   expect(await screen.findByText('Not processed yet')).toBeVisible();
   expect(screen.queryByText('not_processed')).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Post to|Create job and post/i })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
   const dialog = within(await screen.findByRole('dialog'));
   expect(dialog.getByText('Not processed yet')).toBeVisible();
   expect(dialog.getByText('Not processed yet. This tracker row has not been through processing.')).toBeVisible();
   expect(dialog.queryByText(/^AI:/)).not.toBeInTheDocument();
   expect(dialog.queryByRole('button', { name: /Post to|Create job and post/i })).not.toBeInTheDocument();
});

test('the hold reason filter offers "Not processed yet" and sends its key', async () => {
   mount();
   await screen.findByText('Not processed yet');
   const label = screen.getByText('Hold reason', { selector: 'label' });
   fireEvent.mouseDown(label.parentElement.querySelector('[aria-haspopup="listbox"]'));
   fireEvent.click(await screen.findByRole('option', { name: 'Not processed yet' }));
   await waitFor(() => expect(fetchPendingHeldEntries).toHaveBeenLastCalledWith(9001, 90013, 'session', expect.objectContaining({ holdReason: 'not_processed' })));
});

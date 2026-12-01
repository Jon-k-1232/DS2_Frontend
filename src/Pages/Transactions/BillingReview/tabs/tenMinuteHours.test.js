import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import GroupedTab from './GroupedTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';
import { fetchHeldGroups } from '../../../../Services/ApiCalls/BillingRulesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn(), applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/BillingRulesCalls', () => ({ fetchHeldGroups: jest.fn(), bulkReview: jest.fn(), createJobAndPost: jest.fn() }));
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({ ...workspace, referencesLoading: false, referencesError: '' }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => ({
   __esModule: true,
   default: () => null,
   useCustomerChoices: workspace => ({ rows: workspace?.customersList?.activeCustomerData?.activeCustomers || [] })
}));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [] }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

// Ten minutes of tracked work, a billing increment of 0.1667 hours.
const entry = { timesheet_entry_id: 5, billing_entity_id: 900101, date: '2026-11-20', duration: 10, hold_reason: 'low_ai_confidence', notes: 'Ten minute call' };
const customerData = {
   teamMembersList: { activeUserData: { activeUsers: [] } },
   customersList: { activeCustomerData: { activeCustomers: [] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [] } },
   accountJobsList: { activeJobData: { activeJobs: [] } }
};
const signedIn = page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>{page}</context.Provider>
   </MemoryRouter>
);

test('the held list and its review dialog show ten minutes as 0.1667 hours', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [entry], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: true });
   fetchDistinctEntities.mockResolvedValue([]);
   signedIn(<NeedsReviewTab customerData={customerData} setCustomerData={jest.fn()} />);

   const note = await screen.findByText('Ten minute call');
   expect(within(note.closest('tr')).getByRole('cell', { name: '0.1667' })).toBeInTheDocument();

   fireEvent.click(note);
   const dialog = await screen.findByRole('dialog');
   const duration = within(dialog).getByRole('row', { name: /^Duration/ });
   // What the tracker said, and what will be applied.
   expect(within(duration).getAllByText('0.1667 h')).toHaveLength(2);
}, 15000);

test('the grouped summary shows the same ten minutes as 0.1667 hours', async () => {
   fetchHeldGroups.mockResolvedValue([{ key: 'manual', label: 'Client needs matching', count: 1, minutes: entry.duration, amountEstimate: 0, entryIds: [entry.timesheet_entry_id], suggestedAction: { type: 'assign_client', payload: {} } }]);
   signedIn(<GroupedTab />);
   const row = await screen.findByRole('row', { name: /Client needs matching/ });
   expect(within(row).getByRole('cell', { name: '0.1667' })).toBeInTheDocument();
});

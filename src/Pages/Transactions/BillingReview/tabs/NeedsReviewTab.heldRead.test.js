import { act, render, screen, within } from '@testing-library/react';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import ReviewBillingDialog from '../components/ReviewBillingDialog';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn() }));
jest.mock('../components/ReviewBillingDialog', () => jest.fn());
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

test('the review dialog’s refresh reports whether the held list read succeeded', async () => {
   ReviewBillingDialog.mockImplementation(() => null);
   fetchDistinctEntities.mockResolvedValue([]);
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: true });
   fetchPendingHeldEntries.mockResolvedValue({ entries: [], total: 0 });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <NeedsReviewTab customerData={{}} />
      </context.Provider>
   );
   const heldTile = await screen.findByRole('group', { name: 'Held entries' });
   expect(within(heldTile).getByText('0')).toBeInTheDocument();
   const refresh = async () => {
      const { onApplied } = ReviewBillingDialog.mock.calls[ReviewBillingDialog.mock.calls.length - 1][0];
      let result;
      await act(async () => {
         result = await onApplied();
      });
      return result;
   };

   expect(await refresh()).toEqual({ entries: [], total: 0 });

   fetchPendingHeldEntries.mockResolvedValue({ entries: [], total: 0, error: 'Network Error' });
   expect((await refresh()).error).toBe('Network Error');
});

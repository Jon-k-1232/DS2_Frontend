import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn() }));
jest.mock('../components/ReviewBillingDialog', () => () => null);
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

const held = { timesheet_entry_id: 1, date: '2026-11-19T00:00:00.000Z', hold_reason: 'low_ai_confidence', notes: 'Dated work' };
const tile = name => within(screen.getByRole('group', { name }));
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <NeedsReviewTab customerData={{}} />
      </context.Provider>
   );

beforeEach(() => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 73 });
   fetchReprocessCount.mockResolvedValue({ count: 41, eligible: true });
   fetchDistinctEntities.mockResolvedValue([]);
});

test('shows the held, AI-eligible and selected tiles', async () => {
   mount();
   await screen.findByText('Dated work');
   expect(tile('Held entries').getByText('73')).toBeInTheDocument();
   expect(await tile('AI-eligible').findByText('41')).toBeInTheDocument();
   expect(tile('Selected').getByText('0')).toBeInTheDocument();

   // The header checkbox comes first; the second selects the only row.
   fireEvent.click(screen.getAllByRole('checkbox')[1]);
   expect(tile('Selected').getByText('1')).toBeInTheDocument();
});

test('keeps the remaining columns in order with one cell per header', async () => {
   mount();
   const notes = await screen.findByRole('cell', { name: 'Dated work' });
   const headers = screen.getAllByRole('columnheader').map(header => header.textContent);
   expect(headers).toEqual(['', 'Date', 'Tracker business', 'Client', 'Work description', 'Notes', 'Hold reason', 'Hours', 'Employee', 'Time tracker', '']);
   const cells = within(notes.closest('tr')).getAllByRole('cell');
   expect(cells).toHaveLength(headers.length);
   expect(cells[headers.indexOf('Notes')]).toBe(notes);
});

test('shows the entry’s calendar day as "MMM D, YYYY"', async () => {
   mount();
   expect(await screen.findByRole('cell', { name: 'Nov 19, 2026' })).toBeInTheDocument();
});

test('pressing Tab after expanding "More filters" focuses Work description', async () => {
   mount();
   await screen.findByText('Dated work');
   userEvent.click(screen.getByRole('button', { name: 'More filters' }));
   const workDescription = await screen.findByLabelText('Work description');
   userEvent.tab();
   expect(workDescription).toHaveFocus();
});

test('keeps the less-used filters behind "More filters", still applied and counted when hidden', async () => {
   mount();
   await screen.findByText('Dated work');
   for (const label of ['Date from', 'Date to', 'Notes contains']) expect(screen.getByLabelText(label)).toBeInTheDocument();
   for (const label of ['Tracker business', 'Hold reason', 'Employee']) expect(screen.getByText(label, { selector: 'label' })).toBeInTheDocument();
   expect(screen.queryByLabelText('Employee contains')).not.toBeInTheDocument();
   expect(screen.queryByLabelText('Time tracker contains')).not.toBeInTheDocument();
   expect(screen.queryByText('Work description', { selector: 'label' })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
   expect(screen.getByText('Work description', { selector: 'label' })).toBeInTheDocument();
   expect(screen.getByLabelText('Employee contains')).toBeInTheDocument();
   fireEvent.change(screen.getByLabelText('Time tracker contains'), { target: { value: 'Johnson' } });
   await waitFor(() => expect(fetchPendingHeldEntries).toHaveBeenLastCalledWith(9001, 90013, 'session', expect.objectContaining({ trackerContains: 'Johnson' })));

   fireEvent.click(screen.getByRole('button', { name: 'Fewer filters' }));
   expect(screen.queryByLabelText('Time tracker contains')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'More filters (1 active)' })).toHaveAttribute('aria-expanded', 'false');
   expect(screen.getByText('1 active')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
   await waitFor(() => expect(fetchPendingHeldEntries).toHaveBeenLastCalledWith(9001, 90013, 'session', expect.objectContaining({ trackerContains: undefined })));
   expect(screen.getByRole('button', { name: 'More filters' })).toBeInTheDocument();
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountsReceivablePage from './AccountsReceivablePage';
import { context } from '../../App';
import { fetchARAging } from '../../Services/ApiCalls/AccountsReceivableCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AccountsReceivableCalls', () => ({ fetchARAging: jest.fn(), downloadARAgingCsv: jest.fn() }));

const answer = { arAging: { customers: [{ customer_id: 2, display_name: 'Client', total_outstanding: 40, bucket_0_30: 40 }], pagination: { totalPages: 1, totalItems: 1 } } };
const cutoffs = () => fetchARAging.mock.calls.map(call => call[2].recordedThrough);

beforeEach(() => {
   jest.clearAllMocks();
   fetchARAging.mockResolvedValue(answer);
});

test('typing the saved-through time sends no request until it is a complete timestamp', async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountsReceivablePage />
      </context.Provider>
   );
   await screen.findByText('Client');
   expect(fetchARAging).toHaveBeenCalledTimes(1);

   const field = screen.getByLabelText('Include records saved through');
   const typed = '2026-09-01T05:00:00Z';
   // Every prefix, as a keystroke-by-keystroke entry would produce.
   for (let length = 1; length < typed.length; length += 1) fireEvent.change(field, { target: { value: typed.slice(0, length) } });
   expect(fetchARAging).toHaveBeenCalledTimes(1);
   expect(field).toHaveAttribute('aria-invalid', 'true');

   fireEvent.change(field, { target: { value: typed } });
   await waitFor(() => expect(fetchARAging).toHaveBeenCalledTimes(2));
   expect(cutoffs()).toEqual(['', typed]);
   expect(field).not.toHaveAttribute('aria-invalid', 'true');

   // Clearing the field goes back to "everything known now".
   fireEvent.change(field, { target: { value: '' } });
   await waitFor(() => expect(fetchARAging).toHaveBeenCalledTimes(3));
   expect(cutoffs()).toEqual(['', typed, '']);
});

test('an invalid saved-through time shows an alert without a request, cleared when valid or empty', async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountsReceivablePage />
      </context.Provider>
   );
   await screen.findByText('Client');
   const field = screen.getByLabelText('Include records saved through');
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();

   fireEvent.change(field, { target: { value: 'not-a-timestamp' } });
   expect(screen.getByRole('alert')).toHaveTextContent(/saved-through time/);
   expect(fetchARAging).toHaveBeenCalledTimes(1);

   fireEvent.change(field, { target: { value: '2026-09-01T05:00:00Z' } });
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   await waitFor(() => expect(fetchARAging).toHaveBeenCalledTimes(2));

   fireEvent.change(field, { target: { value: 'nope' } });
   expect(screen.getByRole('alert')).toBeInTheDocument();
   fireEvent.change(field, { target: { value: '' } });
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('an impossible calendar date sends no request, a valid leap day does', async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountsReceivablePage />
      </context.Provider>
   );
   await screen.findByText('Client');
   const field = screen.getByLabelText('Include records saved through');

   for (const impossible of ['2026-02-29T12:00:00Z', '2026-04-31T12:00:00Z', '2026-13-01T12:00:00Z']) {
      fireEvent.change(field, { target: { value: impossible } });
      expect(field).toHaveAttribute('aria-invalid', 'true');
   }
   expect(fetchARAging).toHaveBeenCalledTimes(1);

   const leapDay = '2028-02-29T12:00:00Z';
   fireEvent.change(field, { target: { value: leapDay } });
   await waitFor(() => expect(fetchARAging).toHaveBeenCalledTimes(2));
   expect(cutoffs()).toEqual(['', leapDay]);
   expect(field).not.toHaveAttribute('aria-invalid', 'true');
});

/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AiMonitoringPage from './AiMonitoringPage';
import { context } from '../../../App';
import { fetchAiMonitoringRows, fetchAiMonitoringSummary } from '../../../Services/ApiCalls/AiMonitoringCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/AiMonitoringCalls', () => ({ fetchAiMonitoringSummary: jest.fn(), fetchAiMonitoringRows: jest.fn() }));
jest.mock('../../../Components/BillingEntities/EntityPicker', () => () => null);

// Midnight UTC, which is still the previous evening in Phoenix.
const DAY = '2026-11-20T00:00:00.000Z';

test('runs west of UTC', () => {
   expect(new Date(DAY).getTimezoneOffset()).toBe(420);
});

test.each(['day', 'date'])('a daily row sent as "%s" keeps its calendar day in the row, the drill button and the heading', async key => {
   fetchAiMonitoringSummary.mockResolvedValue({ days: [{ [key]: DAY, processed: 3, autoPosted: 0, heldByReason: { no_matching_job: 3 } }] });
   fetchAiMonitoringRows.mockResolvedValue({ rows: [] });
   await act(async () => render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <AiMonitoringPage />
         </context.Provider>
      </MemoryRouter>
   ));
   const table = await screen.findByRole('table', { name: 'Daily AI accuracy' });
   expect(within(table).getByRole('cell', { name: 'Nov 20, 2026' })).toBeInTheDocument();

   await act(async () => fireEvent.click(within(table).getByRole('button', { name: 'Show held rows for Nov 20, 2026' })));
   const panel = screen.getByRole('region', { name: 'Rows behind the selected number' });
   expect(within(panel).getByText('Held on Nov 20, 2026')).toBeInTheDocument();
   // The server is asked for the value it sent.
   expect(fetchAiMonitoringRows).toHaveBeenCalledWith(9001, 90013, expect.objectContaining({ day: DAY }));
   expect(screen.queryByText(/Nov 19/)).not.toBeInTheDocument();
});

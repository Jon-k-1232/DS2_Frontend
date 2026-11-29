import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import TimeTrackerHistory from './TimeTrackerHistory';
import { context } from '../../../App';
import { fetchTimeTrackerHistory } from '../../../Services/ApiCalls/TimeTrackingCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ fetchTimeTrackerHistory: jest.fn(), downloadTimeTrackerHistoryFile: jest.fn() }));
jest.mock('@mui/x-data-grid', () => ({
   DataGrid: ({ rows }) => (
      <div>
         {rows.length ? rows.map(row => <div key={row.key}>{row.fileName}</div>) : 'No records to show for this selection.'}
      </div>
   )
}));

test('a failed history load is an error, not an empty list, and Retry refetches', async () => {
   fetchTimeTrackerHistory.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue([{ key: 'k1', fileName: 'week.xlsx' }]);
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <TimeTrackerHistory setPageTitle={() => {}} />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your time tracker history.');
   expect(screen.queryByText('No records to show for this selection.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('week.xlsx')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchTimeTrackerHistory).toHaveBeenCalledTimes(2);
});

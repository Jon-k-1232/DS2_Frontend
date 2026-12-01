import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import TimeTrackerHistory from './TimeTrackerHistory';
import { context } from '../../../App';
import { fetchTimeTrackerHistory } from '../../../Services/ApiCalls/TimeTrackingCalls';

let mockColumns = [];

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ fetchTimeTrackerHistory: jest.fn(), downloadTimeTrackerHistoryFile: jest.fn() }));
jest.mock('@mui/x-data-grid', () => ({
   ...jest.requireActual('@mui/x-data-grid'),
   DataGrid: ({ rows, columns }) => {
      mockColumns = columns;
      return <div>{rows.length ? rows.map(row => <div key={row.key}>{row.fileName}</div>) : 'No records to show for this selection.'}</div>;
   }
}));

const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <TimeTrackerHistory setPageTitle={() => {}} />
      </context.Provider>
   );

test('a failed history load is an error, not an empty list, and Retry refetches', async () => {
   fetchTimeTrackerHistory.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue([{ key: 'k1', fileName: 'week.xlsx' }]);
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your time tracker history.');
   expect(screen.queryByText('No records to show for this selection.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('week.xlsx')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchTimeTrackerHistory).toHaveBeenCalledTimes(2);
});

test('the page is "Your trackers", with a local upload date and a right-aligned size', async () => {
   fetchTimeTrackerHistory.mockResolvedValue([{ key: 'k1', fileName: 'week.xlsx' }]);
   mount();
   expect(await screen.findByText('week.xlsx')).toBeInTheDocument();

   expect(screen.getByRole('heading', { level: 1, name: 'Your trackers' })).toBeInTheDocument();
   expect(mockColumns.map(column => column.field)).toEqual(['fileName', 'uploadedAt', 'size', 'actions']);
   const [, uploaded, size] = mockColumns;
   // Built from local time parts, so the expected day holds in any time zone.
   expect(uploaded.valueFormatter({ value: new Date(2026, 11, 1, 9, 45).toISOString() })).toBe('Dec 1, 2026');
   expect(uploaded.valueFormatter({ value: null })).toBe('—');
   expect(size).toEqual(expect.objectContaining({ align: 'right', headerAlign: 'right' }));
   expect(size.valueFormatter({ value: 2048 })).toBe('2.0 KB');
});

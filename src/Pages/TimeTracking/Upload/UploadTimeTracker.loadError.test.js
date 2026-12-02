import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import UploadTimeTracker from './UploadTimeTracker';
import { context } from '../../../App';
import { fetchTimeTrackingUsers, uploadTimeTrackerFile } from '../../../Services/ApiCalls/TimeTrackingCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({
   uploadTimeTrackerFile: jest.fn(), downloadLatestTimeTrackerTemplate: jest.fn(), fetchTimeTrackingUsers: jest.fn()
}));

test('a failed team member read is not an empty staff list, and Retry shows the team and allows submission', async () => {
   let finishRetry;
   fetchTimeTrackingUsers
      .mockRejectedValueOnce({ response: { data: { message: 'Team members unavailable' } } })
      .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }));
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.' });
   const { container } = render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager', displayName: 'Pat' } }}>
         <UploadTimeTracker setPageTitle={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Team members unavailable');
   expect(screen.queryByText('Submitting for', { selector: 'label' })).not.toBeInTheDocument();
   expect(screen.queryByText('No active team members found.')).not.toBeInTheDocument();

   fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'tracker.csv', { type: 'text/csv' })] } });
   expect(screen.getByRole('button', { name: 'Upload tracker.csv' })).toBeDisabled();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(screen.getByRole('button', { name: 'Upload tracker.csv' })).toBeDisabled();
   await act(async () => finishRetry([{ userId: 90013, displayName: 'Pat' }, { userId: 90014, displayName: 'Sam' }]));

   expect(screen.getByText('Pat (You)')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Upload tracker.csv' })).toBeEnabled();
   fireEvent.mouseDown(screen.getByText('Submitting for', { selector: 'label' }).parentElement.querySelector('[aria-haspopup="listbox"]'));
   fireEvent.click(await screen.findByRole('option', { name: 'Sam' }));
   const submit = await screen.findByRole('button', { name: 'Upload tracker.csv' });
   await act(async () => fireEvent.click(submit));
   expect(uploadTimeTrackerFile).toHaveBeenCalledWith(expect.any(File), 9001, 90013, 'session', '90014');
   expect(fetchTimeTrackingUsers).toHaveBeenCalledTimes(2);
});

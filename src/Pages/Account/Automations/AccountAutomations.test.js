import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import AccountAutomations from './AccountAutomations';
import { context } from '../../../App';
import { fetchAccountAutomations } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountAutomations: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ updateAccountAutomationSetting: jest.fn() }));

const none = 'No automations are currently available for configuration.';

test('a failed automations load is an error, not an empty list, and Retry refetches', async () => {
   // fetchAccountAutomations resolves this shape when the request fails.
   fetchAccountAutomations
      .mockResolvedValueOnce({ status: 500, message: 'Unable to fetch automation settings.', automations: [] })
      .mockResolvedValue({ status: 200, automations: [{ key: 'reminder', label: 'Weekly reminder', description: 'Reminds staff.', isEnabled: false, recipientUserIds: [] }], availableUsers: [] });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountAutomations />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to fetch automation settings.');
   expect(screen.queryByText(none)).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Weekly reminder')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchAccountAutomations).toHaveBeenCalledTimes(2);
});

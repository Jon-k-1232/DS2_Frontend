import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import AccountAutomations from './AccountAutomations';
import { context } from '../../../App';
import { fetchAccountAutomations } from '../../../Services/ApiCalls/FetchCalls';
import { updateAccountAutomationSetting } from '../../../Services/ApiCalls/PutCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountAutomations: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ updateAccountAutomationSetting: jest.fn() }));

const none = 'No automations are currently available for configuration.';

beforeEach(() => jest.clearAllMocks());

describe('reminder recipients', () => {
   const allSwitch = () => screen.getByRole('checkbox', { name: 'Send to all active users with email addresses' });
   const notSaved = /Not saved\. Pick at least one person, or choose All active users/;
   const removeOnlyRecipient = () => act(async () => fireEvent.click(screen.getByTestId('CancelIcon')));
   const pick = async name => {
      fireEvent.mouseDown(screen.getByLabelText('Select specific recipients'));
      await act(async () => fireEvent.click(screen.getByRole('option', { name })));
   };
   const savedPayloads = () => updateAccountAutomationSetting.mock.calls.map(call => call[2]);

   const mount = async recipientUserIds => {
      fetchAccountAutomations.mockResolvedValue({
         status: 200,
         automations: [{ key: 'reminder', label: 'Weekly reminder', description: 'Reminds staff.', isEnabled: false, recipientUserIds }],
         availableUsers: [{ userId: 1, displayName: 'Alex' }, { userId: 2, displayName: 'Blair' }]
      });
      updateAccountAutomationSetting.mockImplementation(async (accountID, userID, payload) => ({
         status: 200,
         automation: { isEnabled: payload.isEnabled, recipientUserIds: payload.recipientUserIds }
      }));
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
            <AccountAutomations />
         </context.Provider>
      );
      await screen.findByText('Weekly reminder');
   };

   test('an empty saved list loads as All active users', async () => {
      await mount([]);
      expect(allSwitch()).toBeChecked();
      expect(screen.queryByText(notSaved)).not.toBeInTheDocument();
   });

   test('removing the last named recipient saves nothing and asks for a choice', async () => {
      await mount([1]);
      await removeOnlyRecipient();
      expect(updateAccountAutomationSetting).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(notSaved);
      expect(screen.queryByText('Only the selected users will receive this automation.')).not.toBeInTheDocument();
      expect(allSwitch()).not.toBeChecked();
   });

   test('turning All active users off with nobody picked saves nothing until a person is picked', async () => {
      await mount([]);
      await act(async () => fireEvent.click(allSwitch()));
      expect(updateAccountAutomationSetting).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(notSaved);

      await pick(/Blair/);
      expect(savedPayloads()).toEqual([{ automationKey: 'reminder', recipientUserIds: [2] }]);
      expect(screen.queryByText(notSaved)).not.toBeInTheDocument();
   });

   test('turning the reminder on keeps the unsaved choice and sends no recipients', async () => {
      await mount([1]);
      await removeOnlyRecipient();
      await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Weekly reminder automation toggle' })));
      expect(savedPayloads()).toEqual([{ automationKey: 'reminder', isEnabled: true }]);
      expect(allSwitch()).not.toBeChecked();
      expect(screen.getByRole('alert')).toHaveTextContent(notSaved);
   });

   test('choosing All active users explicitly saves an empty list', async () => {
      await mount([1]);
      await removeOnlyRecipient();
      await act(async () => fireEvent.click(allSwitch()));
      expect(savedPayloads()).toEqual([{ automationKey: 'reminder', recipientUserIds: [] }]);
      expect(allSwitch()).toBeChecked();
      expect(screen.queryByText(notSaved)).not.toBeInTheDocument();
   });

   test('a named list saves as before', async () => {
      await mount([1]);
      await pick(/Blair/);
      expect(savedPayloads()).toEqual([{ automationKey: 'reminder', recipientUserIds: [1, 2] }]);
      expect(allSwitch()).not.toBeChecked();
      expect(screen.queryByText(notSaved)).not.toBeInTheDocument();
   });
});

test('the titled page shows a loading skeleton while the automations load', () => {
   fetchAccountAutomations.mockReturnValueOnce(new Promise(() => {}));
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountAutomations />
      </context.Provider>
   );

   expect(screen.getByRole('heading', { level: 1, name: 'Automations' })).toBeInTheDocument();
   expect(screen.getByRole('status', { name: 'Loading automations' })).toBeInTheDocument();
   expect(screen.queryByText(none)).not.toBeInTheDocument();
});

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

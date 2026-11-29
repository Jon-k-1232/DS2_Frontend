import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CutoverPage from './CutoverPage';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));

const plan = {
   positions: [{ position_id: 4, billing_entity_id: 1, opening_amount: 90, display_name: 'Client', source_sha256: 'h' }],
   entities: [{ billing_entity_id: 1, name: 'Tax', active: true }],
   total: 90
};
const posts = () => entitiesCall.mock.calls.filter(call => call[1] === 'post');
const openConfirmation = async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <CutoverPage />
      </context.Provider>
   );
   fireEvent.click(await screen.findByRole('checkbox'));
   fireEvent.change(screen.getByLabelText('Reason for opening allocation'), { target: { value: 'Reviewed' } });
   fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed opening balances' }));
   return screen.getByRole('dialog', { name: 'Apply opening balances?' });
};

beforeEach(() => {
   entitiesCall.mockImplementation(async (path, method) => {
      if (path === '/cutover/candidates') return { candidates: [] };
      return method === 'post' ? {} : plan;
   });
});

test('applying opening balances asks first, and Cancel applies nothing', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(posts()).toHaveLength(0);
});

test('confirming applies the reviewed balances once', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Apply balances' }));

   expect(await screen.findByText('Opening balances assigned. Original statements remain unchanged.')).toBeInTheDocument();
   expect(posts()).toHaveLength(1);
   expect(posts()[0][2]).toEqual({ reason: 'Reviewed', positions: [{ positionId: 4, sourceHash: 'h', slices: [{ entityId: 1, amount: 90 }] }] });
});

import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BillingEntitiesPage from './BillingEntitiesPage';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Components/BillingRules/BillUnlistedSetting', () => () => null);
jest.mock('../../Components/BillingRules/BusinessDefaultJobType', () => () => null);

const entity = { billing_entity_id: 2, name: 'Advisory', legal_name: 'Advisory LLC', invoice_prefix: 'ADV', active: true, is_default: false, version: 1 };
const patches = () => entitiesCall.mock.calls.filter(call => call[1] === 'patch');
const mount = async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <MemoryRouter initialEntries={['/settings/entities/2']}>
            <Routes>
               <Route path='/settings/entities/:entityId' element={<BillingEntitiesPage />} />
            </Routes>
         </MemoryRouter>
      </context.Provider>
   );
   await screen.findByDisplayValue('Advisory LLC');
   fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: 'Reorganised' } });
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save business' }));

beforeEach(() => {
   entitiesCall.mockImplementation(async (path, method, body) => {
      if (method === 'patch') return { entity: { ...entity, active: body.active, is_default: body.is_default, version: 2 } };
      return path === '/2' ? { entity, aliases: [] } : { entities: [entity] };
   });
});

test.each([
   ['Default business for new entries', 'Make Advisory the default business for new entries.', { is_default: true }],
   ['Active business', 'Make Advisory inactive.', { active: false }]
])('switching "%s" asks first; Cancel saves nothing and Confirm saves', async (checkbox, question, change) => {
   await mount();
   fireEvent.click(screen.getByRole('checkbox', { name: checkbox }));
   save();
   let dialog = screen.getByRole('dialog', { name: 'Change active or default business' });
   expect(within(dialog).getByText(question)).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(patches()).toHaveLength(0);

   save();
   dialog = screen.getByRole('dialog', { name: 'Change active or default business' });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));

   expect(await screen.findByText('Business saved.')).toBeInTheDocument();
   expect(patches()).toHaveLength(1);
   expect(patches()[0][2]).toEqual(expect.objectContaining({ ...change, expectedVersion: 1 }));
});

test('the status chips show the stored flags and change only after a confirmed save', async () => {
   await mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Billing businesses' })).toBeInTheDocument();
   const company = screen.getByRole('region', { name: 'Company' });
   expect(within(company).getByText('Active')).toBeInTheDocument();
   expect(within(company).queryByText('Default')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('checkbox', { name: 'Default business for new entries' }));
   expect(within(company).queryByText('Default')).not.toBeInTheDocument();
   save();
   fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm change' }));

   expect(await within(company).findByText('Default')).toBeInTheDocument();
});

test('the confirmation stays open and busy until the save settles, and a double click saves once', async () => {
   let finish;
   entitiesCall.mockImplementation((path, method, body) => {
      if (method === 'patch') return new Promise(resolve => (finish = () => resolve({ entity: { ...entity, is_default: body.is_default, version: 2 } })));
      return Promise.resolve(path === '/2' ? { entity, aliases: [] } : { entities: [entity] });
   });
   await mount();
   fireEvent.click(screen.getByRole('checkbox', { name: 'Default business for new entries' }));
   save();
   const dialog = screen.getByRole('dialog', { name: 'Change active or default business' });
   const confirm = within(dialog).getByRole('button', { name: 'Confirm change' });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(patches()).toHaveLength(1);
   expect(screen.getByRole('dialog', { name: 'Change active or default business' })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish());

   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByText('Business saved.')).toBeInTheDocument();
   expect(patches()).toHaveLength(1);
});

test('a refused save shows the error and closes the confirmation, keeping the change', async () => {
   entitiesCall.mockImplementation(async (path, method) => {
      if (method === 'patch') throw Object.assign(new Error('Request failed with status code 409'), { response: { status: 409, data: { message: 'This business has open balances or held funds.' } } });
      return path === '/2' ? { entity, aliases: [] } : { entities: [entity] };
   });
   await mount();
   fireEvent.click(screen.getByRole('checkbox', { name: 'Active business' }));
   save();

   fireEvent.click(within(screen.getByRole('dialog', { name: 'Change active or default business' })).getByRole('button', { name: 'Confirm change' }));

   expect(await screen.findByText('This business has open balances or held funds.')).toBeInTheDocument();
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByRole('checkbox', { name: 'Active business' })).not.toBeChecked();
   expect(patches()).toHaveLength(1);
});

test('a save that leaves both flags alone is not interrupted', async () => {
   await mount();
   save();

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(await screen.findByText('Business saved.')).toBeInTheDocument();
   expect(patches()).toHaveLength(1);
});

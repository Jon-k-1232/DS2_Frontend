import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import BillingEntitiesPage from './BillingEntitiesPage';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Components/BillingRules/BillUnlistedSetting', () => () => null);
jest.mock('../../Components/BillingRules/BusinessDefaultJobType', () => () => null);

const tax = { billing_entity_id: 1, name: 'Tax', legal_name: 'Tax LLC', invoice_prefix: 'TAX', active: true, is_default: true, version: 3 };
const advisory = { billing_entity_id: 2, name: 'Advisory', legal_name: 'Advisory LLC', invoice_prefix: 'ADV', active: false, is_default: false, version: 7 };
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <MemoryRouter initialEntries={['/settings/entities/1']}>
            <Link to='/settings/entities/2'>Go to Advisory</Link>
            <Routes>
               <Route path='/settings/entities/:entityId' element={<BillingEntitiesPage />} />
            </Routes>
         </MemoryRouter>
      </context.Provider>
   );
const saveButton = () => screen.getByRole('button', { name: 'Save business' });

test('a late answer for the previous business replaces neither the form nor the confirmation baseline', async () => {
   const waiting = {};
   entitiesCall.mockImplementation((path, method, body) => {
      if (method === 'patch') return Promise.resolve({ entity: { ...advisory, active: body.active, version: 8 } });
      if (path === '/1' || path === '/2') return new Promise(resolve => (waiting[path] = resolve));
      return Promise.resolve({ entities: [tax, advisory] });
   });
   mount();
   await waitFor(() => expect(waiting['/1']).toBeDefined());
   expect(saveButton()).toBeDisabled();

   fireEvent.click(screen.getByRole('link', { name: 'Go to Advisory' }));
   await waitFor(() => expect(waiting['/2']).toBeDefined());
   expect(saveButton()).toBeDisabled();

   // Newest first, then the obsolete one.
   await act(async () => waiting['/2']({ entity: advisory, aliases: [] }));
   await act(async () => waiting['/1']({ entity: tax, aliases: [] }));

   expect(screen.getByDisplayValue('Advisory LLC')).toBeInTheDocument();
   expect(screen.queryByDisplayValue('Tax LLC')).not.toBeInTheDocument();
   expect(screen.getByRole('checkbox', { name: 'Active business' })).not.toBeChecked();
   expect(screen.getByRole('checkbox', { name: 'Default business for new entries' })).not.toBeChecked();
   expect(saveButton()).toBeEnabled();

   fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: 'Reopened' } });
   fireEvent.click(screen.getByRole('checkbox', { name: 'Active business' }));
   fireEvent.click(saveButton());
   const dialog = screen.getByRole('dialog', { name: 'Change active or default business?' });
   expect(within(dialog).getByText('Make Advisory active.')).toBeInTheDocument();
   fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));

   expect(await screen.findByText('Business saved.')).toBeInTheDocument();
   const patches = entitiesCall.mock.calls.filter(call => call[1] === 'patch');
   expect(patches).toHaveLength(1);
   expect(patches[0][0]).toBe('/2');
   expect(patches[0][2]).toEqual(expect.objectContaining({ legal_name: 'Advisory LLC', active: true, is_default: false, expectedVersion: 7 }));
});

test('a business that fails to load cannot be saved until Retry succeeds', async () => {
   let offline = true;
   entitiesCall.mockImplementation(async path => {
      if (path !== '/1') return { entities: [tax] };
      if (offline) throw new Error('Business unavailable');
      return { entity: tax, aliases: [] };
   });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Business unavailable');
   expect(saveButton()).toBeDisabled();

   offline = false;
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByDisplayValue('Tax LLC')).toBeInTheDocument();
   expect(saveButton()).toBeEnabled();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

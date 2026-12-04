import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';
import { creditCall } from '../../Services/ApiCalls/ReceiptCalls';
import { fetchCustomerProfileInformation } from '../../Services/ApiCalls/FetchCalls';
import BillingEntitiesPage from './BillingEntitiesPage';
import CreditTransferPage from './CreditTransferPage';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/ReceiptCalls', () => ({ creditCall: jest.fn(), receiptError: e => e.message }));
jest.mock('../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));

const mount = (page, accessLevel) =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel } }}>
         <MemoryRouter>{page}</MemoryRouter>
      </context.Provider>
   );
const transfer = { client_name: 'Client One', source_name: 'Tax', destination_name: 'Advisory', amount: 1225, reason: 'Moved', created_at: '2026-09-01T12:00:00Z' };

beforeEach(() => creditCall.mockResolvedValue({ transfers: [], credits: [] }));

test('a failed business list is not an empty table, and Retry shows the businesses', async () => {
   entitiesCall.mockRejectedValueOnce(new Error('Businesses unavailable')).mockResolvedValue({ entities: [{ billing_entity_id: 1, name: 'Tax', invoice_prefix: 'TAX', active: true }] });
   mount(<BillingEntitiesPage />, 'admin');
   expect(await screen.findByRole('alert')).toHaveTextContent('Businesses unavailable');
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByRole('link', { name: 'Edit Tax' })).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(entitiesCall).toHaveBeenCalledTimes(2);
});

test('a failed retainer transfer history is not "No credit transfers", and Retry shows the records', async () => {
   entitiesCall.mockRejectedValueOnce(new Error('History unavailable')).mockResolvedValue({ transfers: [{ ...transfer, transfer_id: 1 }] });
   mount(<CreditTransferPage customerData={{}} />, 'manager');
   expect(await screen.findByText('History unavailable')).toBeInTheDocument();
   expect(screen.queryByText('No credit transfers.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(screen.getByRole('heading', { level: 1, name: 'Credit transfers between businesses' })).toBeVisible();
   const card = within(screen.getByRole('region', { name: 'Retainer credit transfer' }));
   const table = within(await card.findByRole('table', { name: 'Retainer transfer history' }));
   expect(table.getByRole('row', { name: 'Sep 1, 2026 Client One Tax Advisory $1,225.00 Moved' })).toBeVisible();
   expect(screen.queryByText('History unavailable')).not.toBeInTheDocument();
   expect(entitiesCall).toHaveBeenLastCalledWith('/transfers');
});

test('a failed available-credit lookup keeps the transfer form, and Retry loads the credit for that client', async () => {
   entitiesCall.mockImplementation(async path => (path === '/transfers' ? { transfers: [] } : { entities: [{ billing_entity_id: 1, name: 'Tax', active: true }] }));
   const retainer = { retainer_id: 5, billing_entity_id: 1, display_name: 'Deposit', current_amount: -80, is_retainer_active: true, created_at: '2026-01-01' };
   fetchCustomerProfileInformation
      .mockResolvedValueOnce({ status: 500, message: 'Credit lookup unavailable' })
      .mockResolvedValue({ status: 200, customerRetainersData: { customerRetainers: [retainer] } });
   const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 7, display_name: 'Client One' }] } } };
   mount(<CreditTransferPage customerData={customerData} />, 'admin');
   await screen.findAllByRole('option', { name: 'Tax' });
   fireEvent.change(screen.getByLabelText(/^Client/), { target: { value: '7' } });
   fireEvent.change(screen.getByLabelText(/From business/), { target: { value: '1' } });
   fireEvent.change(screen.getByLabelText(/Reason for transfer/), { target: { value: 'Move deposit' } });
   expect(await screen.findByText('Credit lookup unavailable')).toBeInTheDocument();
   expect(screen.getByLabelText(/Available credit/)).toBeDisabled();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByRole('option', { name: 'Deposit — $80.00 available' })).toBeInTheDocument();
   expect(screen.queryByText('Credit lookup unavailable')).not.toBeInTheDocument();
   expect(screen.getByLabelText(/Available credit/)).toBeEnabled();
   expect(screen.getByLabelText(/^Client/)).toHaveValue('7');
   expect(screen.getByLabelText(/From business/)).toHaveValue('1');
   expect(screen.getByLabelText(/Reason for transfer/)).toHaveValue('Move deposit');
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(2);
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, '7', undefined, null, 'retainers');
   expect(entitiesCall.mock.calls.filter(([path]) => path === '/transfers')).toHaveLength(1);
});

test('the retainer transfer form ends with its footer, which keeps its disabled rules, pending label and submit', async () => {
   Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => '10000000-0000-4000-8000-000000000002' } });
   let finishPost;
   entitiesCall.mockImplementation(async (path, method) => {
      if (path === '/transfers') return method === 'post' ? new Promise(resolve => { finishPost = resolve; }) : { transfers: [] };
      return { entities: [{ billing_entity_id: 1, name: 'Tax', active: true }, { billing_entity_id: 2, name: 'Advisory', active: true }] };
   });
   const retainer = { retainer_id: 5, billing_entity_id: 1, display_name: 'Deposit', current_amount: -80, is_retainer_active: true, created_at: '2026-01-01' };
   fetchCustomerProfileInformation.mockResolvedValue({ status: 200, customerRetainersData: { customerRetainers: [retainer] } });
   const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 7, display_name: 'Client One' }] } } };
   mount(<CreditTransferPage customerData={customerData} />, 'admin');
   const card = within(screen.getByRole('region', { name: 'Retainer credit transfer' }));
   await screen.findAllByRole('option', { name: 'Tax' });

   const transfer = card.getByRole('button', { name: 'Transfer credit' });
   expect(transfer).toHaveAttribute('type', 'submit');
   expect(transfer).toHaveClass('MuiButton-contained');
   expect(transfer.closest('form').lastElementChild).toContainElement(transfer);
   expect(transfer).toBeDisabled();

   fireEvent.change(screen.getByLabelText(/^Client/), { target: { value: '7' } });
   fireEvent.change(screen.getByLabelText(/^From business/), { target: { value: '1' } });
   await screen.findByRole('option', { name: 'Deposit — $80.00 available' });
   fireEvent.change(screen.getByLabelText(/Available credit/), { target: { value: '5' } });
   fireEvent.change(screen.getByLabelText(/Amount to transfer/), { target: { value: '20' } });
   fireEvent.change(screen.getByLabelText(/Reason for transfer/), { target: { value: 'Move deposit' } });
   expect(transfer).toBeDisabled();
   fireEvent.change(screen.getByLabelText(/^To business/), { target: { value: '1' } });
   expect(transfer).toBeDisabled();
   fireEvent.change(screen.getByLabelText(/^To business/), { target: { value: '2' } });
   expect(transfer).toBeEnabled();

   fireEvent.click(transfer);

   const pending = card.getByRole('button', { name: 'Transferring…' });
   expect(pending).toBeDisabled();
   expect(pending).toHaveAttribute('aria-busy', 'true');
   expect(entitiesCall).toHaveBeenCalledWith(
      '/transfers',
      'post',
      expect.objectContaining({ customerId: '7', retainerId: '5', amount: '20', reason: 'Move deposit', expectedSnapshotId: 5 }),
      { headers: { 'Idempotency-Key': '10000000-0000-4000-8000-000000000002' } }
   );

   finishPost({ message: 'Credit transferred.' });

   expect(await card.findByText('Credit transferred.')).toBeInTheDocument();
   expect(card.getByRole('button', { name: 'Transfer credit' })).toBeDisabled();
   expect(entitiesCall.mock.calls.filter(([path, method]) => path === '/transfers' && method === 'post')).toHaveLength(1);
});

test('a failed receipt credit history is not an empty history, and Retry shows the records', async () => {
   entitiesCall.mockResolvedValue({ transfers: [] });
   creditCall.mockRejectedValueOnce(new Error('Receipt history unavailable')).mockResolvedValue({ transfers: [{ ...transfer, event_id: 2, origin_receipt_id: 9 }] });
   mount(<CreditTransferPage customerData={{}} />, 'manager');
   expect(await screen.findByText('Receipt history unavailable')).toBeInTheDocument();
   expect(screen.queryByText('No receipt credit transfers.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   const card = within(screen.getByRole('region', { name: 'Receipt credit transfer' }));
   const table = within(await card.findByRole('table', { name: 'Receipt credit transfer history' }));
   expect(table.getByRole('row', { name: 'Sep 1, 2026 Client One Tax Advisory $1,225.00 Moved Receipt #9' })).toBeVisible();
   expect(screen.queryByText('Receipt history unavailable')).not.toBeInTheDocument();
   expect(creditCall).toHaveBeenCalledTimes(2);
});

test.each([
   ['From business', 'To business'],
   ['Receipt credit from business', 'Receipt credit to business']
])('%s and %s require separate business choices', async (sourceLabel, destinationLabel) => {
   entitiesCall.mockImplementation(async path => path === '/transfers' ? { transfers: [] } : { entities: [
      { billing_entity_id: 1, name: 'Tax', active: true, is_default: true },
      { billing_entity_id: 2, name: 'Advisory', active: true }
   ] });
   mount(<CreditTransferPage customerData={{}} />, 'admin');
   const field = label => screen.getByRole('combobox', { name: new RegExp(label, 'i') });
   const source = field('^' + sourceLabel), destination = field('^' + destinationLabel);
   await within(source).findByRole('option', { name: 'Tax' });
   for (const picker of [source, destination]) {
      expect(picker).toHaveValue('');
      expect(within(picker).getByRole('option', { name: 'Choose a business' })).toBeInTheDocument();
      expect(within(picker).queryByRole('option', { name: 'All businesses' })).not.toBeInTheDocument();
   }
   expect(source).toHaveAccessibleDescription('Business the credit comes from');
   expect(destination).toHaveAccessibleDescription('Business that receives the credit');
   fireEvent.change(source, { target: { value: '1' } });
   fireEvent.change(destination, { target: { value: '1' } });
   expect(destination).toHaveAccessibleDescription('Choose two different businesses');
   fireEvent.change(destination, { target: { value: '2' } });
   expect(screen.queryByText('Choose two different businesses')).not.toBeInTheDocument();
   expect(destination).toHaveAccessibleDescription('Business that receives the credit');
});

test('retainer credit distinguishes missing and empty data and uses the latest tree snapshot', async () => {
   entitiesCall.mockImplementation(async path => path === '/transfers' ? { transfers: [] } : { entities: [{ billing_entity_id: 1, name: 'Tax', active: true }] });
   const root = { retainer_id: 5, display_name: 'Deposit', billing_entity_id: 1, current_amount: -80, is_retainer_active: true, created_at: '2026-01-01' };
   const child = { ...root, parent_retainer_id: 5, retainer_id: 6, current_amount: -30, created_at: '2026-02-01' };
   fetchCustomerProfileInformation.mockResolvedValueOnce({ status: 200 })
      .mockResolvedValueOnce({ customerRetainerData: { treeGrid: { rows: [{ ...root, children: [child] }] } } })
      .mockResolvedValueOnce({ customerRetainerData: { customerRetainers: [] } });
   const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 7, display_name: 'Client One' }, { customer_id: 8, display_name: 'Client Two' }] } } };
   mount(<CreditTransferPage customerData={customerData} />, 'admin');
   await screen.findAllByRole('option', { name: 'Tax' });
   fireEvent.change(screen.getByLabelText(/^From business/), { target: { value: '1' } });
   fireEvent.change(screen.getByLabelText(/^Client/), { target: { value: '7' } });
   expect(await screen.findByText('Unable to load available credit.')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByRole('option', { name: 'Deposit — $30.00 available' })).toHaveValue('6');
   fireEvent.change(screen.getByLabelText(/^Client/), { target: { value: '8' } });
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(3));
   expect(screen.queryByText('Unable to load available credit.')).not.toBeInTheDocument();
   expect(screen.queryByText(/Deposit —/)).not.toBeInTheDocument();
});

import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import UpdateAccount, { changedFields, fromAccount } from './UpdateAccount';
import { fetchAccountInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { putUpdateAccount } from '../../../../Services/ApiCalls/PutCalls';

jest.mock('../../../../App', () => {
   const React = require('react');
   return { context: React.createContext({ loggedInUser: { accountID: 9001, userID: 90013, token: 't' } }) };
});
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountInformation: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putUpdateAccount: jest.fn() }));

const stored = {
   account_name: 'TEST FIXTURE ACCOUNT',
   account_type: 'Business',
   account_statement: 'Thank you for your business.',
   account_interest_statement: 'Interest applies after 30 days.',
   account_invoice_template_option: 'template_one',
   account_invoice_interest_rate: null
};

beforeEach(() => {
   fetchAccountInformation.mockResolvedValue({ account: { accountData: stored } });
   putUpdateAccount.mockResolvedValue({ status: 200, message: 'Successfully updated customer.' });
});

test('the form opens with the saved values, not blanks', async () => {
   render(<UpdateAccount />);
   expect(await screen.findByLabelText('Business Name')).toHaveValue('TEST FIXTURE ACCOUNT');
   expect(screen.getByLabelText('Statement To Appear On Invoices')).toHaveValue('Thank you for your business.');
   await waitFor(() => expect(screen.getByLabelText('Account Type')).toHaveValue('Business'));
   await waitFor(() => expect(screen.getByLabelText('Template')).toHaveValue('Template One'));
});

test('changing only the interest rate sends only the interest rate', async () => {
   render(<UpdateAccount />);
   fireEvent.change(await screen.findByLabelText('Interest Rate On Unpaid Invoices'), { target: { value: '1.5' } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save profile' })));
   expect(putUpdateAccount).toHaveBeenCalledTimes(1);
   expect(putUpdateAccount).toHaveBeenCalledWith({ account_invoice_interest_rate: 1.5 }, 't');
   expect(await screen.findByText('Account settings saved.')).toBeInTheDocument();
});

test('nothing changed: nothing is sent', async () => {
   render(<UpdateAccount />);
   await screen.findByLabelText('Business Name');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save profile' })));
   expect(putUpdateAccount).not.toHaveBeenCalled();
   expect(screen.getByText('Nothing changed, so nothing was saved.')).toBeInTheDocument();
});

test('a blank business name is refused before anything is sent', async () => {
   render(<UpdateAccount />);
   fireEvent.change(await screen.findByLabelText('Business Name'), { target: { value: '   ' } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save profile' })));
   expect(putUpdateAccount).not.toHaveBeenCalled();
   expect(screen.getByText('Business name is required.')).toBeInTheDocument();
});

test('if the saved settings do not load, the form cannot submit', async () => {
   fetchAccountInformation.mockResolvedValue([]);
   render(<UpdateAccount />);
   expect(await screen.findByText(/did not load, so nothing can be saved yet/)).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
});

test('an emptied picker is never sent as the text "null"', () => {
   const saved = fromAccount(stored);
   expect(changedFields(saved, { ...saved, accountType: null, template: null })).toEqual({});
   expect(changedFields(saved, { ...saved, accountType: 'Individual' })).toEqual({ account_type: 'individual' });
});

test('the interest rate is compared as a number, and blank is not the same as 0', () => {
   const savedRate = fromAccount({ ...stored, account_invoice_interest_rate: '1.50' });
   expect(changedFields(savedRate, { ...savedRate, interestForInvoices: '1.5' })).toEqual({});
   expect(changedFields(savedRate, { ...savedRate, interestForInvoices: ' 1.500 ' })).toEqual({});
   expect(changedFields(savedRate, { ...savedRate, interestForInvoices: '1.75' })).toEqual({ account_invoice_interest_rate: 1.75 });
   expect(changedFields(savedRate, { ...savedRate, interestForInvoices: '' })).toEqual({ account_invoice_interest_rate: null });

   const savedBlank = fromAccount(stored);
   expect(changedFields(savedBlank, { ...savedBlank, interestForInvoices: '0' })).toEqual({ account_invoice_interest_rate: 0 });
   const savedZero = fromAccount({ ...stored, account_invoice_interest_rate: 0 });
   expect(changedFields(savedZero, { ...savedZero, interestForInvoices: '' })).toEqual({ account_invoice_interest_rate: null });
   expect(changedFields(savedZero, { ...savedZero, interestForInvoices: '0.00' })).toEqual({});
});

test('the editable fields are locked while a save and its reload are pending', async () => {
   render(<UpdateAccount />);
   fireEvent.change(await screen.findByLabelText('Business Name'), { target: { value: 'Renamed' } });

   let finishSave;
   let finishReload;
   putUpdateAccount.mockImplementation(() => new Promise(resolve => (finishSave = resolve)));
   fetchAccountInformation.mockImplementation(() => new Promise(resolve => (finishReload = resolve)));

   const labels = ['Business Name', 'Account Type', 'Statement To Appear On Invoices', 'Interest Statement To Appear On Invoices', 'Interest Rate On Unpaid Invoices', 'Template'];
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save profile' })));
   labels.forEach(label => expect(screen.getByLabelText(label)).toBeDisabled());

   await act(async () => finishSave({ status: 200 }));
   labels.forEach(label => expect(screen.getByLabelText(label)).toBeDisabled());

   await act(async () => finishReload({ account: { accountData: { ...stored, account_name: 'Renamed' } } }));
   labels.forEach(label => expect(screen.getByLabelText(label)).toBeEnabled());
   expect(screen.getByLabelText('Business Name')).toHaveValue('Renamed');
});

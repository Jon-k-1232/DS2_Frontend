import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { context } from '../../App';
import { formatDate } from '../../Components/Design/gridFormatters';
import { downloadClientWork, fetchClientWork, fetchExclusions } from '../../Services/ApiCalls/AnalyticsCalls';
import ClientWorkPage from './ClientWorkPage';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({
   downloadClientWork: jest.fn(), fetchClientWork: jest.fn(), fetchExclusions: jest.fn()
}));
jest.mock('../../Components/BillingEntities/EntityPicker', () => ({ value, onChange }) => (
   <select aria-label='Billing business' value={value || ''} onChange={e => onChange(Number(e.target.value) || null)}>
      <option value=''>All businesses</option><option value='2'>Advisory</option>
   </select>
));

const customers = [{ customer_id: 1, display_name: 'Oak' }, { customer_id: 2, display_name: 'Elm' }];
const period = { asOf: '2026-06-01', recordedThrough: '2026-06-03T13:00:00Z' };
const first = { customer_id: 1, customer: 'Oak', hours: 1.236, unposted_hours: 1, work_value: 100, written_off: 12, billed: 88 };
const second = { customer_id: 2, customer: 'Elm', hours: 2, unposted_hours: 0, work_value: 200, written_off: 0, billed: 200 };
const clientWork = {
   period, clients: [first, second], definitions: { billed: 'Issued amounts' },
   totals: { hours: 3.236, unposted_hours: 1, work_value: 300, written_off: 12, billed: 288 }
};
const page = (accountID = 7) => (
   <context.Provider value={{ loggedInUser: { accountID, userID: 9 } }}><ClientWorkPage /></context.Provider>
);
const button = name => screen.getByRole('button', { name });
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function select(name) {
   const input = screen.getByRole('combobox', { name: 'Clients' });
   await waitFor(() => expect(input).toBeEnabled());
   fireEvent.change(input, { target: { value: name } });
   fireEvent.click(await screen.findByRole('option', { name: new RegExp(name) }));
}

beforeEach(() => {
   localStorage.clear();
   jest.resetAllMocks();
   fetchExclusions.mockResolvedValue({ exclusions: { customers, defaultExcludedIds: [1] } });
   fetchClientWork.mockResolvedValue({ clientWork });
   downloadClientWork.mockResolvedValue();
});

test('selects clients including default exclusions, validates dates and pins both exports', async () => {
   render(page());
   const year = new Date().getFullYear() - 1;
   expect(screen.getByLabelText('Start date')).toHaveValue(`${year}-01-01`);
   expect(screen.getByLabelText('End date')).toHaveValue(`${year}-12-31`);
   await waitFor(() => expect(screen.getByPlaceholderText('Search clients')).toBeEnabled());
   expect(button('Run')).toBeDisabled();
   await select('Oak');
   await select('Elm');
   change('End date', '');
   expect(button('Run')).toBeDisabled();
   change('Start date', '2025-02-01');
   change('End date', '2025-01-01');
   expect(button('Run')).toBeDisabled();
   change('End date', '2025-05-01');
   change('Billing business', '2');
   expect(fetchClientWork).not.toHaveBeenCalled();
   fireEvent.click(button('Run'));
   const filters = { customers: [1, 2], start: '2025-02-01', end: '2025-05-01', entityId: 2 };
   expect(fetchClientWork).toHaveBeenCalledWith(7, 9, filters);
   const table = within(await screen.findByRole('table'));
   expect(screen.getByText(/Through Jun 1, 2026/)).toHaveTextContent(`Known at ${formatDate(period.recordedThrough)}. Amounts in USD.`);
   expect(table.getByRole('row', { name: 'Oak (#1) 1.24 1.00 $100.00 $12.00 $88.00' })).toBeVisible();
   expect(table.getByRole('rowheader', { name: 'Elm (#2)' })).toBeVisible();
   expect(table.getByRole('row', { name: 'Total 3.24 1.00 $300.00 $12.00 $288.00' })).toBeVisible();
   expect(screen.getByText(/Issued amounts/)).toBeVisible();
   for (const format of ['csv', 'pdf']) {
      fireEvent.click(button(format.toUpperCase()));
      await waitFor(() => expect(button('Run')).toBeEnabled());
      expect(downloadClientWork).toHaveBeenCalledWith(7, 9, { ...filters, ...period, format }, expect.anything());
   }
   change('Billing business', '');
   expect(button('PDF')).toBeDisabled();
   expect(screen.queryByRole('table')).toBeNull();
});

test('remembers only available clients per account and discards obsolete runs', async () => {
   let finish, fail;
   fetchClientWork.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
   const view = render(page());
   await select('Elm');
   fireEvent.click(button('Run'));
   expect(fetchClientWork).toHaveBeenCalledWith(7, 9, expect.objectContaining({ entityId: 'all', customers: [2] }));
   change('Start date', '2000-01-01');
   fireEvent.click(button('Run'));
   await act(async () => finish({ clientWork }));
   expect(screen.queryByRole('table')).toBeNull();
   expect(button('Run')).toBeDisabled();
   view.rerender(page(8));
   await act(async () => fail(Error('Previous account')));
   expect(screen.queryByText('Previous account')).toBeNull();
   expect(button('Run')).toBeDisabled();
   expect(screen.queryByText(/Elm/)).toBeNull();
   view.rerender(page());
   expect(await screen.findByText(/Elm/)).toBeVisible();
   expect(button('Run')).toBeEnabled();
});

test('retries list and report errors and keeps an empty report available after download failure', async () => {
   fetchExclusions.mockRejectedValueOnce(Error('List unavailable')).mockResolvedValueOnce({ customers });
   fetchClientWork.mockRejectedValueOnce(Error('Report unavailable'))
      .mockResolvedValueOnce({ clientWork: { ...clientWork, clients: [], totals: {} } });
   downloadClientWork.mockRejectedValueOnce(Error('Download failed'));
   render(page());
   fireEvent.click(await screen.findByText('Retry'));
   await select('Oak');
   fireEvent.click(button('Run'));
   expect(await screen.findByText('Report unavailable')).toBeVisible();
   fireEvent.click(button('Run'));
   expect(await screen.findByText(/No activity/)).toBeVisible();
   fireEvent.click(button('CSV'));
   expect(await screen.findByText('Download failed')).toBeVisible();
   expect(button('PDF')).toBeEnabled();
   expect(screen.getByText(/Issued amounts/)).toBeVisible();
});

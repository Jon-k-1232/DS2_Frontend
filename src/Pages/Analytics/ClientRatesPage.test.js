import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ClientRatesPage from './ClientRatesPage';
import { context } from '../../App';
import { fetchClientRates, saveRateAgreement } from '../../Services/ApiCalls/AnalyticsCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchClientRates: jest.fn(), downloadClientRatesCsv: jest.fn(), saveRateAgreement: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const value = { ready: true, excludedIds: [], filter: null };
   return () => value;
});
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
jest.mock('@mui/x-data-grid', () => ({
   DataGrid: ({ rows, columns, onRowClick }) => (
      <div>
         {rows.map(row => (
            <div key={row.id}>
               <button onClick={() => onRowClick({ row })}>{row.display_name}</button>
               {columns.filter(column => column.renderCell).map(column => (
                  <span key={column.field}>{column.renderCell({ row, value: row[column.field], tabIndex: 0 })}</span>
               ))}
            </div>
         ))}
      </div>
   )
}));

const year = new Date().getFullYear();
const rates = {
   clientRates: {
      years: [year - 1, year],
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, years: {} }],
      firm: { years: {}, last_full_year: year - 1 }
   }
};
const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <ClientRatesPage />
         </context.Provider>
      </MemoryRouter>
   );
const openConfirmation = async () => {
   mount();
   fireEvent.click(await screen.findByRole('button', { name: 'Acme' }));
   fireEvent.change(screen.getByLabelText('Agreed $/hr'), { target: { value: '150' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save agreed rate' }));
   return screen.getByRole('dialog', { name: 'Save agreed rate' });
};

beforeEach(() => {
   fetchClientRates.mockResolvedValue(rates);
   saveRateAgreement.mockResolvedValue({ status: 200 });
});
afterEach(() => jest.restoreAllMocks());

test('saving an agreed rate asks first, and Cancel saves nothing and keeps the entry', async () => {
   const dialog = await openConfirmation();
   expect(within(dialog).getByText(`Save an agreed rate of $150.00/hr for Acme for ${year}?`)).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog', { name: 'Save agreed rate' })).not.toBeInTheDocument();
   expect(screen.getByLabelText('Agreed $/hr')).toHaveValue(150);
   expect(saveRateAgreement).not.toHaveBeenCalled();
});

test('confirming saves the rate and reloads the report', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Save rate' }));

   await waitFor(() => expect(fetchClientRates).toHaveBeenCalledTimes(2));
   expect(saveRateAgreement).toHaveBeenCalledTimes(1);
   expect(saveRateAgreement).toHaveBeenCalledWith(9001, 90013, { customerId: 3, year, agreedRate: 150 });
});

test('the confirmation stays open and busy until the save settles, and a double click saves once', async () => {
   let finish;
   saveRateAgreement.mockReturnValue(new Promise(resolve => (finish = resolve)));
   const dialog = await openConfirmation();
   const confirm = within(dialog).getByRole('button', { name: 'Save rate' });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(saveRateAgreement).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('dialog', { name: 'Save agreed rate' })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish({ status: 200 }));

   await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save agreed rate' })).not.toBeInTheDocument());
   await waitFor(() => expect(fetchClientRates).toHaveBeenCalledTimes(2));
   expect(saveRateAgreement).toHaveBeenCalledTimes(1);
});

test('a failed save closes the confirmation and shows the error in the history dialog, keeping the entry for a retry', async () => {
   saveRateAgreement.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Rate store unavailable' } } });
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Save rate' }));

   await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save agreed rate' })).not.toBeInTheDocument());
   const history = screen.getByRole('dialog', { name: 'Acme — billing history' });
   expect(within(history).getByRole('alert')).toHaveTextContent('Rate store unavailable');
   expect(within(history).getByLabelText('Agreed $/hr')).toHaveValue(150);
   expect(fetchClientRates).toHaveBeenCalledTimes(1);

   fireEvent.click(within(history).getByRole('button', { name: 'Save agreed rate' }));
   fireEvent.click(within(screen.getByRole('dialog', { name: 'Save agreed rate' })).getByRole('button', { name: 'Save rate' }));

   await waitFor(() => expect(fetchClientRates).toHaveBeenCalledTimes(2));
   expect(saveRateAgreement).toHaveBeenCalledTimes(2);
   expect(screen.queryByText('Rate store unavailable')).not.toBeInTheDocument();
});

test('a failed rates load shows an error instead of an empty list, and Retry loads it', async () => {
   jest.spyOn(console, 'error').mockImplementation(() => {});
   fetchClientRates.mockRejectedValueOnce(new Error('Rates unavailable'));
   mount();
   expect(await screen.findByText('Rates unavailable')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByRole('button', { name: 'Acme' })).toBeInTheDocument();
   expect(screen.queryByText('Rates unavailable')).not.toBeInTheDocument();
   expect(fetchClientRates).toHaveBeenCalledTimes(2);
});

test('a rate cell says what its billed amount and its hours each cover', async () => {
   fetchClientRates.mockResolvedValue({ clientRates: {
      years: [year - 1],
      firm: { years: {}, last_full_year: year - 1 },
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, years: { [year - 1]: { effective_rate: 100, total_billed: 1500, hours: 12 } } }]
   } });
   mount();
   fireEvent.mouseOver(await screen.findByText('$100.00'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent(
      "Billed $1,500.00 is all net billing dated in the year, while the rate is the time portion of that year's issued statements divided by their 12 supporting hours."
   );
});

test('a charge-only year says its rate is unavailable instead of dividing by no hours', async () => {
   fetchClientRates.mockResolvedValue({ clientRates: {
      years: [year - 1],
      firm: { years: {}, last_full_year: year - 1 },
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, years: { [year - 1]: { effective_rate: null, total_billed: 750, hours: 0 } } }]
   } });
   mount();
   const cell = (await screen.findByRole('button', { name: 'Acme' })).nextElementSibling.firstElementChild;
   expect(cell).toHaveTextContent('—');
   fireEvent.mouseOver(cell);
   const tip = await screen.findByRole('tooltip');
   expect(tip).toHaveTextContent("Billed $750.00 is all net billing dated in the year. The rate is unavailable because that year's issued statements have no supporting hours.");
   expect(tip).not.toHaveTextContent('divided by');
});

test('the median growth tile says which pairs count and what it shows when none does', async () => {
   fetchClientRates.mockResolvedValue({ clientRates: { years: [year - 1], clients: [], firm: { years: {}, last_full_year: year - 1, median_yoy_pct: 0 } } });
   mount();
   const growth = await screen.findByRole('group', { name: 'Median YoY rate growth' });
   expect(growth).toHaveTextContent('0.0%');
   fireEvent.mouseOver(growth);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('clients with a nonzero rate in both of the last two full years; 0% is shown when no client qualifies.');
});

test('shows firm rates and explains each derived client amount', async () => {
   const formula = 'Last effective rate adjusted by median growth.';
   fetchClientRates.mockResolvedValue({ clientRates: {
      years: [year - 1],
      firm: { last_full_year: year - 1, years: { [year - 1]: { median_rate: 120 } }, median_yoy_pct: 5.5, suggestion_formula: formula },
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, suggested_rate: 125,
         years: { [year - 1]: { rate_variance: -15, margin: 1120 } } }]
   } });
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Client rates' })).toBeVisible();
   expect(await screen.findByRole('group', { name: `Firm median rate ${year - 1}` })).toHaveTextContent('$120.00');
   const growth = screen.getByRole('group', { name: 'Median YoY rate growth' });
   expect(growth).toHaveTextContent('+5.5%');
   for (const [target, definition] of [
      [growth, `The median percentage change in effective rate for clients with a nonzero rate in both of the last two full years; 0% is shown when no client qualifies. Suggested rate = ${formula}`],
      [screen.getByText('-$15.00'), 'Effective hourly rate minus the agreed hourly rate'],
      [screen.getByText('$1,120.00'), 'Net issued for the cohort minus the cost of its labor'],
      [screen.getByText('$125.00'), formula]
   ]) {
      fireEvent.mouseOver(target);
      expect(await screen.findByRole('tooltip')).toHaveTextContent(definition);
      fireEvent.mouseLeave(target);
      await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
   }
});

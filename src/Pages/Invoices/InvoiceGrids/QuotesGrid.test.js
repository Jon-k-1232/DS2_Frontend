import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import QuotesGrid from './QuotesGrid';
import { context } from '../../../App';
import { fetchQuotesList } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchQuotesList: jest.fn() }));
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ __esModule: true, default: () => null, filterEntityGrid: grid => grid }));
jest.mock('../../../Components/DataGrids/DataGrid', () => ({ title, tableData }) => <div>{`${title}: ${tableData.rows.length} rows`}</div>);

function Harness() {
   const [data, setData] = useState({ customersList: {} });
   return (
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <QuotesGrid customerData={data} setCustomerData={setData} />
      </context.Provider>
   );
}

test('a failed quotes load shows an error instead of loading forever, and Retry refetches', async () => {
   // fetchQuotesList resolves an empty array when the request fails.
   fetchQuotesList.mockResolvedValueOnce([]).mockResolvedValue({ activeQuoteData: { grid: { rows: [{ id: 1 }], columns: [] } } });
   render(<Harness />);
   expect(await screen.findByRole('alert')).toHaveTextContent('Quotes could not be loaded.');
   expect(screen.queryByRole('status', { name: 'Loading quotes' })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Quotes: 1 rows')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchQuotesList).toHaveBeenCalledTimes(2);
});

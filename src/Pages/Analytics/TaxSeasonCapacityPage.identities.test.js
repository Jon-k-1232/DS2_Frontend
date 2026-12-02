import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TaxSeasonCapacityPage from './TaxSeasonCapacityPage';
import { context } from '../../App';
import { fetchTaxSeasonCapacity } from '../../Services/ApiCalls/AnalyticsCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchTaxSeasonCapacity: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const value = { ready: true, excludedIds: [], filter: null };
   return () => value;
});

it('shows a billing increment in full and other hours to two decimals', async () => {
   fetchTaxSeasonCapacity.mockResolvedValue({ taxSeasonCapacity: {
      current: [{ user_id: 90011, employee: 'Alex', week: 2, hours: 0.1667 }], prior: [{ user_id: 90011, employee: 'Alex', week: 2, hours: '1.5' }]
   } });
   render(<MemoryRouter><context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}><TaxSeasonCapacityPage /></context.Provider></MemoryRouter>);
   expect(await screen.findByRole('button', { name: /0\.1667 hrs vs 1\.50 last year/ })).toBeInTheDocument();
   expect(screen.getByRole('group', { name: `Total hours ${new Date().getFullYear()}` })).toHaveTextContent('0.1667');
   expect(screen.getByRole('group', { name: `Total hours ${new Date().getFullYear() - 1}` })).toHaveTextContent('1.50');
   // The firm table and the opened employee table.
   expect(screen.getAllByRole('cell', { name: '0.1667' })).toHaveLength(2);
   expect(screen.getAllByRole('cell', { name: '1.50' })).toHaveLength(2);
});

it('F35 keeps same-name employee cards distinct across current and prior years', async () => {
   fetchTaxSeasonCapacity.mockResolvedValue({ taxSeasonCapacity: { current: [
      { user_id: 90011, employee: 'Alex', week: 2, hours: 4 }, { user_id: 90012, employee: 'Alex', week: 2, hours: 6 }
   ], prior: [
      { user_id: 90011, employee: 'Alex', week: 2, hours: 1 }, { user_id: 90012, employee: 'Alex', week: 2, hours: 3 }
   ] } });
   render(<MemoryRouter><context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}><TaxSeasonCapacityPage /></context.Provider></MemoryRouter>);
   expect(screen.getByRole('heading', { level: 1, name: 'Tax season capacity' })).toBeVisible();
   const larger = await screen.findByRole('button', { name: /Alex \(#90012\).*6\.00 hrs vs 3\.00 last year/ });
   const smaller = screen.getByRole('button', { name: /Alex \(#90011\).*4\.00 hrs vs 1\.00 last year/ });
   expect(larger).toHaveAttribute('aria-expanded', 'true');
   expect(smaller).toHaveAttribute('aria-expanded', 'false');
   expect(within(screen.getByRole('region', { name: /Alex \(#90012\)/ })).getByRole('cell', { name: '6.00' })).toBeVisible();
   fireEvent.click(smaller);
   expect(within(screen.getByRole('region', { name: /Alex \(#90011\)/ })).getByRole('cell', { name: '4.00' })).toBeInTheDocument();
   const tile = screen.getByRole('group', { name: 'Change %' });
   expect(tile).toHaveTextContent('+150.0%');
   fireEvent.mouseOver(tile);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Change in total hours divided by prior-year hours');
});

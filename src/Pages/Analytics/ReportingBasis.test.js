import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReportingBasis from './ReportingBasis';

test('the billing performance link navigates inside the router instead of reloading the page', () => {
   render(
      <MemoryRouter initialEntries={['/reports/time']}>
         <Routes>
            <Route path='/reports/time' element={<ReportingBasis kind='rates' />} />
            <Route path='/reports/billing-performance' element={<p>Billing performance destination</p>} />
         </Routes>
      </MemoryRouter>
   );
   expect(screen.getByText(/Rates and margins use issued statement cohorts/)).toBeInTheDocument();
   const link = screen.getByRole('link', { name: 'Billing performance and cost provenance' });
   expect(link).toHaveAttribute('href', '/reports/billing-performance');
   fireEvent.click(link);
   expect(screen.getByText('Billing performance destination')).toBeInTheDocument();
   expect(screen.queryByText(/Rates and margins use issued statement cohorts/)).not.toBeInTheDocument();
});

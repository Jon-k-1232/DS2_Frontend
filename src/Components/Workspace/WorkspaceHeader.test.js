import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WorkspaceHeader from './WorkspaceHeader';

test('invoice details show breadcrumbs and page help, and focus the main content', () => {
   render(<MemoryRouter initialEntries={['/billing/invoices/7/work']}><main id='main-content' tabIndex={-1}><WorkspaceHeader /></main></MemoryRouter>);
   const breadcrumbs = screen.getByRole('navigation', { name: 'Breadcrumbs' });
   for (const label of ['Billing', 'Invoices', 'Details']) expect(breadcrumbs).toHaveTextContent(label);
   expect(screen.getByRole('button', { name: 'About this page' })).toBeVisible();
   expect(screen.getByRole('main')).toHaveFocus();
   expect(document.title).toBe('Invoices | DS2');
});

test('tracker history has its own breadcrumb', () => {
   render(<MemoryRouter initialEntries={['/time-tracking/history']}><WorkspaceHeader /></MemoryRouter>);
   expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveTextContent('Your trackers');
});

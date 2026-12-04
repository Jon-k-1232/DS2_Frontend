import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import WorkspaceHeader from './WorkspaceHeader';

test('invoice details show breadcrumbs and page help, and focus the main content', () => {
   render(<MemoryRouter initialEntries={['/billing/invoices/7/work']}><main id='main-content' tabIndex={-1}><WorkspaceHeader /></main></MemoryRouter>);
   const breadcrumbs = screen.getByRole('navigation', { name: 'Breadcrumbs' });
   for (const label of ['Billing', 'Invoices', 'Invoice details and Void and rebill']) expect(breadcrumbs).toHaveTextContent(label);
   expect(screen.getByRole('button', { name: 'About this page' })).toBeVisible();
   expect(screen.getByRole('main')).toHaveFocus();
   expect(document.title).toBe('Invoices | DS2');
});

const mount = path => render(<MemoryRouter initialEntries={[path]}><WorkspaceHeader /></MemoryRouter>);

test('client help stays open across the default Statements redirect', () => {
   function Redirect() {
      const navigate = useNavigate();
      return <button onClick={() => navigate('/clients/7/statements', { replace: true })}>Redirect</button>;
   }
   render(<MemoryRouter initialEntries={['/clients/7']}><WorkspaceHeader /><Redirect /></MemoryRouter>);
   const redirect = screen.getByRole('button', { name: 'Redirect' });
   fireEvent.click(screen.getByRole('button', { name: 'About Client statements' }));
   fireEvent.click(redirect);
   expect(screen.getByRole('dialog', { name: 'About Client statements' })).toBeVisible();
});

test('a trailing slash is still the list page', () => {
   mount('/clients/');
   expect(screen.getByTestId('workspace-title')).toHaveTextContent(/^Clients$/);
   expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

test.each([
   ['/clients/7/receipts', 'Client receipts', '/clients'],
   ['/clients/7/edit/', 'Edit client', '/clients'],
   ['/payments/receipts/9', 'Receipt details', '/payments/receipts'],
   ['/payments/receipts/legacy', 'Legacy payments', '/payments/receipts'],
   ['/payments/receipts/legacy/5/delete', 'Delete legacy payment', '/payments/receipts'],
   ['/work/jobs/11/edit', 'Edit job', '/work/jobs'],
   ['/work/entries/8/555/edit', 'Edit work entry', '/work/entries'],
   ['/billing/recurring/new', 'New recurring plan', '/billing/recurring'],
   ['/settings/entities/cutover', 'Opening balances', '/settings/entities']
])('%s is named %s and links back to its list', (path, title, list) => {
   mount(path);
   expect(screen.getByTestId('workspace-title').textContent).toBe(title);
   expect(screen.getByRole('link')).toHaveAttribute('href', list);
});

test('a parent crumb is a quiet router link, not a browser-default blue underlined one', () => {
   mount('/clients/7/receipts');
   const link = screen.getByRole('link', { name: 'Clients' });
   expect(link).toHaveClass('MuiLink-root', 'MuiLink-underlineHover');
   expect(link).toHaveAttribute('href', '/clients');
   expect(link).toHaveStyle({ textDecoration: 'none' });
});

test('a group named like its page is shown once', () => {
   mount('/clients/7/receipts');
   const breadcrumbs = screen.getByRole('navigation', { name: 'Breadcrumbs' });
   expect(breadcrumbs.textContent.match(/Clients/g)).toHaveLength(1);
   expect(screen.getAllByText('Clients')).toHaveLength(1);
   expect(screen.getByTestId('workspace-title')).toHaveTextContent('Client receipts');
});

test('tracker history has its own breadcrumb', () => {
   render(<MemoryRouter initialEntries={['/time-tracking/history']}><WorkspaceHeader /></MemoryRouter>);
   expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveTextContent('Your trackers');
});

import { render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import DashboardLayout from '.';

jest.mock('./AccountPopover', () => () => <button aria-label='Account menu' />);
jest.mock('../../Components/Notifications/NotificationBell', () => () => <button aria-label='Notifications' />);
jest.mock('./DashboardSidebar', () => () => null);
jest.mock('../../Routes/PrivateRoute', () => () => <div>Page body</div>);

const mount = (path, props) =>
   render(
      <ThemeProvider theme={createTheme()}>
         <MemoryRouter initialEntries={[path]}>
            <DashboardLayout {...props} />
         </MemoryRouter>
      </ThemeProvider>
   );
const crumbs = () => screen.getByRole('navigation', { name: 'Breadcrumbs' });

test('one top bar holds the menu toggle, breadcrumbs, page help, notifications and account', () => {
   mount('/billing/invoices');
   expect(screen.getAllByRole('banner')).toHaveLength(1);
   const bar = within(screen.getByRole('banner'));
   expect(screen.getAllByRole('navigation', { name: 'Breadcrumbs' })).toHaveLength(1);
   expect(screen.getByRole('banner')).toContainElement(crumbs());
   expect(screen.getByRole('main')).not.toContainElement(crumbs());
   expect(crumbs()).toHaveTextContent('Billing');

   // The page is named once, by the bold last crumb.
   const current = screen.getByText('Invoices');
   expect(screen.getByTestId('workspace-title')).toBe(current);
   expect(current).toHaveAttribute('aria-current', 'page');
   expect(current).toHaveStyle({ fontWeight: 700 });

   // jsdom matches no media query, so both width variants of the menu toggle render.
   const inOrder = [bar.getByRole('button', { name: 'Toggle menu' }), crumbs(), bar.getByRole('button', { name: 'About this page' }),
      bar.getByRole('button', { name: 'Notifications' }), bar.getByRole('button', { name: 'Account menu' })];
   inOrder.slice(1).forEach((element, index) => expect(inOrder[index].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
});

test('a detail page links back to its list and ends on its own title', () => {
   mount('/billing/invoices/7/work');
   expect(within(crumbs()).getByRole('link', { name: 'Invoices' })).toHaveAttribute('href', '/billing/invoices');
   expect(screen.getByTestId('workspace-title')).toHaveTextContent('Invoice details and Void and rebill');
});

test('the route-change focus on the page draws no ring, and only the page loses it', () => {
   mount('/billing/invoices');
   const main = screen.getByRole('main');
   expect(main).toHaveFocus();
   const css = document.head.textContent + [...document.styleSheets].map(sheet => [...sheet.cssRules].map(rule => rule.cssText).join('')).join('');
   const own = [...main.classList].find(name => name.startsWith('css-'));
   // The rule applies only while the route-change marker is on the page.
   expect(main).toHaveAttribute('data-route-focus');
   expect(css).toMatch(new RegExp(`\\.${own}\\[data-route-focus\\]:focus[^{]*\\{[^}]*outline:\\s*none`));
   expect(css).not.toMatch(new RegExp(`\\.${own}:focus[^{]*\\{[^}]*outline:\\s*none`));
});

test('keyboard focus on the page from the skip link, and on a control inside, is not marked as route focus', () => {
   mount('/billing/invoices');
   const main = screen.getByRole('main');
   // Focus moves off the page: the route marker is cleared.
   screen.getByRole('link', { name: 'Skip to content' }).focus();
   expect(main).not.toHaveAttribute('data-route-focus');
   // Following the skip link focuses the page again, now by keyboard.
   main.focus();
   expect(main).toHaveFocus();
   expect(main).not.toHaveAttribute('data-route-focus');
   // A focusable control inside the page keeps its own styles.
   const inner = document.createElement('button');
   main.appendChild(inner);
   inner.focus();
   expect(inner).toHaveFocus();
   expect(main).not.toHaveAttribute('data-route-focus');
   expect(inner).not.toHaveAttribute('data-route-focus');
});

test('a page with no menu entry or help is still named', () => {
   mount('/unlisted', { pageTitle: 'Unlisted page' });
   expect(screen.getByTestId('workspace-title')).toHaveTextContent('Unlisted page');
});

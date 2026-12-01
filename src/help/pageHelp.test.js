import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import navigation from '../Routes/navigation.json';
import { fetchMenuOptions } from '../Routes/GroupedRoutes/CustomerRoutes/CustomerProfileSubRoutes';
import WorkspaceHeader from '../Components/Workspace/WorkspaceHeader';
import { context } from '../App';
import { pageHelp, helpForPath, renderHelpMarkdown } from './pageHelp';
import typography from '../Theme/typography';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
const leaves = navigation.flatMap(group => group.children);
test.each(leaves)('help explains $path in five business bullets', ({ path }) => {
  expect(pageHelp[path]).toBeDefined();
  expect(pageHelp[path].bullets).toHaveLength(5);
  expect(pageHelp[path].bullets.every(bullet => bullet.length > 20)).toBe(true);
  expect(helpForPath(path)).toBe(pageHelp[path]);
});
test('all client tabs have their own matching help, including Overview and Edit client', () => {
  for (const tab of fetchMenuOptions(jest.fn(), true, '/clients/123', true, true)) {
    const route = tab.route.replace('/123', '/:customerId');
    expect(pageHelp[route]).toBeDefined();
    expect(helpForPath(tab.route)).toBe(pageHelp[route]);
  }
});
test('help has no stale sidebar keys and the Obsidian document is the generated content', () => {
  const destinations = [...leaves.map(p => p.path), ...fetchMenuOptions(jest.fn(), true, '/clients/123', true, true).map(tab=>tab.route.replace('/123','/:customerId')), '/billing/invoices/:invoiceId', '/payments/receipts/:receiptId', '/settings/entities/cutover', '/dashboard/app'];
  for (const route of Object.keys(pageHelp)) {
    expect(destinations).toContain(route);
  }
  expect(renderHelpMarkdown()).toContain('# About DS2 pages');
});

// The mirror lives in the backend checkout: the sibling DS2_Backend, or DS2_BACKEND_DIR when set (as in
// e2e/lib/paths.js). The only skip is GitHub Actions with no backend repo root at all (CI has no sibling).
// Anywhere else, a missing repo root or a missing page-help.md inside a present repo fails the test.
const fs = require('fs');
const path = require('path');
const backendOverride = process.env.DS2_BACKEND_DIR;
const backendRoot = backendOverride ? path.resolve(backendOverride) : path.resolve(__dirname, '../../../DS2_Backend');
const pageHelpMirror = path.join(backendRoot, 'docs/platform/page-help.md');
const backendRootPresent = fs.existsSync(backendRoot) && fs.statSync(backendRoot).isDirectory();
// An explicit DS2_BACKEND_DIR that does not exist is a misconfiguration, not an absent sibling: never skip it.
const skipMirror = process.env.GITHUB_ACTIONS === 'true' && !backendOverride && !backendRootPresent;
if (skipMirror) {
  console.info(`page-help mirror comparison skipped: ${backendRoot} not found (GitHub Actions, no sibling DS2_Backend checkout). Run it in the local release gate.`);
}
(skipMirror ? test.skip : test)('the Obsidian page-help document in DS2_Backend is the generated content', () => {
  if (!backendRootPresent) {
    throw new Error(`DS2_Backend checkout not found at ${backendRoot}. Put it beside this checkout or set DS2_BACKEND_DIR=/path/to/DS2_Backend.`);
  }
  if (!fs.existsSync(pageHelpMirror)) {
    throw new Error(`${pageHelpMirror} is missing from the DS2_Backend checkout at ${backendRoot}.`);
  }
  expect(fs.readFileSync(pageHelpMirror, 'utf8')).toBe(renderHelpMarkdown());
});
test('billing rules help explains the Billable boxes, business setting, Bill anyway and the Post to buttons', () => {
  const text = route => pageHelp[route].bullets.join(' ');
  for (const route of ['/settings/work-descriptions', '/settings/job-types', '/settings/job-categories']) {
    expect(text(route)).toMatch(/Billable boxes/);
    expect(text(route)).toMatch(/Only admins and super admins change Billable boxes/);
    expect(text(route)).toMatch(/Clear rule/);
  }
  expect(text('/settings/job-categories')).toMatch(/Business column/);
  expect(text('/settings/job-types')).toMatch(/which category blocks it/);
  expect(text('/settings/entities')).toMatch(/Bill work types that aren’t checked/);
  expect(text('/settings/entities')).toMatch(/explicit not-billable rules always apply/);
  expect(text('/work/review')).toMatch(/No matching job/);
  expect(text('/work/review')).toMatch(/“Post to …” button/);
  expect(text('/work/review')).toMatch(/retry it: the retry cannot post twice/);
  expect(text('/work/entries')).toMatch(/Bill anyway/);
  expect(renderHelpMarkdown()).toContain('“Post to …” button');
  expect(renderHelpMarkdown()).not.toMatch(/<job>/);
});
test('longest route wins and unknown routes cannot display misleading help', () => {
  expect(helpForPath('/work/review/entities')).toBe(pageHelp['/work/review/entities']);
  expect(helpForPath('/clients/123/auditRecord')).toBe(pageHelp['/clients/:customerId/auditRecord']);
  expect(helpForPath('/billing/invoices/456/work')).toBe(pageHelp['/billing/invoices/:invoiceId']);
  expect(helpForPath('/not-a-page')).toBeNull();
});
test('shared information button is keyboard reachable, opens, closes with Escape and restores focus', async () => {
  render(<MemoryRouter initialEntries={['/billing/credit-memos']}><context.Provider value={{ loggedInUser: { accessLevel: 'admin' } }}><main id="main-content" tabIndex={-1}><WorkspaceHeader /></main></context.Provider></MemoryRouter>);
  const button = screen.getByRole('button', { name: 'About this page' });
  for (let i = 0; i < 12 && document.activeElement !== button; i += 1) userEvent.tab();
  expect(button).toHaveFocus();
  userEvent.keyboard('{Enter}');
  expect(await screen.findByRole('dialog', { name: 'About Credit memos' })).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(screen.getByRole('dialog')).toHaveTextContent('lower billed revenue');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(button).toHaveFocus();
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Close page help' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
test('buttons retain the sentence case written by the page', () => {
  expect(typography.button.textTransform).toBe('none');
});

import { render, screen } from '@testing-library/react';
import { context } from '../../App';
import { fetchServerHealth } from '../../Services/ApiCalls/FetchCalls';
import ServerStatus from './ServerStatus';

jest.mock('../../Services/ApiCalls/FetchCalls', () => ({ fetchServerHealth: jest.fn() }));
jest.mock('../../App', () => {
   const { createContext } = require('react');
   return { context: createContext({}) };
});

const renderStatus = () => render(
   <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, token: 't' } }}>
      <ServerStatus />
   </context.Provider>
);

test('each status says Up or Down in text and its dot is hidden from assistive technology', async () => {
   fetchServerHealth.mockResolvedValue({ fileSystem: { message: 'UP' }, cpu: { message: 'DOWN' }, database: { message: 'UP' }, backendEnvironmentName: 'test' });
   const { container } = renderStatus();
   expect(await screen.findAllByText('Up')).toHaveLength(2);
   expect(screen.getAllByText('Down')).toHaveLength(1);
   const dots = container.querySelectorAll('svg');
   expect(dots).toHaveLength(3);
   dots.forEach(dot => expect(dot).toHaveAttribute('aria-hidden', 'true'));
});

// WCAG AA needs 4.5:1 for caption-sized text; the drawer background is #1c2536.
const luminance = hex => {
   const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
   return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
   const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
   return (hi + 0.05) / (lo + 0.05);
};

// jsdom can leave an inherited text color empty on the caption.
const textColor = element => {
   const color = getComputedStyle(element).color;
   return !color || color === 'inherit' ? textColor(element.parentElement) : color;
};

test('the status text and row labels have at least 4.5:1 contrast against the drawer background', async () => {
   fetchServerHealth.mockResolvedValue({ fileSystem: { message: 'UP' }, cpu: { message: 'UP' }, database: { message: 'UP' }, backendEnvironmentName: 'test' });
   const { container } = renderStatus();
   await screen.findAllByText('Up');
   const panel = container.firstChild;
   const toHex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');
   const background = toHex(getComputedStyle(panel).backgroundColor);
   expect(contrast(toHex(textColor(screen.getAllByText('Up')[0])), background)).toBeGreaterThanOrEqual(4.5);
   expect(contrast(toHex(textColor(screen.getByText('Server health:'))), background)).toBeGreaterThanOrEqual(4.5);
});

import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router-dom';
import NavSection from './NavSection';
import {buildSidebarRoutes} from '../Routes/SidebarRoutes';
function Location(){return <output>{useLocation().pathname}</output>;}
const mount=(path,accessLevel)=>render(<MemoryRouter initialEntries={[path]}><NavSection navConfig={buildSidebarRoutes({accessLevel})}/><Location/></MemoryRouter>);
const group=title=>screen.getByRole('button',{name:title,exact:true});
test('clicking a group opens its first page and expands it; leaves are real links',()=>{
 mount('/clients','admin');
 const first=buildSidebarRoutes({accessLevel:'admin'}).find(g=>g.title==='Billing').children[0];
 expect(group('Billing')).toHaveAttribute('aria-expanded','false');
 fireEvent.click(group('Billing'));
 expect(group('Billing')).toHaveAttribute('aria-expanded','true');
 expect(screen.getByRole('status')).toHaveTextContent(first.path);
 expect(screen.getByRole('link',{name:first.title,exact:true})).toHaveAttribute('aria-current','page');
 fireEvent.click(screen.getByRole('link',{name:'Recurring plans',exact:true}));
 expect(screen.getByRole('status')).toHaveTextContent('/billing/recurring');
 expect(screen.getByRole('link',{name:'Recurring plans',exact:true})).toHaveAttribute('aria-current','page');
 // Clicking the open group again returns to its first page and keeps it open.
 fireEvent.click(group('Billing'));
 expect(screen.getByRole('status')).toHaveTextContent(first.path);
 expect(group('Billing')).toHaveAttribute('aria-expanded','true');
});
test('the chevron expands and collapses a group without changing the page',()=>{
 mount('/clients','admin');
 fireEvent.click(screen.getByRole('button',{name:'Expand Billing menu'}));
 expect(group('Billing')).toHaveAttribute('aria-expanded','true');
 expect(screen.getByRole('link',{name:'Recurring plans',exact:true})).toBeInTheDocument();
 expect(screen.getByRole('status')).toHaveTextContent('/clients');
 fireEvent.click(screen.getByRole('button',{name:'Collapse Billing menu'}));
 expect(group('Billing')).toHaveAttribute('aria-expanded','false');
 expect(screen.getByRole('button',{name:'Expand Billing menu'})).toHaveAttribute('aria-expanded','false');
 expect(screen.getByRole('status')).toHaveTextContent('/clients');
});
test('a group opens the first page this role may see, and a group with none is absent',()=>{
 mount('/time-tracking/history','employee');
 fireEvent.click(group('Time Tracking'));
 expect(screen.getByRole('status')).toHaveTextContent('/time-tracking/upload');
 expect(screen.queryByRole('link',{name:'Employee trackers',exact:true})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Payments & Credits'})).not.toBeInTheDocument();
 expect(screen.queryByRole('link',{name:'Credit transfers'})).not.toBeInTheDocument();
});
test('deep links open the correct category and employee menus contain only permitted links',()=>{
 mount('/time-tracking/history','employee');
 expect(group('Time Tracking')).toHaveAttribute('aria-expanded','true');expect(screen.getAllByRole('link')).toHaveLength(2);expect(screen.getByRole('link',{name:'Your trackers'})).toHaveAttribute('aria-current','page');expect(screen.queryByRole('button',{name:'Settings'})).not.toBeInTheDocument();
});
test('Clients, a group with one page, is a direct link with no expand control',()=>{
 mount('/billing/invoices','admin');
 const clients=screen.getByRole('link',{name:'Clients'});
 expect(clients).toHaveAttribute('href','/clients');
 expect(clients).not.toHaveAttribute('aria-current');
 expect(clients.querySelector('svg')).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Clients'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/Clients menu/})).not.toBeInTheDocument();
 fireEvent.click(clients);
 expect(screen.getByRole('status')).toHaveTextContent('/clients');
 expect(clients).toHaveAttribute('aria-current','page');
});
test('the Clients link stays current on a client page',()=>{
 mount('/clients/7/statements','admin');
 expect(screen.getByRole('link',{name:'Clients'})).toHaveAttribute('aria-current','page');
});
test('each child link displays its own icon or inherits the group icon',()=>{
 const group=buildSidebarRoutes({accessLevel:'employee'}).find(g=>g.title==='Time Tracking');
 const [upload,history]=group.children;
 render(<MemoryRouter initialEntries={[upload.path]}><NavSection navConfig={[{...group,children:[upload,{...history,icon:'eva:clock-fill'}]}]}/></MemoryRouter>);
 const icon=title=>screen.getByRole('link',{name:title}).querySelector('svg[aria-hidden="true"]');
 const parentIcon=screen.getByRole('button',{name:group.title,exact:true}).querySelector('svg');
 const shape=svg=>svg.querySelector('path').getAttribute('d');
 expect(icon(upload.title)).toBeVisible();
 expect(shape(icon(upload.title))).toEqual(shape(parentIcon));
 expect(icon(history.title)).toBeVisible();
 expect(shape(icon(history.title))).not.toEqual(shape(parentIcon));
});

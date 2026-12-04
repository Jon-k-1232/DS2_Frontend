import { useLayoutEffect } from 'react';
import { Link as RouterLink, matchPath, useLocation } from 'react-router-dom';
import { Breadcrumbs, Link, Stack, Typography } from '@mui/material';
import { pageForPath } from '../../Routes/SidebarRoutes';
import { helpForPath, pageHelpPath } from '../../help/pageHelp';
import PageHelpButton from './PageHelpButton';

// Record pages are `<base>/<record>/<action>`; each base names its record.
const records={'/work/entries/:customerId':'work entry','/work/jobs':'job','/payments/receipts/legacy':'legacy payment','/payments/retainers':'retainer','/receivables/write-offs':'write-off','/settings/job-types':'job type','/settings/job-categories':'job category','/settings/work-descriptions':'work description','/settings/users':'user'};
const actions=['view','edit','delete','reverse'];

// The name of a page below a menu page: its record and action, else the title of its own help.
function nestedTitle(path,listPath){
 const at=pattern=>matchPath(pattern,path);
 if(path.endsWith('/selected'))return 'Select a record';
 if(at('/payments/receipts/legacy'))return 'Legacy payments';
 for(const [base,noun] of Object.entries(records)){
  const action=at(`${base}/:recordId/:action`)?.params.action;
  if(actions.includes(action))return `${action.charAt(0).toUpperCase()}${action.slice(1)} ${noun}`;
 }
 const help=helpForPath(path);
 if(help && help!==helpForPath(listPath))return help.title;
 if(at('/billing/recurring/new'))return 'New recurring plan';
 if(at('/billing/recurring/:planId'))return 'Recurring plan';
 if(at('/settings/entities/:entityId'))return 'Billing business';
 return 'Details';
}

// The breadcrumbs and page help in the top bar. The bold last crumb is the page's visible name.
// `fallbackTitle` names a page that has neither a menu entry nor help.
export default function WorkspaceHeader({ fallbackTitle }) {
 const {pathname}=useLocation();
 const path=pageHelpPath(pathname);
 const help=helpForPath(path);
 const page=pageForPath(path) || (help && {title:help.title,group:'Workspace',path}) || (fallbackTitle ? {title:fallbackTitle,path} : null);
 useLayoutEffect(()=>{
  document.title=`${page?.title || 'DS2'} | DS2`;
  const main=document.getElementById('main-content');
  if(main && document.activeElement?.getAttribute('role')!=='tab'){
   // Marks this focus as the route change's own, so the layout hides its ring only for it. Any later focus,
   // such as the Skip to content link's, shows the ring.
   main.setAttribute('data-route-focus','');
   main.addEventListener('blur',()=>main.removeAttribute('data-route-focus'),{once:true});
   main.focus({preventScroll:true});
  }
 },[path,page?.title]);
 if(!page)return null;
 const isDetail=path!==page.path;
 const helpLabel=help && matchPath('/clients/:customerId/*',path) ? `About ${help.title}` : undefined;
 const current=label=><Typography data-testid='workspace-title' aria-current='page' color='text.primary' fontWeight={700} noWrap>{label}</Typography>;
 return<Stack direction='row' alignItems='center' justifyContent='space-between' gap={1} sx={{minWidth:0}}>
  <Breadcrumbs aria-label='Breadcrumbs' sx={{minWidth:0,'& ol':{flexWrap:'nowrap'},'& li':{minWidth:0,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}}>
   {page.group && page.group!==page.title && <Typography color='text.secondary' noWrap>{page.group}</Typography>}
   {isDetail?<Link component={RouterLink} to={page.path} underline='hover' color='text.secondary'>{page.title}</Link>:current(page.title)}
   {isDetail && current(nestedTitle(path,page.path))}
  </Breadcrumbs><PageHelpButton key={path} help={help} label={helpLabel}/>
 </Stack>;
}

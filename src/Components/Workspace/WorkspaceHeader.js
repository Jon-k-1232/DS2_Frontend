import { useLayoutEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Breadcrumbs, Stack, Typography } from '@mui/material';
import { pageForPath } from '../../Routes/SidebarRoutes';
import { helpForPath } from '../../help/pageHelp';
import PageHelpButton from './PageHelpButton';

export default function WorkspaceHeader() {
 const {pathname}=useLocation();
 const help=helpForPath(pathname);
 const page=pageForPath(pathname) || (help && {title:help.title,group:'Workspace',path:pathname});
 useLayoutEffect(()=>{
  document.title=`${page?.title || 'DS2'} | DS2`;
  if(document.activeElement?.getAttribute('role')!=='tab') document.getElementById('main-content')?.focus({preventScroll:true});
 },[pathname,page?.title]);
 if(!page)return null;
 return<Stack direction='row' alignItems='center' justifyContent='space-between' gap={2} sx={{px:{xs:2,md:3},py:2,borderBottom:1,borderColor:'divider'}}>
  <Breadcrumbs aria-label='Breadcrumbs'>
   <Typography color='text.secondary'>{page.group}</Typography>
   {pathname===page.path?<Typography color='text.primary'>{page.title}</Typography>:<Link to={page.path}>{page.title}</Link>}
   {pathname!==page.path && <Typography color='text.primary'>Details</Typography>}
  </Breadcrumbs><PageHelpButton key={pathname} help={help}/>
 </Stack>;
}

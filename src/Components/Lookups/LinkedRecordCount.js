import {Button,Stack,Typography} from '@mui/material';

/** How many linked records are listed, and the control that loads the rest. */
export default function LinkedRecordCount({noun,shown,total,hasMore,busy,onLoadMore,loadLabel=`Load more linked ${noun}`}){
 return <Stack direction='row' spacing={2} alignItems='center'>
  <Typography>{total?`Showing ${shown} of ${total} linked ${noun}.`:`Showing ${shown} linked ${noun}.`}</Typography>
  {hasMore&&<Button size='small' disabled={busy} onClick={onLoadMore}>{busy?'Loading…':loadLabel}</Button>}
 </Stack>;
}

import { Tooltip } from '@mui/material';
// Shows "Name (ID n)". The name keeps its own element so it can be found and styled alone.
export default function ActorName({ id, name }) {
  return <Tooltip title={id ? `User ID: ${id}` : 'No staff identity was recorded'}><span><span>{name || (id ? 'Name not recorded' : 'System')}</span>{id ? ` (ID ${id})` : null}</span></Tooltip>;
}

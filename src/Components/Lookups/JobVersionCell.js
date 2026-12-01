import {CircularProgress,IconButton,Stack,Typography} from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

/** The expand control for a parent job, or the marker on one of its versions. */
export default function JobVersionCell({isVersion,open,loading,empty,onToggle}){
 if(isVersion)return <Typography variant='body2' sx={{pl:3}}>Version</Typography>;
 if(open && empty)return <Typography variant='caption'>No versions</Typography>;
 // The click must not reach the row, which opens the job.
 return <Stack direction='row' alignItems='center'>
  <IconButton size='small' aria-label={open?'Collapse row':'Expand row'} aria-expanded={open} onClick={event=>{event.stopPropagation();onToggle();}}>
   {open?<ExpandMoreIcon style={{color:'#00AB55'}}/>:<ExpandLessIcon style={{color:'#00AB55'}}/>}
  </IconButton>
  {loading&&<CircularProgress size={18} aria-label='Loading job versions'/>}
 </Stack>;
}

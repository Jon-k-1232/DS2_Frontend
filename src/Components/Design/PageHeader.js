import { Stack, Typography } from '@mui/material';

// A page's title row. `actions` are this page's own actions only: never put shortcuts to other pages here.
// The "About this page" help button belongs to WorkspaceHeader, in the top bar.
export default function PageHeader({ title, subtitle, badges, businessPicker, actions }) {
   return (
      <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' justifyContent='space-between' gap={1.5} sx={{ mb: 2 }}>
         <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1} sx={{ minWidth: 0 }}>
            <Typography component='h1' variant='h4' fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{title}</Typography>
            {subtitle && <Typography variant='body2' color='text.secondary'>{subtitle}</Typography>}
            {badges}
         </Stack>
         {(businessPicker || actions) && (
            <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1} sx={{ ml: 'auto', maxWidth: '100%' }}>
               {businessPicker}
               {actions}
            </Stack>
         )}
      </Stack>
   );
}

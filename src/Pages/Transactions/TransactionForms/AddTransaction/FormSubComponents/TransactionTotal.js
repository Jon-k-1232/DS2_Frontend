import { Typography } from '@mui/material';
import { formatMoney } from '../../../../../Components/Design/gridFormatters';

// "Total: $22.50"; an entry that will not be billed shows what it is worth, not what it bills.
export default function TransactionTotal({ amount, billable, sx, style }) {
   const text = billable === false ? `Value: ${formatMoney(amount)} (not billed)` : `Total: ${formatMoney(amount)}`;
   return (
      <Typography variant='body1' sx={sx} style={style}>
         {text}
      </Typography>
   );
}

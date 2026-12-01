// Enter opens the record from the cell itself, or from a formatted date, which takes
// the cell's focus only to show its tooltip. Links, buttons and inputs keep their own Enter.
export default function isRowOpenKey(event) {
   return event.key === 'Enter' && (event.target === event.currentTarget || event.target.classList.contains('ds2-date'));
}

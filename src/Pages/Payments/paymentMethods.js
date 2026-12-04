// Methods for money received on a receipt or returned by a refund. The value is what the server stores.
export const PAYMENT_METHODS=[
 {value:'check',label:'Check'},
 {value:'cash',label:'Cash'},
 {value:'ach',label:'ACH'},
 {value:'credit_card',label:'Credit card',legacyValue:'Credit Card'},
 {value:'debit_card',label:'Debit card',legacyValue:'Debit Card'},
 {value:'other',label:'Other'}
];
// An unknown stored value is shown as it is rather than hidden.
export const methodLabel=value=>PAYMENT_METHODS.find(m=>m.value===value)?.label || value || '';

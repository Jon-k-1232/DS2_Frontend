const path = require('path');
const { BACKEND_DIR } = require('./paths');
const xlsx = require(path.join(BACKEND_DIR, 'node_modules/xlsx'));
// Copy the supplied clean fixture, adapting identity and required name columns
// only in memory. The backend fixture and builder are never modified.
// wholeSheetRange: the first sheet declares every worksheet row as its range,
//   as a tracker formatted down to the last row does.
// blankDurations: how many rows (at most two) to leave without a Duration;
//   their spreadsheet row numbers are returned as blankRows.
function trackerBuffer(prefix, { wholeSheetRange = false, blankDurations = 0 } = {}) {
  const source = path.join(BACKEND_DIR, 'test/fixtures/timetrackers/clean.xlsx');
  const workbook = xlsx.readFile(source);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const data = xlsx.utils.sheet_to_json(sheet,{header:1});
  data[0][1] = 'Admin Person';
  const columns = Object.fromEntries(data[4].map((name,i) => [name,i]));
  for (const row of data.slice(5)) {
    if (!row.length) continue;
    row[columns['Employee Name']] = 'Admin Person';
    row[columns['Company Name']] = `${prefix} Tracker Customer`;
    row[columns['First Name']] = '';
    row[columns['Last Name']] = '';
    row[columns.Entity] = `${prefix} Tracker Customer`;
    row[columns.Notes] = `${prefix} bookkeeping validation entry`;
  }
  const isWork = row => row.length && String(row[columns.Category]).toLowerCase() !== 'lunch';
  const count = data.slice(5).filter(isWork).length;
  const blankRows = [];
  if (blankDurations) {
    if (columns.Duration === undefined) throw new Error('Tracker fixture has no Duration column');
    // Array index + 1 is the spreadsheet row number: the sheet starts at A1.
    // Every other work row, so the two bad rows are not adjacent.
    const targets = data.map((row,index) => ({row,number:index+1})).slice(5).filter(({row}) => isWork(row)).filter((_,i) => i % 2 === 0).slice(0,blankDurations);
    if (targets.length !== blankDurations) throw new Error('Tracker fixture has too few work rows');
    for (const {row,number} of targets) { row[columns.Duration] = null; blankRows.push(number); }
  }
  const output = xlsx.utils.aoa_to_sheet(data);
  if (wholeSheetRange) output['!ref'] = 'A1:I1048576';
  workbook.Sheets[workbook.SheetNames[0]] = output;
  return {buffer:xlsx.write(workbook,{type:'buffer',bookType:'xlsx'}),count,blankRows};
}
module.exports = {trackerBuffer};

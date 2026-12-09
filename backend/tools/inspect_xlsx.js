const XLSX = require('xlsx');
const wb = XLSX.readFile(require('path').join(__dirname, 'groupings.xlsx'));
console.log('Sheets:', wb.SheetNames);
wb.SheetNames.forEach(name => {
  const ws = wb.Sheets[name];
  console.log('\n=== Sheet:', name, '===');
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  console.log('Total rows:', rows.length);
  // print first 40 rows
  rows.slice(0, 40).forEach((r, i) => {
    console.log(i, JSON.stringify(r));
  });
});
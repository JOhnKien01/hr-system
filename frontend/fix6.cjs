const fs=require('fs');
function patch(file, replacements){
  let s=fs.readFileSync(file,'utf8');
  for(const [from,to,optional] of replacements){
    const from2=from.replace(/\n/g,'\r\n');
    if(s.includes(from)) s=s.replace(from,to);
    else if(s.includes(from2)) s=s.replace(from2,to.replace(/\n/g,'\r\n'));
    else if(optional) { console.log('skip optional in',file); continue; }
    else { console.log('NOT FOUND in',file,':',JSON.stringify(from.slice(0,80))); process.exit(1); }
  }
  fs.writeFileSync(file,s); console.log('ok',file);
}

patch('tests/profileXLSX.test.mjs', [
  [`  assert.deepEqual(workbook.SheetNames, [
    "Personal Information",
    "Service Record",
    "Suspension Records",
    "Leave Records",
  ]);`,
`  assert.deepEqual(workbook.SheetNames, [
    "Personal Information",
    "Service Record",
    "Leave Records",
    "Suspension Records",
  ]);`],
  [`  assert.deepEqual(
    preview.sheets.map((sheet) => sheet.name),
    ["Personal Information", "Service Record", "Suspension Records", "Leave Records"],
  );`,
`  assert.deepEqual(
    preview.sheets.map((sheet) => sheet.name),
    ["Personal Information", "Service Record", "Leave Records", "Suspension Records"],
  );`],
  [`  const [personal, service, suspension, leave] = preview.sheets;`,
`  const [personal, service, leave, suspension] = preview.sheets;`, true],
]);

patch('tests/employeeListExport.test.mjs', [
  [`      "1. Suspension Records",
      "1. Leave Records",
      "2. Personal Information",
      "2. Service Record",
      "2. Suspension Records",
      "2. Leave Records",`,
`      "1. Leave Records",
      "1. Suspension Records",
      "2. Personal Information",
      "2. Service Record",
      "2. Leave Records",
      "2. Suspension Records",`],
  [`    ["Personal Information", "Service Record", "Suspension Records", "Leave Records"],`,
`    ["Personal Information", "Service Record", "Leave Records", "Suspension Records"],`],
]);

patch('tests/xlsxPreview.test.mjs', [
  [`    ["Personal Information", "Service Record", "Suspension Records", "Leave Records"],`,
`    ["Personal Information", "Service Record", "Leave Records", "Suspension Records"],`],
  [`  assert.ok(
    hasText(preview.sheets[2], "Under investigation"),
    "the suspension document's own cells must be previewed",
  );`,
`  assert.ok(
    hasText(preview.sheets[3], "Under investigation"),
    "the suspension document's own cells must be previewed",
  );`],
]);

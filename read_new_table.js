const XLSX = require('xlsx');

// 1. Read the new file
const workbook = XLSX.readFile('/root/.openclaw/workspace/uploads/new_table.xlsx');
const sheet = workbook.Sheets[workbook.SheetNames[0]];

// 2. Read first 10 rows
const json = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0, defval: '' }).slice(0, 10);

console.log('--- NEW TABLE HEADER & DATA ---');
console.log(JSON.stringify(json, null, 2));

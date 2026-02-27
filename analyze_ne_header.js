const XLSX = require('xlsx');

// 1. Read the first NE file
const workbook = XLSX.readFile('/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx');
const sheet = workbook.Sheets[workbook.SheetNames[0]];

// 2. Read first 5 rows to analyze header
const json = XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(0, 5);

console.log('--- NE FILE HEADER & SAMPLE ---');
console.log(JSON.stringify(json, null, 2));

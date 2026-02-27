const fs = require('fs');
const XLSX = require('xlsx');

// 1. Read CSV header
try {
  const content = fs.readFileSync('/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV', 'utf8');
  console.log('--- 中继段-1.CSV Header ---');
  console.log(content.split('\n')[0]);
} catch (e) { console.error(e.message); }

// 2. Read XLSX header
try {
  const workbook = XLSX.readFile('/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx');
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json(sheet, {header: 1});
  console.log('--- 传输网元查询...xlsx Header ---');
  console.log(json[0].join(','));
} catch (e) { console.error(e.message); }

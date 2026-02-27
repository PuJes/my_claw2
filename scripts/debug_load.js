const fs = require('fs');
const iconv = require('iconv-lite');
const XLSX = require('xlsx');

const loadSegments = () => {
    const file = '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV';
    try {
        const buf = fs.readFileSync(file);
        const str = iconv.decode(buf, 'gbk');
        const lines = str.split('\n').slice(0, 5);
        console.log('--- Segment CSV Header ---');
        console.log(lines[0]);
        console.log('--- First Row ---');
        console.log(lines[1]);
    } catch (e) {
        console.error('Error reading segments:', e);
    }
};

const loadNEs = () => {
    const file = '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx';
    try {
        console.log('Reading NE file...');
        const workbook = XLSX.readFile(file);
        const sheetName = workbook.SheetNames[0];
        console.log('Sheet Name:', sheetName);
        const sheet = workbook.Sheets[sheetName];
        const json = XLSX.utils.sheet_to_json(sheet, {header: 1, range: 0});
        console.log('--- NE Excel Header ---');
        console.log(json[0]);
    } catch (e) {
        console.error('Error reading NEs:', e);
    }
};

loadSegments();
loadNEs();

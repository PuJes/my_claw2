const fs = require('fs');
const iconv = require('iconv-lite');
const path = require('path');
const { parse } = require('csv-parse/sync');

const files = [
    '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
    '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
];

let allData = [];

files.forEach(file => {
    try {
        const buffer = fs.readFileSync(file);
        // Try GBK
        const str = iconv.decode(buffer, 'gbk');
        
        const records = parse(str, {
            columns: true,
            skip_empty_lines: true,
            relax_quotes: true,
            relax_column_count: true, // Allow rows to have more/less columns
            bom: true
        });
        
        allData.push(...records);
    } catch (e) {
        console.error(`Error reading ${file}: ${e.message}`);
    }
});

console.log(`Loaded ${allData.length} records.`);

// Search Terms
const searchPrecise = "鹏基莲塘工业区707";
const searchBroad = "鹏基莲塘工业区";

const results = [];

allData.forEach(row => {
    const start = row['始端机房'] || row[12] || ''; // Fallback to index if header mismatch
    const end = row['终端机房'] || row[13] || '';
    const status = row['业务状态'] || row[7] || '';
    const name = row['名称'] || row[1] || '';

    // Check Precise
    if (start.includes(searchPrecise) || end.includes(searchPrecise)) {
        results.push({ name, start, end, status, type: 'PRECISE' });
    } else if (start.includes(searchBroad) || end.includes(searchBroad)) {
        results.push({ name, start, end, status, type: 'BROAD' });
    }
});

console.log(`Found ${results.length} matches.`);

results.forEach(r => {
    console.log(`[${r.type}] ${r.name} | ${r.start} -> ${r.end} | ${r.status}`);
});

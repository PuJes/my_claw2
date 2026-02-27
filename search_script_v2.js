const fs = require('fs');
const iconv = require('iconv-lite');
const path = require('path');
const { parse } = require('csv-parse/sync'); // Correct usage

// Load CSVs
const files = [
    '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
    '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
];

let allData = [];

files.forEach(file => {
    try {
        const buffer = fs.readFileSync(file);
        const str = iconv.decode(buffer, 'gbk');
        
        // Parse CSV properly
        const records = parse(str, {
            columns: true,
            skip_empty_lines: true,
            relax_quotes: true // Handle loose quotes if any
        });
        
        records.forEach(record => {
             // Columns in CSV might be '始端机房' or different depending on file
             // Let's check keys of first record if needed, but 'columns: true' uses header
             allData.push(record);
        });

    } catch (e) {
        console.error(`Error reading ${file}: ${e.message}`);
    }
});

console.log(`Loaded ${allData.length} records.`);

// Search Logic
// Search Terms
const searchTerms = [
    "鹏基莲塘工业区707",
    "鹏基莲塘工业区",
    "莲塘工业区707",
    "莲塘工业区"
];

const results = [];

allData.forEach(row => {
    const start = row['始端机房'] || '';
    const end = row['终端机房'] || '';
    const status = row['业务状态'] || '';
    const name = row['名称'] || '';
    
    // Check match
    let matchType = null;
    if (start.includes("鹏基莲塘工业区707") || end.includes("鹏基莲塘工业区707")) {
        matchType = "Precise (707)";
    } else if (start.includes("鹏基莲塘工业区") || end.includes("鹏基莲塘工业区")) {
        matchType = "Broad (鹏基莲塘工业区)";
    } else if (start.includes("莲塘工业区") || end.includes("莲塘工业区")) {
        matchType = "Broad (莲塘工业区)";
    }
    
    if (matchType) {
        results.push({
            name, start, end, status, matchType
        });
    }
});

console.log(`Found ${results.length} matches.`);

// Display
results.slice(0, 50).forEach(r => {
    console.log(`[${r.matchType}] ${r.name} | ${r.start} -> ${r.end} | ${r.status}`);
});

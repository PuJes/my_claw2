const fs = require('fs');
const iconv = require('iconv-lite');
const path = require('path');
const csvParse = require('csv-parse/sync');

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
        // Simple manual parse or use csv-parse if installed
        // Given potentially large file, stream or manual line processing is better
        // But for simplicity in this script, splitting by newline might work if no embedded newlines
        const lines = str.split('\n');
        const headers = lines[0].split(',').map(h => h.trim());
        
        // Find indices
        const idxStartRoom = headers.indexOf('始端机房');
        const idxEndRoom = headers.indexOf('终端机房');
        const idxStatus = headers.indexOf('业务状态');
        const idxName = headers.indexOf('名称');
        
        if (idxStartRoom === -1 || idxEndRoom === -1) {
            console.error(`Missing headers in ${file}`);
            return;
        }

        // Process lines
        for (let i = 1; i < lines.length; i++) {
            const row = lines[i].split(','); // Naive split, assuming no commas in fields for now
            if (row.length < headers.length) continue;
            
            allData.push({
                startRoom: row[idxStartRoom],
                endRoom: row[idxEndRoom],
                status: row[idxStatus],
                name: row[idxName],
                source: path.basename(file)
            });
        }
    } catch (e) {
        console.error(`Error reading ${file}: ${e.message}`);
    }
});

// Search Logic
const targetFull = "广东省深圳市罗湖区鹏基莲塘工业区707号楼3层";
const searchPrecise = "鹏基莲塘工业区707"; // User said "707栋/号", I'll search for "707" combined with "鹏基莲塘工业区"
const searchBroad = "鹏基莲塘工业区";

// Filter 1: Precise
const preciseMatches = allData.filter(d => {
    const s = d.startRoom || '';
    const e = d.endRoom || '';
    return (s.includes(searchPrecise) || e.includes(searchPrecise));
});

// Filter 2: Broad (if precise not found, or just show both)
const broadMatches = allData.filter(d => {
    const s = d.startRoom || '';
    const e = d.endRoom || '';
    return (s.includes(searchBroad) || e.includes(searchBroad)) && 
           !preciseMatches.includes(d); // Exclude precise ones from broad list
});

console.log(`--- Search Results for ${targetFull} ---`);
console.log(`Precise Matches (${searchPrecise}): ${preciseMatches.length}`);
preciseMatches.forEach(m => {
    console.log(`[PRECISE] ${m.name} | Start: ${m.startRoom} | End: ${m.endRoom} | Status: ${m.status}`);
});

console.log(`\nBroad Matches (${searchBroad}): ${broadMatches.length}`);
// Limit broad matches output if too many
broadMatches.slice(0, 20).forEach(m => {
    console.log(`[BROAD] ${m.name} | Start: ${m.startRoom} | End: ${m.endRoom} | Status: ${m.status}`);
});

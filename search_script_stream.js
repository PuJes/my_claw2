const fs = require('fs');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse');

const files = [
    '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
    '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
];

const searchPrecise = "鹏基莲塘工业区707";
const searchBroad = "鹏基莲塘工业区";
const searchBroad2 = "莲塘工业区";

let matches = [];

function processFile(file) {
    return new Promise((resolve, reject) => {
        const stream = fs.createReadStream(file)
            .pipe(iconv.decodeStream('gbk'))
            .pipe(parse({
                columns: true,
                skip_empty_lines: true,
                relax_quotes: true,
                relax_column_count: true,
                bom: true
            }));

        stream.on('data', (row) => {
            const start = row['始端机房'] || '';
            const end = row['终端机房'] || '';
            const status = row['业务状态'] || '';
            const name = row['名称'] || '';

            let type = null;
            if (start.includes(searchPrecise) || end.includes(searchPrecise)) {
                type = 'PRECISE';
            } else if (start.includes(searchBroad) || end.includes(searchBroad)) {
                type = 'BROAD_1';
            } else if (start.includes(searchBroad2) || end.includes(searchBroad2)) {
                type = 'BROAD_2';
            }

            if (type) {
                matches.push({ name, start, end, status, type, file });
            }
        });

        stream.on('end', resolve);
        stream.on('error', reject);
    });
}

(async () => {
    try {
        for (const f of files) {
            console.log(`Processing ${f}...`);
            await processFile(f);
        }
        
        console.log(`\n--- Search Results ---`);
        console.log(`Total Matches: ${matches.length}`);
        
        // Sort: Precise -> Broad 1 -> Broad 2
        matches.sort((a, b) => {
            const order = { 'PRECISE': 0, 'BROAD_1': 1, 'BROAD_2': 2 };
            return order[a.type] - order[b.type];
        });

        matches.forEach(m => {
            console.log(`[${m.type}] ${m.name} | Status: ${m.status} | Start: ${m.start} -> End: ${m.end}`);
        });

    } catch (e) {
        console.error(e);
    }
})();

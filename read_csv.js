const fs = require('fs');
const iconv = require('iconv-lite');

function readCSVHeader(filePath) {
    try {
        const buffer = fs.readFileSync(filePath);
        // Try GBK (common for Chinese CSVs)
        const content = iconv.decode(buffer, 'gbk');
        console.log(`--- ${filePath} Header ---`);
        console.log(content.split('\n')[0]);
        console.log('Sample Data:');
        console.log(content.split('\n')[1]);
    } catch (e) {
        console.error(`Error reading ${filePath}: ${e.message}`);
    }
}

readCSVHeader('/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV');

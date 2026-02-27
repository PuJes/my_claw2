const fs = require('fs');
const path = require('path');

const DIR = '/root/.openclaw/workspace/uploads/extracted';
const TERM = '五联数据中心';

fs.readdirSync(DIR).forEach(file => {
    if (!file.endsWith('.CSV')) return;
    const buffer = fs.readFileSync(path.join(DIR, file));
    const decoder = new TextDecoder('gbk');
    const text = decoder.decode(buffer);
    const lines = text.split('\n');
    
    let hits = 0;
    lines.forEach((line, i) => {
        if (line.includes(TERM)) {
            console.log(`[${file}:${i+1}] Found "${TERM}": ${line.substring(0, 100)}...`);
            hits++;
            if (hits > 5) return; 
        }
    });
});

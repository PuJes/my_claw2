const fs = require('fs');
const path = require('path');

const DIR = '/root/.openclaw/workspace/uploads/extracted';
const TERMS = ['清水路', '金正', '国脉', '192号'];

fs.readdirSync(DIR).forEach(file => {
    if (!file.endsWith('.CSV')) return;
    console.log(`Scanning ${file}...`);
    const buffer = fs.readFileSync(path.join(DIR, file));
    const decoder = new TextDecoder('gbk');
    const text = decoder.decode(buffer);
    const lines = text.split('\n');
    
    let hits = 0;
    lines.forEach((line, i) => {
        for (const term of TERMS) {
            if (line.includes(term)) {
                console.log(`[${file}:${i+1}] Found "${term}": ${line.substring(0, 100)}...`);
                hits++;
                if (hits > 5) return; // Limit output per file
            }
        }
    });
});

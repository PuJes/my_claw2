const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');

// Try to use TextDecoder for GBK
try {
    const buffer = fs.readFileSync('/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV');
    const decoder = new TextDecoder('gbk');
    const text = decoder.decode(buffer.slice(0, 1000)); // First 1000 bytes
    console.log(text);
} catch (e) {
    console.error(e);
}

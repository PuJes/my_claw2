const XLSX = require('xlsx');

// 1. Load Data (NEs only)
const loadNEs = () => {
    const nes = [];
    const neFiles = [
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx',
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_2.xlsx'
    ];
    console.log("Loading NEs...");
    neFiles.forEach(file => {
        try {
            const workbook = XLSX.readFile(file);
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const json = XLSX.utils.sheet_to_json(sheet, {header: 1}); 
            
            if (json.length < 2) return;
            
            const header = json[0];
            const idxRoom = header.indexOf('所属机房');
            const idxName = header.indexOf('网元名称');
            const idxType = header.indexOf('设备类别');
            const idxStatus = header.indexOf('生命周期状态');
            const idxVendor = header.indexOf('设备厂家');
            const idxModel = header.indexOf('设备型号');
            const idxIP = header.indexOf('IPv4管理地址');

            if (idxRoom === -1) return;

            for(let i=1; i<json.length; i++) {
                const row = json[i];
                if (!row || row.length === 0) continue;
                
                nes.push({
                    room: row[idxRoom] || '',
                    name: row[idxName] || '',
                    type: row[idxType] || '',
                    status: row[idxStatus] || '',
                    vendor: row[idxVendor] || '',
                    model: row[idxModel] || '',
                    ip: row[idxIP] || ''
                });
            }
        } catch (e) { console.error(e.message); }
    });
    return nes;
};

// 2. Search Logic
const run = () => {
    const nes = loadNEs();
    const targetRoom = "深圳龙岗区高夫雅苑9栋负二楼机房无线1";
    
    // Exact match
    const matches = nes.filter(n => n.room === targetRoom);
    
    // Fuzzy match if precise fails
    const fuzzyMatches = nes.filter(n => n.room.includes("高夫雅苑") && !matches.includes(n));

    console.log(`--- Search Result for: ${targetRoom} ---`);
    
    if (matches.length > 0) {
        console.log(`Precise Matches: ${matches.length}`);
        matches.forEach(m => console.log(`[${m.status}] ${m.name} (${m.type} / ${m.vendor} ${m.model}) IP:${m.ip}`));
    } else {
        console.log("Precise Matches: 0");
    }

    if (fuzzyMatches.length > 0) {
        console.log(`\nFuzzy Matches (高夫雅苑): ${fuzzyMatches.length}`);
        fuzzyMatches.slice(0, 10).forEach(m => console.log(`[${m.room}] -> [${m.status}] ${m.name}`));
    }
};

run();

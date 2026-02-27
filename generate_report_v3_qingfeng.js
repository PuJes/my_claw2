const fs = require('fs');
const iconv = require('iconv-lite');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// 1. Load Data (Segments + NEs)
// ------------------------------------------------------------------
const loadData = () => {
    const segments = [];
    const nes = [];

    // Load Segments
    const segFiles = [
        '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
        '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
    ];
    console.log("Loading Segments...");
    segFiles.forEach(file => {
        try {
            const buf = fs.readFileSync(file);
            const str = iconv.decode(buf, 'gbk');
            const lines = str.split('\n');
            const header = lines[0].split(',');
            
            const idxStart = header.indexOf('始端机房');
            const idxEnd = header.indexOf('终端机房');
            const idxStatus = header.indexOf('业务状态');
            const idxName = header.indexOf('名称');
            const idxFac = header.indexOf('始端设施'); // Try to find facility
            
            if (idxStart === -1) return;

            for(let i=1; i<lines.length; i++) {
                const line = lines[i];
                if (!line) continue;
                const cols = line.split(',');
                
                segments.push({
                    name: cols[idxName] || '',
                    start: cols[idxStart] || '',
                    end: cols[idxEnd] || '',
                    status: cols[idxStatus] || '',
                    location: (idxFac > -1 ? cols[idxFac] : cols[idxStart]) || '',
                    raw: cols 
                });
            }
        } catch (e) { console.error(e.message); }
    });

    // Load NEs (Network Elements)
    const neFiles = [
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx',
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_2.xlsx'
    ];
    console.log("Loading NEs...");
    neFiles.forEach(file => {
        try {
            const workbook = XLSX.readFile(file);
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const json = XLSX.utils.sheet_to_json(sheet, {header: 1}); // Array of arrays
            
            if (json.length < 2) return;
            
            // Header mapping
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

    return { segments, nes };
};

// ------------------------------------------------------------------
// 2. Search Logic (v3.0)
// ------------------------------------------------------------------
const run = async () => {
    const { segments, nes } = loadData();
    console.log(`Loaded: ${segments.length} Segments, ${nes.length} NEs`);

    // Target
    const targetName = "深圳清风大厦"; // User input
    // const mapResult = { officialName: "清风大厦", address: "..." }; // Mock map result since API failed
    const searchTerms = [
        { id: "s1", name: "1. 精确匹配", term: "深圳清风大厦", scope: "全名" },
        { id: "s2", name: "2. 楼栋匹配", term: "清风大厦", scope: "楼栋名" },
        { id: "s3", name: "3. 模糊匹配", term: "清风", scope: "核心词" }
    ];

    // --- A. Fiber Search ---
    const fiberResults = [];
    const relatedRooms = new Set();

    searchTerms.forEach(step => {
        const matches = segments.filter(s => s.start.includes(step.term) || s.end.includes(step.term));
        const onlineCount = matches.filter(m => m.status.includes('在网')).length;
        
        if (matches.length > 0) {
            matches.forEach(m => {
                fiberResults.push({ ...m, step: step.name });
                if (m.start) relatedRooms.add(m.start);
                if (m.end) relatedRooms.add(m.end);
            });
        }
        
        step.fiberCount = matches.length;
        step.fiberOnline = onlineCount;
        step.conclusion = matches.length > 0 ? "有光缆覆盖" : "无光缆";
    });

    // --- B. Device Search ---
    // Search NEs in the found rooms
    const deviceResults = nes.filter(n => relatedRooms.has(n.room));
    const activeDevices = deviceResults.filter(d => 
        (d.status.includes('工程有业务') || d.status.includes('现网运行'))
    );

    // --- C. Rating & Conclusion ---
    let rating = "❌";
    let finalConclusion = "未找到资源";

    // Logic: 
    // - If Fiber found (S1/S2) + Active Device = ⭐⭐⭐
    // - If Fiber found (S1/S2) + No Device = ⭐⭐
    // - If Fiber found (S3) = ⭐
    
    const hasPreciseFiber = searchTerms[0].fiberCount > 0 || searchTerms[1].fiberCount > 0;
    const hasBroadFiber = searchTerms[2].fiberCount > 0;
    const hasActiveDevice = activeDevices.length > 0;

    if (hasPreciseFiber) {
        if (hasActiveDevice) {
            rating = "⭐⭐⭐";
            finalConclusion = "资源完备：光缆已进楼，且有机房设备运行，可直接开通。";
        } else {
            rating = "⭐⭐";
            finalConclusion = "光缆覆盖：光缆已进楼，但未发现活跃设备，需核实设备状态或补装。";
        }
    } else if (hasBroadFiber) {
        rating = "⭐";
        finalConclusion = "周边覆盖：附近（如清风路/工业区）有资源，需工程引接。";
    }

    // --- D. Generate Excel ---
    const wb = XLSX.utils.book_new();

    // Sheet 1: 勘查概览
    const summaryRows = [
        ["资源勘查概览 (v3.0)"],
        [`目标地址：${targetName}`],
        [`勘查日期：${new Date().toISOString().split('T')[0]}`],
        [`地图定位：(API未启用，仅本地搜索)`],
        [],
        ["步骤", "匹配关键词", "搜索范围", "光缆记录数", "光缆状态(在网)", "关联设备数(在网)", "覆盖等级", "结论"]
    ];

    searchTerms.forEach(step => {
        // Calculate device stats for this step's rooms (approximation)
        // Find rooms found in this step
        const stepRooms = new Set();
        segments.filter(s => s.start.includes(step.term) || s.end.includes(step.term))
                .forEach(s => { stepRooms.add(s.start); stepRooms.add(s.end); });
        
        const stepDevices = nes.filter(n => stepRooms.has(n.room));
        const stepActiveDev = stepDevices.filter(d => (d.status.includes('工程有业务') || d.status.includes('现网运行')));

        let stepRating = "❌";
        if (step.fiberCount > 0) {
            if (stepActiveDev.length > 0) stepRating = "⭐⭐⭐";
            else stepRating = "⭐⭐";
        }

        summaryRows.push([
            step.name,
            step.term,
            step.scope,
            step.fiberCount,
            step.fiberOnline,
            `${stepActiveDev.length} / ${stepDevices.length}`,
            stepRating,
            step.fiberCount > 0 ? "有资源" : "无"
        ]);
    });
    
    // Total Conclusion
    summaryRows.push([]);
    summaryRows.push(["综合评价", "", "", "", "", "", rating, finalConclusion]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{wch: 20}, {wch: 25}, {wch: 15}, {wch: 15}, {wch: 15}, {wch: 20}, {wch: 10}, {wch: 40}];
    XLSX.utils.book_append_sheet(wb, wsSummary, "勘查概览");

    // Sheet 2: 中继段明细
    const segRows = [["序号", "对应步骤", "资源名称", "设施/安装位置", "业务状态", "始端机房", "终端机房"]];
    fiberResults.forEach((r, i) => {
        segRows.push([i+1, r.step, r.name, r.location, r.status, r.start, r.end]);
    });
    const wsSeg = XLSX.utils.aoa_to_sheet(segRows);
    wsSeg['!cols'] = [{wch: 5}, {wch: 15}, {wch: 40}, {wch: 30}, {wch: 10}, {wch: 35}, {wch: 35}];
    XLSX.utils.book_append_sheet(wb, wsSeg, "中继段明细");

    // Sheet 3: 关联网元明细
    const devRows = [["序号", "所属机房", "网元名称", "设备类别", "状态", "厂家", "型号", "IP地址"]];
    deviceResults.forEach((d, i) => {
        devRows.push([i+1, d.room, d.name, d.type, d.status, d.vendor, d.model, d.ip]);
    });
    const wsDev = XLSX.utils.aoa_to_sheet(devRows);
    wsDev['!cols'] = [{wch: 5}, {wch: 35}, {wch: 40}, {wch: 10}, {wch: 15}, {wch: 10}, {wch: 15}, {wch: 15}];
    XLSX.utils.book_append_sheet(wb, wsDev, "关联网元明细");

    // Write
    const filename = `勘查报告_深圳清风大厦_v3_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);

    console.log(`Generated: ${outPath}`);
};

run();

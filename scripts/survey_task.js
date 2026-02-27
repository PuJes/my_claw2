const fs = require('fs');
const iconv = require('iconv-lite');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// 1. Data Loader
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
            const header = lines[0].trim().split(',');
            
            // Map headers exactly
            const idxStart = header.indexOf('始端机房');
            const idxEnd = header.indexOf('终端机房');
            const idxStatus = header.indexOf('业务状态');
            const idxName = header.indexOf('名称');
            const idxIdle = header.indexOf('空闲数量'); // Exact match
            const idxUsed = header.indexOf('占用数量');
            const idxTotal = header.indexOf('中继纤芯数量');

            if (idxStart === -1) {
                console.warn(`Missing headers in ${file}: expect 始端机房`);
                return;
            }

            for(let i=1; i<lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;
                
                // CSV split handling simple commas. 
                // A better approach for complex CSVs is needed if fields contain commas, 
                // but let's assume simple structure first.
                const cols = line.split(','); 
                
                const status = cols[idxStatus] || '';
                const idleCores = parseInt(cols[idxIdle] || '0', 10);

                // Constraint: "In Service" (contains "在网") and > 4 idle cores
                if (status.includes('在网') && idleCores > 4) {
                    segments.push({
                        name: cols[idxName] || '',
                        start: cols[idxStart] || '',
                        end: cols[idxEnd] || '',
                        status: status,
                        idle: idleCores
                    });
                }
            }
        } catch (e) { console.error(`Error loading ${file}: ${e.message}`); }
    });

    // Load NEs
    const neFiles = [
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx',
        '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_2.xlsx'
    ];
    console.log("Loading NEs...");
    
    neFiles.forEach(file => {
        try {
            // Read file buffer first to avoid stream issues
            const buf = fs.readFileSync(file);
            const workbook = XLSX.read(buf, {type: 'buffer'});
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
        } catch (e) { console.error(`Error loading NE file ${file}: ${e.message}`); }
    });

    return { segments, nes };
};

// ------------------------------------------------------------------
// 2. BFS Path Finder
// ------------------------------------------------------------------
const findPaths = (startNodes, segments, maxHops = 5, limit = 10) => {
    // Adjacency List
    const adj = {};
    segments.forEach(seg => {
        if (!adj[seg.start]) adj[seg.start] = [];
        if (!adj[seg.end]) adj[seg.end] = [];
        adj[seg.start].push({ to: seg.end, seg });
        adj[seg.end].push({ to: seg.start, seg });
    });

    // Initialize BFS with all start nodes
    // We treat all start nodes as equivalent starting points (hop 0)
    // But we need to track individual paths.
    let queue = startNodes.map(node => ({ path: [node], segs: [], visited: new Set([node]) }));
    
    const foundPaths = [];
    
    // Sort logic helper: prioritize fewer hops
    const sortPaths = (paths) => paths.sort((a, b) => a.segs.length - b.segs.length);

    // Iterative BFS
    // We want shortest paths, so BFS is naturally good.
    // However, since we have multiple start nodes, we process them in layers.
    
    // Limit queue size to prevent memory explosion if graph is dense
    const MAX_QUEUE = 10000;

    let iterations = 0;
    while (queue.length > 0 && foundPaths.length < limit && iterations < 50000) {
        iterations++;
        const { path, segs, visited } = queue.shift();
        const current = path[path.length - 1];

        // Stop Condition: Node looks like a significant room (e.g. not a GJ)
        const isGJ = (name) => {
            if (!name) return false;
            return name.includes('GJ') || name.includes('交接箱') || name.includes('光交') || name.includes('ODF');
        };

        // If path has length > 0 (moved at least one hop) AND current node is NOT a GJ -> Potential Destination
        // Also check if current is not in startNodes (to avoid finding another start node as destination immediately, though that might be valid)
        if (segs.length > 0 && !isGJ(current)) {
            foundPaths.push({ path, segs });
            if (foundPaths.length >= limit) break;
            // Don't extend this path further if it reached a room
            continue; 
        }

        if (segs.length >= maxHops) continue;

        if (adj[current]) {
            for (const edge of adj[current]) {
                if (!visited.has(edge.to)) {
                    const newVisited = new Set(visited);
                    newVisited.add(edge.to);
                    queue.push({
                        path: [...path, edge.to],
                        segs: [...segs, edge.seg],
                        visited: newVisited
                    });
                }
            }
        }
        
        // Safety brake
        if (queue.length > MAX_QUEUE) {
            console.warn("Queue size exceeded limit, truncating search.");
            break;
        }
    }

    return sortPaths(foundPaths).slice(0, limit);
};

// ------------------------------------------------------------------
// 3. Main Execution
// ------------------------------------------------------------------
const run = () => {
    const { segments, nes } = loadData();
    console.log(`Loaded ${segments.length} valid segments and ${nes.length} NEs.`);

    // 3.1 Find Start Nodes (Access Points)
    // Address: "清水路192号金正国脉数据中心"
    // Keywords: "清水路", "金正国脉"
    // "192号" might be specific.
    const addressKeywords = ["清水路", "金正国脉", "清水河"]; // Added "清水河" as it's often related to "清水路" in Shenzhen
    const startNodes = new Set();
    
    segments.forEach(s => {
        // Check start node
        if (addressKeywords.some(k => s.start.includes(k))) startNodes.add(s.start);
        // Check end node
        if (addressKeywords.some(k => s.end.includes(k))) startNodes.add(s.end);
    });

    const startNodeList = Array.from(startNodes);
    console.log(`Found ${startNodeList.length} potential access points.`);
    if (startNodeList.length < 20) console.log(startNodeList);

    if (startNodeList.length === 0) {
        console.log("No access points found for address keywords.");
        return;
    }

    // 3.2 Find Paths
    console.log("Finding paths...");
    const schemes = findPaths(startNodeList, segments, 8, 10); // Increased max hops to 8 just in case
    console.log(`Found ${schemes.length} schemes.`);

    // 3.3 Prepare Report Data
    const wb = XLSX.utils.book_new();
    
    // Sheet 1: Overview
    const overviewData = [["方案ID", "跳数", "起点", "终点(传输机房)", "路径描述", "关联设备数", "设备详情概览"]];
    // Sheet 2: Segments
    const detailData = [["方案ID", "跳数序号", "段名称", "A端", "Z端", "状态", "空闲芯数"]];
    // Sheet 3: Devices
    const deviceData = [["方案ID", "终点机房", "网元名称", "设备类别", "状态", "厂家", "型号", "IP"]];

    schemes.forEach((scheme, idx) => {
        const id = idx + 1;
        const start = scheme.path[0];
        const end = scheme.path[scheme.path.length - 1];
        const hops = scheme.segs.length;
        const pathDesc = scheme.path.join(" -> ");

        // Find devices in the destination room
        const roomDevices = nes.filter(n => n.room === end);
        // Filter for active/useful devices if possible, but listing all is safer
        const uniqueTypes = [...new Set(roomDevices.map(d => d.type))];
        const deviceSummary = roomDevices.length > 0 
            ? `${roomDevices.length}台 (${uniqueTypes.slice(0,3).join(',')}${uniqueTypes.length>3?'...':''})` 
            : "无设备";

        overviewData.push([id, hops, start, end, pathDesc, roomDevices.length, deviceSummary]);

        // Segments
        scheme.segs.forEach((seg, i) => {
            detailData.push([id, i+1, seg.name, seg.start, seg.end, seg.status, seg.idle]);
        });

        // Devices
        roomDevices.forEach(d => {
            deviceData.push([id, end, d.name, d.type, d.status, d.vendor, d.model, d.ip]);
        });
    });

    // Write Sheets
    const ws1 = XLSX.utils.aoa_to_sheet(overviewData);
    ws1['!cols'] = [{wch:5}, {wch:5}, {wch:30}, {wch:30}, {wch:50}, {wch:10}, {wch:30}];
    XLSX.utils.book_append_sheet(wb, ws1, "路由方案概览");

    const ws2 = XLSX.utils.aoa_to_sheet(detailData);
    ws2['!cols'] = [{wch:5}, {wch:8}, {wch:40}, {wch:30}, {wch:30}, {wch:10}, {wch:10}];
    XLSX.utils.book_append_sheet(wb, ws2, "详细路由段");

    const ws3 = XLSX.utils.aoa_to_sheet(deviceData);
    ws3['!cols'] = [{wch:5}, {wch:30}, {wch:30}, {wch:15}, {wch:10}, {wch:10}, {wch:15}, {wch:15}];
    XLSX.utils.book_append_sheet(wb, ws3, "终点设备明细");

    // Save
    const filename = `路由勘查_清水路192号_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);
    console.log(`Report saved to: ${outPath}`);
    console.log(`FILENAME: ${filename}`);
};

run();

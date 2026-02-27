const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

// Config
const UPLOADS_DIR = '/root/.openclaw/workspace/uploads';
const EXTRACTED_DIR = path.join(UPLOADS_DIR, 'extracted');
const TARGET_ADDRESS = '清水路192号'; // Partial match
const TARGET_NAME = '金正国脉'; // Partial match
const MAX_HOPS = 10;
const MAX_PATHS = 10;

// Helper: Normalize names
function normalize(str) {
    return (str || '').toString().trim().replace(/\s+/g, '');
}

// 1. Load Segments (CSV)
console.log('Loading Segments...');
const segments = [];
let segmentFiles = [];
try {
    segmentFiles = fs.readdirSync(EXTRACTED_DIR).filter(f => f.endsWith('.CSV'));
} catch (e) {
    console.error('Error reading extracted dir:', e);
    process.exit(1);
}

for (const file of segmentFiles) {
    console.log(`Processing ${file}...`);
    const buffer = fs.readFileSync(path.join(EXTRACTED_DIR, file));
    const decoder = new TextDecoder('gbk');
    const content = decoder.decode(buffer);
    const lines = content.split('\n');
    const headers = lines[0].split(',').map(h => h.trim());
    
    // Column indices
    const idxName = headers.findIndex(h => h.includes('名称')); // 1
    const idxIdle = headers.findIndex(h => h.includes('空闲数量')); // 3
    const idxStatus = headers.findIndex(h => h.includes('业务状态')); // 7
    const idxStartRoom = headers.findIndex(h => h.includes('始端机房')); // 12
    const idxEndRoom = headers.findIndex(h => h.includes('终端机房')); // 13
    const idxStartFac = headers.findIndex(h => h.includes('始端设施')); // 14
    const idxEndFac = headers.findIndex(h => h.includes('终端设施')); // 15
    
    console.log(`Indices: Status=${idxStatus}, Idle=${idxIdle}, StartRoom=${idxStartRoom}`);

    let count = 0;
    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(',').map(c => c.replace(/"/g, '').trim());
        if (row.length < headers.length) continue;

        const status = row[idxStatus];
        const idle = parseInt(row[idxIdle] || '0', 10);
        
        // Filter: In Service & Idle > 4
        if (status === '在网' && idle > 4) {
            const startPoints = [row[idxStartRoom], row[idxStartFac]].filter(x => x && x.trim());
            const endPoints = [row[idxEndRoom], row[idxEndFac]].filter(x => x && x.trim());

            if (startPoints.length > 0 && endPoints.length > 0) {
                 segments.push({
                    id: i,
                    name: row[idxName],
                    starts: startPoints.map(normalize),
                    ends: endPoints.map(normalize),
                    status: status,
                    idle: idle
                });
                count++;
            }
        }
    }
    console.log(`  -> Added ${count} segments.`);
}
console.log(`Total loaded ${segments.length} valid segments.`);

// 2. Build Graph (Adjacency List)
const graph = {};

function addEdge(u, v, seg) {
    if (!u || !v || u === v) return;
    if (!graph[u]) graph[u] = [];
    if (!graph[v]) graph[v] = [];
    
    // Avoid duplicate edges for the same segment
    if (!graph[u].find(e => e.segment === seg && e.to === v)) {
        graph[u].push({ to: v, segment: seg });
    }
    if (!graph[v].find(e => e.segment === seg && e.to === u)) {
        graph[v].push({ to: u, segment: seg });
    }
}

segments.forEach(seg => {
    // Connect every start point to every end point
    seg.starts.forEach(s => {
        seg.ends.forEach(e => {
            addEdge(s, e, seg);
        });
    });
});

// 3. Find Start Nodes
console.log(`Searching for start nodes matching: 五联数据中心`);
const startNodes = [];
const allNodes = Object.keys(graph);

// Strict Match: Wulian Data Center
const wulianDCNodes = allNodes.filter(node => node.includes('五联数据中心') || node.includes('五联IDC'));

if (wulianDCNodes.length > 0) {
    console.log(`Found ${wulianDCNodes.length} '五联数据中心' nodes.`);
    startNodes.push(...wulianDCNodes);
} else {
    console.log('No exact match for 五联数据中心. Trying broader search...');
    const nearbyNodes = allNodes.filter(node => node.includes('五联'));
    startNodes.push(...nearbyNodes);
}

console.log(`Final start nodes (${startNodes.length}):`, startNodes.slice(0, 5));

// 4. Load Devices (JSON) to identify "Transmission Rooms"
console.log('Loading Devices from JSON...');
const DEVICES_JSON = '/root/.openclaw/workspace/transmission_devices.json';
let deviceMap = {};
let transmissionRooms = new Set();

try {
    const rawData = fs.readFileSync(DEVICES_JSON, 'utf-8');
    deviceMap = JSON.parse(rawData);
    Object.keys(deviceMap).forEach(room => transmissionRooms.add(room));
    console.log(`Loaded ${transmissionRooms.size} transmission rooms from JSON.`);
} catch (e) {
    console.error(`Failed to load device JSON: ${e.message}`);
    process.exit(1);
}

// 5. BFS for Paths
console.log('Starting BFS...');
// State: { current, history, segs }
// We want "shortest paths" (fewest hops).
// Standard BFS finds shortest paths first.
// We need to collect up to MAX_PATHS valid paths ending in a transmission room.
// Since we have multiple start nodes, we add them all to the queue.

const queue = startNodes.map(start => ({ current: start, history: [start], segs: [] }));
const foundPaths = [];
const visitedState = new Set(); // "node" is not enough, maybe "node" for shortest path to that node?
// Actually, if we reach a node with fewer or equal hops, we continue.
// But standard BFS guarantees first time we see a node, it is via shortest path.
// BUT we want multiple paths. 
// Let's just avoid cycles in a single path and limit depth.

let iterations = 0;
while (queue.length > 0 && foundPaths.length < MAX_PATHS && iterations < 500000) {
    iterations++;
    const { current, history, segs } = queue.shift();

    // Check if we reached a transmission room (and it's not just the start node unless we want that)
    // If start node is a transmission room, distance is 0. 
    // Requirement: "Jump fiber... to transmission room". Implies movement. 
    // But if we are already there, that's a valid result (0 hops).
    // Let's accept it if segs.length > 0 OR if the user is ok with "Already at transmission room".
    // Usually "jump fiber" implies >0 hops. Let's stick to segs.length > 0.
    
    if (transmissionRooms.has(current) && segs.length > 0) {
        // Found one!
        foundPaths.push({
            endRoom: current,
            hops: segs.length,
            path: history,
            segments: segs
        });
        
        // If we want DISTINCT end rooms, we might filter. 
        // User asked for "10 schemes". 
        // If we find 10 paths to the same room, is that useful? Maybe. 
        // But usually distinct rooms or distinct paths are better.
        // Let's just collect them. BFS gives shortest first.
        continue; // Don't extend a finished path further? Or should we? Usually stop at destination.
    }

    if (segs.length >= MAX_HOPS) continue;

    const neighbors = graph[current] || [];
    for (const edge of neighbors) {
        // Cycle check
        if (history.includes(edge.to)) continue;
        
        // Avoid "u-turns" on same segment? (e.g. A->B->A is caught by history, but A->B->C where B is just a splice point in same cable?)
        // The segment object is unique per CSV row.
        // We can re-use a segment if it's different fibers? 
        // The data is "Segment Name" + "Idle Cores". A segment is a cable link.
        // We shouldn't use the same segment twice in a path.
        if (segs.includes(edge.segment)) continue;

        queue.push({
            current: edge.to,
            history: [...history, edge.to],
            segs: [...segs, edge.segment]
        });
    }
}

// Sort by hops
foundPaths.sort((a, b) => a.hops - b.hops);
const topPaths = foundPaths.slice(0, MAX_PATHS);

console.log(`Found ${topPaths.length} paths.`);

if (topPaths.length === 0) {
    console.log('No paths found.');
    process.exit(0);
}

// 6. Generate Report
const wbOut = XLSX.utils.book_new();

// Sheet 1: Overview
const overviewData = topPaths.map((p, i) => ({
    '方案序号': i + 1,
    '跳数': p.hops,
    '起点': p.path[0],
    '终点 (传输机房)': p.endRoom,
    '路径描述': p.path.join(' -> '),
    '关联设备数': (deviceMap[p.endRoom] || []).length
}));
const wsOverview = XLSX.utils.json_to_sheet(overviewData);
XLSX.utils.book_append_sheet(wbOut, wsOverview, "方案概览");

// Sheet 2: Segments Detail
let segmentRows = [];
topPaths.forEach((p, i) => {
    p.segments.forEach((seg, j) => {
        segmentRows.push({
            '方案序号': i + 1,
            '跳序': j + 1,
            '中继段名称': seg.name,
            '起始': seg.starts.join('/'), // Show all aliases
            '终止': seg.ends.join('/'),
            '状态': seg.status,
            '空闲纤芯': seg.idle
        });
    });
});
const wsSegments = XLSX.utils.json_to_sheet(segmentRows);
XLSX.utils.book_append_sheet(wbOut, wsSegments, "中继段明细");

// Sheet 3: Device Details
let deviceRows = [];
topPaths.forEach((p, i) => {
    const devices = deviceMap[p.endRoom] || [];
    devices.forEach(d => {
        deviceRows.push({
            '方案序号': i + 1,
            '机房': p.endRoom,
            '网元名称': d.name,
            '设备类型': d.type,
            '状态': d.status,
            '厂家': d.vendor,
            '型号': d.model,
            'IP地址': d.ip
        });
    });
});
const wsDevices = XLSX.utils.json_to_sheet(deviceRows);
XLSX.utils.book_append_sheet(wbOut, wsDevices, "目的机房网元");

const outFilename = `勘查报告_五联数据中心_跳纤路由_${Date.now()}.xlsx`;
const outPath = path.join(UPLOADS_DIR, outFilename);
XLSX.writeFile(wbOut, outPath);

console.log(`Report generated: ${outFilename}`);

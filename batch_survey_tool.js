const fs = require('fs');
const iconv = require('iconv-lite');
const XLSX = require('xlsx');
const path = require('path');

// --- Configuration ---
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';
const DATA_DIR = '/root/.openclaw/workspace/uploads/extracted';
const SEGMENT_FILES = ['中继段-1.CSV', '中继段-2.CSV']; // Add more if needed
const NE_FILES = []; // Add NE files if needed for deeper check

// --- Helper: Load Reference Data ---
console.log("Loading reference data (Segments)...");
let segmentData = [];
SEGMENT_FILES.forEach(f => {
    const p = path.join(DATA_DIR, f);
    if (!fs.existsSync(p)) return;
    try {
        const buf = fs.readFileSync(p);
        const str = iconv.decode(buf, 'gbk'); // Usually GBK for these CSVs
        const lines = str.split('\n');
        const header = lines[0].split(',');
        const idxStart = header.indexOf('始端机房');
        const idxEnd = header.indexOf('终端机房');
        const idxStatus = header.indexOf('业务状态');
        const idxName = header.indexOf('名称'); // Segment Name

        if (idxStart === -1) return;

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (!line) continue;
            const cols = line.split(','); // Simple split
            segmentData.push({
                name: cols[idxName] || '',
                start: cols[idxStart] || '',
                end: cols[idxEnd] || '',
                status: cols[idxStatus] || ''
            });
        }
    } catch (e) {
        console.error(`Error loading ${f}: ${e.message}`);
    }
});
console.log(`Loaded ${segmentData.length} segment records.`);

// --- Helper: Survey Logic ---
function surveyAddress(address) {
    if (!address) return { rating: 0, conclusion: "无效地址", details: [] };

    // 1. Clean Address
    // Remove common prefixes/suffixes for better matching?
    // For now, use the full address string but maybe extract keywords manually if needed.
    // A simple heuristic: take the last meaningful part (building name).
    // But let's stick to the "Contains" logic for now.

    const keywords = [address]; // Start with full address
    // Add logic to extract "Building Name" from "District Street Building" if possible?
    // Let's keep it simple: Search for the provided string.

    let findings = [];
    let rating = 0; // 0: None, 1: Coverage (Nearby), 2: Coverage (Exact), 3: Ready (Online)

    // Search in Segments
    segmentData.forEach(seg => {
        // Check if Segment Start/End contains the address
        if (seg.start.includes(address) || seg.end.includes(address)) {
            const isOnline = seg.status.includes('在网');
            findings.push({
                type: 'Segment',
                name: seg.name,
                location: seg.start.includes(address) ? seg.start : seg.end,
                status: seg.status
            });

            if (isOnline) {
                rating = Math.max(rating, 3);
            } else {
                rating = Math.max(rating, 2);
            }
        }
    });

    // Determine Conclusion
    let conclusion = "未覆盖";
    if (rating === 3) conclusion = "资源具备 (在网)";
    else if (rating === 2) conclusion = "有资源覆盖 (需核实端口)";
    else if (rating === 1) conclusion = "周边有资源"; // Not implemented in this simple loop

    return {
        address,
        rating,
        conclusion,
        count: findings.length,
        details: findings
    };
}

// --- Main: Batch Process ---
const inputFile = process.argv[2];
if (!inputFile) {
    console.error("Usage: node batch_survey_tool.js <input_excel_file>");
    process.exit(1);
}

const inputPath = path.join(UPLOAD_DIR, inputFile);
if (!fs.existsSync(inputPath)) {
    console.error(`File not found: ${inputPath}`);
    process.exit(1);
}

console.log(`Processing ${inputFile}...`);
const wb = XLSX.readFile(inputPath);
const sheetName = wb.SheetNames[0];
const ws = wb.Sheets[sheetName];
const data = XLSX.utils.sheet_to_json(ws, { header: 1 }); // Array of Arrays

// Assume Row 1 is Header, Column A is Address
// We will append columns: "资源状态", "覆盖结论", "详细信息"
const headerRow = data[0];
const newHeader = [...headerRow, "资源等级", "覆盖结论", "匹配资源数"];
const newData = [newHeader];

for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const address = row[0]; // Assume Column A
    
    console.log(`Surveying: ${address}`);
    const result = surveyAddress(address);
    
    const newRow = [...row, result.rating, result.conclusion, result.count];
    newData.push(newRow);
}

// Write Result
const newWs = XLSX.utils.aoa_to_sheet(newData);
const newWb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(newWb, newWs, "勘查结果");

const outputFilename = `批量勘查结果_${path.basename(inputFile, path.extname(inputFile))}_${Date.now()}.xlsx`;
const outputPath = path.join(UPLOAD_DIR, outputFilename);
XLSX.writeFile(newWb, outputPath);

console.log(`Batch survey complete.`);
console.log(`Output: ${outputFilename}`);

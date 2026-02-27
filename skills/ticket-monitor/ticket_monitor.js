const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// CONFIG
// ------------------------------------------------------------------
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';
// The user renamed it in previous step
const TARGET_FILE = '客响中心线下派单总表.xlsx'; 
const FILE_PATH = path.join(UPLOAD_DIR, TARGET_FILE);

// Thresholds
const WORKDAY_THRESHOLD = 10; 
// Simple approximation: 10 workdays ~ 14 calendar days
// For precise workday calculation, we'd need a holiday calendar, but 14 days is a safe heuristic for "overdue"
const CALENDAR_DAYS_THRESHOLD = 14; 

// Freeze Period (2026-02-01 to 2026-02-11) - 11 days
const FREEZE_START = new Date('2026-02-01');
const FREEZE_END = new Date('2026-02-11');
const FREEZE_DAYS = 11;

// ------------------------------------------------------------------
// HELPERS
// ------------------------------------------------------------------
function parseDate(dateStr) {
    // Handle Excel serial date or string
    if (typeof dateStr === 'number') {
        // Excel base date: 1899-12-30
        const date = new Date((dateStr - (25567 + 2)) * 86400 * 1000); 
        return date;
    }
    if (typeof dateStr === 'string') {
        // Try common formats: YYYY-MM-DD, YYYY/MM/DD, etc.
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return d;
    }
    return null;
}

function getEffectiveDaysDiff(dispatchDate, today) {
    // Basic diff
    let diffTime = today - dispatchDate;
    let diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 

    // Adjust for Freeze Period (2026-02-01 ~ 2026-02-11)
    
    // Case 1: Dispatch BEFORE freeze (e.g. Jan 25) -> Today (Feb 13)
    // Overlaps full freeze period. Deduct 11 days.
    if (dispatchDate < FREEZE_START && today > FREEZE_END) {
        diffDays -= FREEZE_DAYS;
    }
    // Case 2: Dispatch DURING freeze -> Start counting from Feb 12
    else if (dispatchDate >= FREEZE_START && dispatchDate <= FREEZE_END) {
        // Effectively dispatch date becomes Feb 12
        const effectiveStart = new Date(FREEZE_END);
        effectiveStart.setDate(effectiveStart.getDate() + 1); // Feb 12
        
        const newDiff = Math.ceil((today - effectiveStart) / (1000 * 60 * 60 * 24));
        // If negative (today is still during freeze), then 0 days
        diffDays = Math.max(0, newDiff);
    }
    // Case 3: Dispatch AFTER freeze -> Normal count
    
    return diffDays; 
}

// ------------------------------------------------------------------
// MAIN LOGIC
// ------------------------------------------------------------------
const run = () => {
    if (!fs.existsSync(FILE_PATH)) {
        console.error(JSON.stringify({ status: 'ERROR', message: `File not found: ${TARGET_FILE}` }));
        return;
    }

    const workbook = XLSX.readFile(FILE_PATH);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    
    // Parse to JSON
    const rows = XLSX.utils.sheet_to_json(sheet);
    
    // console.log(`Loaded ${rows.length} rows.`);

    const today = new Date(); // Should match system time (2026-02-13)
    const overdueTickets = [];
    const managerStats = {};

    rows.forEach((row, index) => {
        // 1. Check Status (Not Archived AND Not Returned)
        const isArchived = (row['是否归档'] || '').toString().trim() === '是';
        const isReturned = (row['交维工单是否退单'] || '').toString().trim() === '是';
        
        // Skip if already closed or returned
        if (isArchived || isReturned) return;

        // 2. Check Date (Overdue > 10 workdays)
        const dispatchDateRaw = row['服开派单时间'];
        if (!dispatchDateRaw) return; // No date, skip (or flag as anomaly?)

        const dispatchDate = parseDate(dispatchDateRaw);
        if (!dispatchDate) return;

        const effectiveDays = getEffectiveDaysDiff(dispatchDate, today);
        
        if (effectiveDays > CALENDAR_DAYS_THRESHOLD) {
            // Found one!
            const manager = (row['项目经理'] || '未知').trim();
            const ticketId = row['MPLS工单号'] || row['验收工单号'] || `Row-${index+2}`; // Excel row
            const customer = row['客户名称'] || '未知客户';
            
            // Add to list
            overdueTickets.push({
                manager,
                ticketId,
                customer,
                days: effectiveDays,
                date: dispatchDate.toISOString().split('T')[0]
            });

            // Stats
            if (!managerStats[manager]) managerStats[manager] = 0;
            managerStats[manager]++;
        }
    });

    // Sort by manager then days descending
    overdueTickets.sort((a, b) => {
        if (a.manager !== b.manager) return a.manager.localeCompare(b.manager);
        return b.days - a.days;
    });

    // ------------------------------------------------------------------
    // OUTPUT
    // ------------------------------------------------------------------
    const result = {
        status: 'SUCCESS',
        totalOverdue: overdueTickets.length,
        managerStats: managerStats,
        tickets: overdueTickets
    };

    console.log(JSON.stringify(result));
};

run();

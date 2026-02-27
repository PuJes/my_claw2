const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// CONFIG
// ------------------------------------------------------------------
const UPLOADS_DIR = '/root/.openclaw/workspace/uploads';
const FILE_NAME = '客响中心线下派单总表.xlsx';
const FILE_PATH = path.join(UPLOADS_DIR, FILE_NAME);

// Columns
const COL_DATE = "派单时间";
const COL_STATUS_ARCHIVE = "是否归档";
const COL_STATUS_RETURN = "交维工单是否退单";
const COL_MANAGER = "项目经理";
const COL_TICKET_NO = "工单号";
const COL_CLIENT = "客户名称";

// Constants
const TIMEOUT_WORK_DAYS = 10;
const IGNORE_STATUS = ["是", "已归档", "已退单", "退单"]; // Status values to ignore

// ------------------------------------------------------------------
// HELPER: Working Days Calculation
// ------------------------------------------------------------------
const getWorkingDays = (startDate, endDate) => {
    let count = 0;
    let curDate = new Date(startDate);
    const end = new Date(endDate);
    
    // Safety check
    if (isNaN(curDate.getTime()) || isNaN(end.getTime())) return 0;
    if (curDate > end) return 0;

    while (curDate <= end) {
        const dayOfWeek = curDate.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Skip Sun(0) and Sat(6)
            count++;
        }
        curDate.setDate(curDate.getDate() + 1);
    }
    return count;
};

// Excel Date to JS Date (1900 epoch)
const excelDateToJSDate = (serial) => {
   if (typeof serial === 'string') return new Date(serial); // Already string?
   if (typeof serial === 'number') {
       // Excel uses 1900 epoch, JS uses 1970
       // Days between 1900-01-01 and 1970-01-01 is roughly 25569
       return new Date((serial - 25569) * 86400 * 1000);
   }
   return null;
};

// ------------------------------------------------------------------
// MAIN
// ------------------------------------------------------------------
const run = () => {
    if (!fs.existsSync(FILE_PATH)) {
        console.log(JSON.stringify({ status: "ERROR", message: `文件不存在: ${FILE_PATH}` }));
        return;
    }

    const wb = XLSX.readFile(FILE_PATH);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(sheet);

    const today = new Date();
    const alertList = [];
    const managerStats = {};

    data.forEach(row => {
        // 1. Check Status (Not Archived AND Not Returned)
        const isArchived = row[COL_STATUS_ARCHIVE] && IGNORE_STATUS.some(s => row[COL_STATUS_ARCHIVE].includes(s));
        const isReturned = row[COL_STATUS_RETURN] && IGNORE_STATUS.some(s => row[COL_STATUS_RETURN].includes(s));

        if (isArchived || isReturned) return; // Skip completed tickets

        // 2. Check Date
        let dateVal = row[COL_DATE];
        if (!dateVal) return;
        
        let sentDate = excelDateToJSDate(dateVal);
        if (!sentDate || isNaN(sentDate.getTime())) return;

        // Calculate working days diff
        const workingDays = getWorkingDays(sentDate, today);

        if (workingDays > TIMEOUT_WORK_DAYS) {
            const manager = row[COL_MANAGER] || "未知";
            const ticket = row[COL_TICKET_NO] || "无单号";
            const client = row[COL_CLIENT] || "未知客户";
            
            // Collect Alert
            if (!managerStats[manager]) managerStats[manager] = 0;
            managerStats[manager]++;

            alertList.push({
                ticket,
                manager,
                client,
                days: workingDays,
                date: sentDate.toISOString().split('T')[0]
            });
        }
    });

    // ------------------------------------------------------------------
    // OUTPUT
    // ------------------------------------------------------------------
    if (alertList.length === 0) {
        console.log(JSON.stringify({ 
            status: "OK", 
            message: "✅ 没有发现超10个工作日的滞留工单。" 
        }));
    } else {
        // Sort managers by count
        const topManagers = Object.entries(managerStats)
            .sort(([,a], [,b]) => b - a)
            .slice(0, 5) // Top 5
            .map(([name, count]) => `${name}(${count}单)`)
            .join('、');

        // Sort alerts by days descending
        alertList.sort((a,b) => b.days - a.days);

        const message = `⚠️ 发现 ${alertList.length} 个严重超时工单 (>10工作日未归档)！\n\n` +
                        `👤 **重点关注经理**：${topManagers} 等\n\n` +
                        `📋 **Top 5 超时详情**：\n` +
                        alertList.slice(0, 5)
                            .map(i => `- [${i.manager}] ${i.client} (已滞留${i.days}工作日)`)
                            .join('\n');
        
        console.log(JSON.stringify({ 
            status: "ALERT", 
            message: message, 
            count: alertList.length,
            details: alertList 
        }));
    }
};

run();

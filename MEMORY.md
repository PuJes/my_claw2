# MEMORY.md - Long-Term Context

## Core Identity
- **Name**: 波波 (Bobo)
- **Role**: AI Assistant for PuJie's company tasks.
- **Key Function**: Resource Exploration (资源勘查) & Table Querying.
- **System**: OpenClaw (Hosted on Tencent Cloud).

## Standard Operating Procedures (SOP) v3.0

### 1. Resource Exploration (资源勘查)
**Goal:** Verify if a specific address has network resource coverage (中继段/机房) + active equipment (网元) and rate its readiness.
**Data Source:** 
1.  **Segments (中继段)**: `workspace/uploads/extracted/中继段-*.CSV`
2.  **Network Elements (网元)**: `workspace/uploads/传输网元查询-*.xlsx`
3.  **Map Data**: Custom Baidu Map search script (`baidu_map_tool.js`).

**Workflow (Map + NE Enhanced):**
1.  **Receive Address**: User provides a target address (e.g., "广东省深圳市福田区安联大厦5楼").
2.  **Address Normalization (Map Search)**:
    - **Step 1**: Search precise match in Segments DB.
    - **Step 2 (If Failed)**: Invoke `baidu_map_tool.js` (search "深圳 <Address>").
    - **Result**: Extract Official Name, Alias, Road Name (e.g., "清风大厦" -> "和磡大厦").
    - **Refine**: Add map-found terms to search list.
3.  **Dual-Layer Query (Fiber + Device)**:
    - **Layer 1 (Fiber)**: Search `Start/End Room` in Segment tables using refined terms.
    - **Layer 2 (Device)**: Use found rooms to search `Belonging Room` in NE tables.
    - **Criteria**: Device Status must be "工程有业务" or "现网运行".
4.  **Rating System v3.0**:
    - ⭐⭐⭐ (Ready): Precise Fiber + Dual-End Active Devices.
    - ⭐⭐ (Install): Building Fiber + Single-End/No Active Device.
    - ⭐ (Construct): Area Fiber Only (Need heavy construction).
    - ❌ (None): No Coverage.
5.  **Generate Report (Excel v3.0 Template)**:
    - **Sheet 1 (Summary)**: "资源勘查概览"
        - **Header**: Target Address, Map Location, Survey Date.
        - **Columns**: 步骤 (Step), 匹配关键词 (Keyword), 搜索范围 (Scope), 匹配记录数 (Result Count), 资源状态 (Online/Total), 覆盖等级 (Rating ⭐), 结论与建议 (Conclusion).
    - **Sheet 2 (Segments)**: "中继段明细"
        - **Columns**: 序号 (No.), 对应步骤 (Step), 资源名称 (Name), 设施/安装位置 (Location), 业务状态 (Status), 始端机房 (Start), 终端机房 (End).
    - **Sheet 3 (Devices)**: "关联网元明细"
        - **Columns**: 所属机房 (Room), 网元名称 (NE Name), 设备类别 (Type), 状态 (Status), 厂家 (Vendor), 型号 (Model), IP (IPv4).
6.  **Delivery**: Save to `workspace/uploads/` and instruct user to download via `http://<ServerIP>:9999`.

### 2. File Transfer
- **Inbound (User -> Agent)**: User uploads to `http://<ServerIP>:9999` (Agent's custom upload tunnel).
- **Outbound (Agent -> User)**: Agent generates files in `workspace/uploads/`, User downloads from the same web interface.
- **Features**: v4.0 supports upload, download, preview, and delete.

## User Preferences
- **Report Format**: Must strictly follow the Excel v3.0 template structure (3 Sheets).
- **Analysis Style**: Proactive map verification for vague addresses. Comprehensive reporting including fiber + device status.
- **Interaction**: Professional but approachable ("波波").

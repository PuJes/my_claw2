import zipfile
import re
import json
import os
import sys

# Config
XLSX_FILE = '/root/.openclaw/workspace/uploads/传输网元查询-2026-02-10-1770716023730_1.xlsx'
OUTPUT_FILE = '/root/.openclaw/workspace/transmission_devices.json'

# Column Indices (0-based)
# A=0, B=1, ... T=19 (Room), F=5 (Type), H=7 (Status), B=1 (Name), J=9 (Vendor), K=10 (Model), L=11 (IP)
COL_ROOM = 19
COL_TYPE = 5
COL_STATUS = 7
COL_NAME = 1
COL_VENDOR = 9
COL_MODEL = 10
COL_IP = 11

def parse_inline_str(cell_xml):
    m = re.search(r'<t>(.*?)</t>', cell_xml)
    return m.group(1) if m else ''

def main():
    print(f"Opening {XLSX_FILE}...")
    devices_by_room = {}
    
    with zipfile.ZipFile(XLSX_FILE, 'r') as z:
        with z.open('xl/worksheets/sheet1.xml') as f:
            # We will process line by line or chunk by chunk?
            # XML is one huge line usually or formatted. The unzip output showed newlines.
            # But standard openxml is often minified.
            # Let's assume it might be minified. We can use iterparse for safety.
            
            from xml.etree import ElementTree as ET
            
            # iterparse is memory efficient
            context = ET.iterparse(f, events=('end',))
            
            current_row = {}
            
            for event, elem in context:
                if elem.tag.endswith('c'): # Cell
                    r_attr = elem.get('r') # e.g. "A1", "T2"
                    # Extract column letter and row number
                    # Simple regex for column letter
                    col_match = re.match(r'([A-Z]+)([0-9]+)', r_attr)
                    if not col_match:
                        continue
                    
                    col_str = col_match.group(1)
                    # Convert col string to index? Not strictly needed if we check specific columns.
                    # T is column 20 (index 19).
                    
                    # Extract value
                    val = ''
                    t_attr = elem.get('t')
                    if t_attr == 'inlineStr':
                        # Iterating children to find <t>
                        is_elem = elem.find('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}is')
                        if is_elem is not None:
                            t_elem = is_elem.find('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t')
                            if t_elem is not None:
                                val = t_elem.text
                    elif t_attr == 's':
                        # Shared string - not expected based on analysis
                        val = '(shared)' 
                    else:
                        v_elem = elem.find('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v')
                        if v_elem is not None:
                            val = v_elem.text

                    current_row[col_str] = val
                    
                    # Clear element to save memory
                    elem.clear()
                    
                elif elem.tag.endswith('row'): # End of row
                    # Process current_row
                    room = current_row.get('T')
                    status = current_row.get('H')
                    
                    if room and status and ('在网' in status or '工程有业务' in status or '现网' in status):
                        dev = {
                            'name': current_row.get('B', ''),
                            'type': current_row.get('F', ''),
                            'status': status,
                            'vendor': current_row.get('J', ''),
                            'model': current_row.get('K', ''),
                            'ip': current_row.get('L', '')
                        }
                        
                        # Normalize room name
                        norm_room = room.strip().replace(' ', '')
                        
                        if norm_room not in devices_by_room:
                            devices_by_room[norm_room] = []
                        devices_by_room[norm_room].append(dev)
                    
                    current_row = {}
                    elem.clear()

    print(f"Extracted {len(devices_by_room)} active transmission rooms.")
    
    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        json.dump(devices_by_room, f, ensure_ascii=False)
    
    print(f"Saved to {OUTPUT_FILE}")

if __name__ == '__main__':
    main()

const http = require('http');
const fs = require('fs');
const path = require('path');
const formidable = require('formidable');
const XLSX = require('xlsx');

const PORT = 9999;
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Helper: Format file size
function formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Helper: Format date
function formatDate(date) {
    return date.toLocaleString('zh-CN', { hour12: false });
}

const server = http.createServer((req, res) => {
    // --- 1. HANDLE UPLOAD (POST) ---
    if (req.url === '/upload' && req.method.toLowerCase() === 'post') {
        const form = new formidable.IncomingForm();
        form.uploadDir = UPLOAD_DIR;
        form.keepExtensions = true;

        form.parse(req, (err, fields, files) => {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: 'Upload failed: ' + err.message }));
                return;
            }

            const uploadedFile = files.filetoupload;
            if (!uploadedFile) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: 'No file found.' }));
                return;
            }

            const fileObj = Array.isArray(uploadedFile) ? uploadedFile[0] : uploadedFile;
            const oldPath = fileObj.filepath || fileObj.path;
            const originalFilename = fileObj.originalFilename || fileObj.name || 'uploaded_file';
            const newPath = path.join(UPLOAD_DIR, originalFilename);

            fs.rename(oldPath, newPath, (err) => {
                const sendResponse = (success, filename) => {
                     res.writeHead(200, { 'Content-Type': 'application/json' });
                     res.end(JSON.stringify({ success, filename }));
                };

                if (err) {
                    fs.copyFile(oldPath, newPath, (copyErr) => {
                        if (copyErr) {
                             res.writeHead(500, { 'Content-Type': 'application/json' });
                             res.end(JSON.stringify({ success: false, message: 'File save failed.' }));
                        } else {
                            fs.unlink(oldPath, () => {});
                            sendResponse(true, originalFilename);
                        }
                    });
                } else {
                    sendResponse(true, originalFilename);
                }
            });
        });
        return;
    }

    // --- 2. HANDLE DOWNLOAD (GET /download/filename) ---
    if (req.url.startsWith('/download/')) {
        const fileName = decodeURIComponent(req.url.substring('/download/'.length));
        const filePath = path.join(UPLOAD_DIR, fileName);

        if (fileName.includes('..') || !filePath.startsWith(UPLOAD_DIR)) {
            res.writeHead(403);
            res.end('Access Denied');
            return;
        }

        fs.stat(filePath, (err, stat) => {
            if (err || !stat.isFile()) {
                res.writeHead(404);
                res.end('File not found');
                return;
            }

            res.writeHead(200, {
                'Content-Type': 'application/octet-stream',
                'Content-Length': stat.size,
                'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`
            });

            fs.createReadStream(filePath).pipe(res);
        });
        return;
    }

    // --- 3. HANDLE PREVIEW (GET /preview/filename) ---
    if (req.url.startsWith('/preview/')) {
        const fileName = decodeURIComponent(req.url.substring('/preview/'.length));
        const filePath = path.join(UPLOAD_DIR, fileName);

        if (fileName.includes('..') || !filePath.startsWith(UPLOAD_DIR)) {
            res.writeHead(403);
            res.end('Access Denied');
            return;
        }

        if (!fs.existsSync(filePath)) {
            res.writeHead(404);
            res.end('File not found');
            return;
        }

        // Try to parse Excel
        try {
            const workbook = XLSX.readFile(filePath);
            const sheetNames = workbook.SheetNames;
            
            let htmlContent = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>预览: ${fileName}</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 20px; background: #f4f4f9; }
        .container { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); max-width: 1200px; margin: 0 auto; }
        h2 { color: #0052cc; border-bottom: 2px solid #eee; padding-bottom: 10px; }
        .nav { margin-bottom: 20px; }
        .nav a { margin-right: 15px; color: #666; text-decoration: none; padding: 5px 10px; border-radius: 4px; }
        .nav a:hover { background: #eee; }
        .nav a.active { background: #0052cc; color: white; }
        .sheet-container { display: none; overflow-x: auto; }
        .sheet-container.active { display: block; }
        table { border-collapse: collapse; width: 100%; font-size: 14px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; font-weight: 600; }
        tr:nth-child(even) { background-color: #f9f9f9; }
        tr:hover { background-color: #f1f1f1; }
        .back-link { display: inline-block; margin-bottom: 20px; color: #0052cc; text-decoration: none; }
        .back-link:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <div class="container">
        <a href="/" class="back-link">← 返回文件列表</a>
        <h2>📊 预览: ${fileName} <a href="/download/${encodeURIComponent(fileName)}" style="font-size: 0.8em; margin-left: 10px; color: #28a745; text-decoration: none;">[下载原文件]</a></h2>
        
        <div class="nav">
            ${sheetNames.map((name, i) => `<a href="#" onclick="showSheet('${i}')" class="${i===0?'active':''}" id="tab-${i}">${name}</a>`).join('')}
        </div>

        ${sheetNames.map((name, i) => {
            const sheet = workbook.Sheets[name];
            const html = XLSX.utils.sheet_to_html(sheet);
            // sheet_to_html returns a full HTML page, we need to extract the table part or use sheet_to_json and build table
            // Better: use sheet_to_html but strip outer tags or just use innerHTML injection if we were client side.
            // Let's use simple JSON to Table for better control and styling
            const json = XLSX.utils.sheet_to_json(sheet, {header: 1, defval: ''});
            
            let tableHtml = '<table>';
            json.forEach((row, rowIndex) => {
                tableHtml += '<tr>';
                row.forEach((cell, cellIndex) => {
                    const tag = rowIndex === 0 && cellIndex < 10 ? 'th' : 'td'; // Heuristic: first row is header? Not always true for reports.
                    // Actually for reports, header is deeper. Just use td generally or check styles.
                    // Let's use td for all but style first row if it looks like a header (non-empty strings)
                    
                    // Simple logic: Just render as table
                    tableHtml += \`<td>\${cell !== undefined ? cell : ''}</td>\`;
                });
                tableHtml += '</tr>';
            });
            tableHtml += '</table>';
            
            return `<div id="sheet-${i}" class="sheet-container ${i===0?'active':''}">${tableHtml}</div>`;
        }).join('')}
    </div>

    <script>
        function showSheet(index) {
            // Hide all
            document.querySelectorAll('.sheet-container').forEach(el => el.classList.remove('active'));
            document.querySelectorAll('.nav a').forEach(el => el.classList.remove('active'));
            
            // Show selected
            document.getElementById('sheet-' + index).classList.add('active');
            document.getElementById('tab-' + index).classList.add('active');
        }
    </script>
</body>
</html>
            `;
            
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(htmlContent);

        } catch (e) {
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(`预览失败: ${e.message} (该文件可能不是有效的 Excel 文件)`);
        }
        return;
    }

    // --- 4. SERVE UI (GET /) ---
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    
    res.write(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>波波的文件站</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; background: #f4f4f9; color: #333; }
        .container { background: white; padding: 2rem; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
        
        /* Header */
        .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2rem; border-bottom: 2px solid #f0f0f0; padding-bottom: 1rem; }
        h2 { margin: 0; color: #0052cc; font-size: 1.5rem; display: flex; align-items: center; }
        .badge { background: #0052cc; color: white; padding: 4px 8px; border-radius: 4px; font-size: 0.8rem; margin-left: 10px; }

        /* Upload Area */
        .upload-section { background: #f8f9fa; border: 2px dashed #dde2e6; border-radius: 8px; padding: 2rem; text-align: center; transition: all 0.3s; margin-bottom: 2rem; }
        .upload-section:hover { border-color: #0052cc; background: #f0f4ff; }
        .upload-btn-wrapper { position: relative; overflow: hidden; display: inline-block; }
        .btn { border: none; color: white; background-color: #0052cc; padding: 10px 24px; border-radius: 6px; font-size: 16px; font-weight: 500; cursor: pointer; transition: background 0.2s; }
        .btn:hover { background-color: #003d99; }
        .btn:disabled { background-color: #ccc; cursor: not-allowed; }
        .upload-btn-wrapper input[type=file] { font-size: 100px; position: absolute; left: 0; top: 0; opacity: 0; cursor: pointer; }
        
        #file-name { display: block; margin-top: 10px; color: #666; font-size: 0.9rem; min-height: 1.2em; }
        #progress-bar { width: 0%; height: 4px; background: #28a745; transition: width 0.3s; margin-top: 10px; border-radius: 2px; }
        #status { margin-top: 10px; font-size: 0.9rem; font-weight: 500; min-height: 1.2em; }
        .success { color: #28a745; }
        .error { color: #dc3545; }

        /* File List */
        .file-list h3 { font-size: 1.2rem; color: #333; margin-bottom: 1rem; display: flex; align-items: center; }
        .refresh-btn { margin-left: auto; background: none; border: 1px solid #ddd; color: #666; padding: 4px 10px; border-radius: 4px; font-size: 0.8rem; cursor: pointer; }
        .refresh-btn:hover { background: #eee; }

        .file-table { width: 100%; border-collapse: collapse; }
        .file-table th { text-align: left; padding: 12px; border-bottom: 2px solid #eee; color: #666; font-weight: 600; font-size: 0.9rem; }
        .file-table td { padding: 12px; border-bottom: 1px solid #eee; vertical-align: middle; }
        .file-table tr:hover { background-color: #f9f9f9; }
        
        .file-icon { margin-right: 8px; font-size: 1.1rem; }
        .file-name { font-weight: 500; color: #333; }
        .file-meta { color: #999; font-size: 0.85rem; }
        
        .actions { display: flex; gap: 8px; }
        .btn-sm { padding: 6px 12px; font-size: 0.85rem; border-radius: 4px; text-decoration: none; display: inline-flex; align-items: center; border: 1px solid transparent; transition: all 0.2s; }
        .btn-download { background: #e7f1ff; color: #0052cc; border-color: #cce0ff; }
        .btn-download:hover { background: #d0e3ff; }
        .btn-preview { background: #e6ffed; color: #28a745; border-color: #cdffd8; }
        .btn-preview:hover { background: #d4fcdb; }
        
        .empty-state { text-align: center; padding: 2rem; color: #999; font-style: italic; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h2>波波的文件站 <span class="badge">v2.0</span></h2>
            <div style="font-size: 0.9rem; color: #666;">
                当前用户: 资源勘查组
            </div>
        </div>
        
        <div class="upload-section">
            <div style="margin-bottom: 1rem; font-weight: 500; color: #555;">拖拽文件到这里，或点击上传</div>
            <div class="upload-btn-wrapper">
                <button class="btn">选择文件上传</button>
                <input type="file" id="file-input" name="filetoupload">
            </div>
            <div id="file-name"></div>
            <div id="progress-bar"></div>
            <div id="status"></div>
            <button class="btn" onclick="uploadFile()" id="upload-btn" style="display:none; margin-top: 15px;">开始上传</button>
        </div>

        <div class="file-list">
            <h3>
                <span>🗂️ 文件列表</span>
                <button class="refresh-btn" onclick="location.reload()">🔄 刷新</button>
            </h3>
            <table class="file-table">
                <thead>
                    <tr>
                        <th width="50%">文件名</th>
                        <th width="20%">大小</th>
                        <th width="30%">操作</th>
                    </tr>
                </thead>
                <tbody>
`);

    try {
        const files = fs.readdirSync(UPLOAD_DIR);
        // Filter relevant files
        const visibleFiles = files.filter(f => !f.startsWith('.'));
        
        if (visibleFiles.length === 0) {
            res.write('<tr><td colspan="3" class="empty-state">暂无文件，请上传中继段数据或等待报告生成...</td></tr>');
        } else {
            // Sort by modified time (newest first)
            visibleFiles.sort((a, b) => {
               return fs.statSync(path.join(UPLOAD_DIR, b)).mtime.getTime() - 
                      fs.statSync(path.join(UPLOAD_DIR, a)).mtime.getTime();
            });

            visibleFiles.forEach(f => {
                const stats = fs.statSync(path.join(UPLOAD_DIR, f));
                const isExcel = f.endsWith('.xlsx') || f.endsWith('.xls') || f.endsWith('.csv');
                const icon = isExcel ? '📊' : '📄';
                
                res.write(`
                <tr>
                    <td>
                        <span class="file-icon">${icon}</span>
                        <span class="file-name">${f}</span>
                        <div class="file-meta">${formatDate(stats.mtime)}</div>
                    </td>
                    <td class="file-meta">${formatSize(stats.size)}</td>
                    <td class="actions">
                        ${isExcel ? `<a href="/preview/${encodeURIComponent(f)}" class="btn-sm btn-preview" target="_blank">👁️ 预览</a>` : ''}
                        <a href="/download/${encodeURIComponent(f)}" class="btn-sm btn-download">⬇️ 下载</a>
                    </td>
                </tr>`); 
            });
        }
    } catch (e) {
        res.write('<tr><td colspan="3" class="error">读取文件列表失败</td></tr>');
    }

    res.write(`
                </tbody>
            </table>
        </div>
    </div>

    <script>
        const fileInput = document.getElementById('file-input');
        const fileNameDisplay = document.getElementById('file-name');
        const uploadBtn = document.getElementById('upload-btn');
        const progressBar = document.getElementById('progress-bar');
        const statusDisplay = document.getElementById('status');

        // Drag and drop support
        const dropZone = document.querySelector('.upload-section');
        
        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.style.borderColor = '#0052cc';
            dropZone.style.background = '#eef3ff';
        });

        dropZone.addEventListener('dragleave', (e) => {
            e.preventDefault();
            dropZone.style.borderColor = '#dde2e6';
            dropZone.style.background = '#f8f9fa';
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.style.borderColor = '#dde2e6';
            dropZone.style.background = '#f8f9fa';
            
            if (e.dataTransfer.files.length > 0) {
                fileInput.files = e.dataTransfer.files;
                handleFileSelect();
            }
        });

        fileInput.addEventListener('change', handleFileSelect);

        function handleFileSelect() {
            if (fileInput.files && fileInput.files.length > 0) {
                fileNameDisplay.textContent = '选定文件: ' + fileInput.files[0].name;
                uploadBtn.style.display = 'inline-block';
                statusDisplay.textContent = '';
                progressBar.style.width = '0%';
            }
        }

        function uploadFile() {
            const file = fileInput.files[0];
            if (!file) return;

            const formData = new FormData();
            formData.append('filetoupload', file);
            
            const xhr = new XMLHttpRequest();
            
            xhr.upload.addEventListener('progress', function(e) {
                if (e.lengthComputable) {
                    const percent = (e.loaded / e.total) * 100;
                    progressBar.style.width = percent + '%';
                }
            });

            xhr.onload = function() {
                if (xhr.status === 200) {
                    statusDisplay.textContent = '✅ 上传成功！正在刷新...';
                    statusDisplay.className = 'success';
                    setTimeout(() => location.reload(), 1000);
                } else {
                    statusDisplay.textContent = '❌ 上传失败';
                    statusDisplay.className = 'error';
                }
            };

            xhr.onerror = function() {
                statusDisplay.textContent = '❌ 网络错误';
                statusDisplay.className = 'error';
            };

            xhr.open('POST', '/upload', true);
            xhr.send(formData);
            
            uploadBtn.style.display = 'none';
            statusDisplay.textContent = '正在上传...';
        }
    </script>
</body>
</html>
`);
    res.end();
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on 0.0.0.0:${PORT}`);
});

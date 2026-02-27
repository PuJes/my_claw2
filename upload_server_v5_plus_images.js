const http = require('http');
const fs = require('fs');
const path = require('path');
const formidable = require('formidable');
const XLSX = require('xlsx');
const querystring = require('querystring');

const PORT = 9999;
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';
const AUTH_PASS = 'shuangkuajiaofuzu100'; // Password
const SESSION_COOKIE_NAME = 'openclaw_auth';

if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatDate(date) {
    return date.toLocaleString('zh-CN', { hour12: false });
}

// Simple Cookie Parser
function parseCookies(request) {
    const list = {};
    const rc = request.headers.cookie;
    if (rc) {
        rc.split(';').forEach((cookie) => {
            const parts = cookie.split('=');
            list[parts.shift().trim()] = decodeURI(parts.join('='));
        });
    }
    return list;
}

const server = http.createServer((req, res) => {
    // --- AUTH CHECK ---\
    const cookies = parseCookies(req);
    const isAuthenticated = (cookies[SESSION_COOKIE_NAME] === AUTH_PASS);

    // Login Page Handler
    if (!isAuthenticated && req.url !== '/login') {
        if (req.method === 'POST') {
             // Handle login attempt
             let body = '';
             req.on('data', chunk => { body += chunk.toString(); });
             req.on('end', () => {
                 const params = new URLSearchParams(body);
                 const pass = params.get('password');
                 if (pass === AUTH_PASS) {
                     res.writeHead(302, {
                         'Set-Cookie': `${SESSION_COOKIE_NAME}=${AUTH_PASS}; HttpOnly; Path=/; Max-Age=86400`, // 1 day
                         'Location': '/'
                     });
                     res.end();
                 } else {
                     res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
                     res.end('<h1>密码错误</h1><a href="/">重试</a>');
                 }
             });
             return;
        }

        // Show Login Form
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>波波的文件站 - 请登录</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; background: #f4f4f9; margin: 0; }
.login-box { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 4px 10px rgba(0,0,0,0.1); text-align: center; width: 300px; }
h2 { color: #0052cc; margin-top: 0; }
input { width: 100%; padding: 10px; margin: 10px 0; border: 1px solid #ddd; border-radius: 4px; box-sizing: border-box; }
button { width: 100%; padding: 10px; background: #0052cc; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 16px; }
button:hover { background: #003d99; }
</style>
</head>
<body>
<div class="login-box">
    <h2>🔐 请输入访问密码</h2>
    <form method="POST" action="/">
        <input type="password" name="password" placeholder="请输入密码" required autofocus>
        <button type="submit">登录</button>
    </form>
</div>
</body>
</html>
        `);
        return;
    }

    // --- LOGOUT ---
    if (req.url === '/logout') {
        res.writeHead(302, {
            'Set-Cookie': `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0`,
            'Location': '/'
        });
        res.end();
        return;
    }

    // --- DELETE (POST /delete) ---
    if (req.url === '/delete' && req.method.toLowerCase() === 'post') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const params = new URLSearchParams(body);
                const fileName = params.get('filename');
                if (!fileName) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, message: 'Missing filename' }));
                    return;
                }
                if (fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, message: 'Invalid filename' }));
                    return;
                }
                const filePath = path.join(UPLOAD_DIR, fileName);
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: true }));
                } else {
                    res.writeHead(404, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, message: 'File not found' }));
                }
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: e.message }));
            }
        });
        return;
    }

    // --- UPLOAD ---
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
                     // --- AUTO-TRIGGER SURVEY ---
                     if (success && (filename.endsWith('.xlsx') || filename.endsWith('.xls')) && !filename.includes('勘查结果') && !filename.includes('勘查报告')) {
                         console.log(`Auto-triggering batch survey for: ${filename}`);
                         const { exec } = require('child_process');
                         exec(`node /root/.openclaw/workspace/batch_survey_tool.js "${filename}"`, (error, stdout, stderr) => {
                             if (error) {
                                 console.error(`Survey exec error: ${error}`);
                                 return;
                             }
                             console.log(`Survey stdout: ${stdout}`);
                             if (stderr) console.error(`Survey stderr: ${stderr}`);
                         });
                     }
                     // ---------------------------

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

    // --- DOWNLOAD ---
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

    // --- PREVIEW ---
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

        // Image Preview
        if (fileName.match(/\.(jpg|jpeg|png|gif|webp|svg)$/i)) {
             res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
             res.write(`
<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>预览: ${fileName}</title>
<style>body{margin:0;padding:20px;background:#f4f4f9;font-family:sans-serif;text-align:center;} img{max-width:90%;max-height:85vh;box-shadow:0 4px 20px rgba(0,0,0,0.2);border-radius:4px;} .back-link{display:inline-block;margin-bottom:20px;color:#0052cc;text-decoration:none;font-size:16px;} .back-link:hover{text-decoration:underline;}</style>
</head><body>
<a href="/" class="back-link">← 返回文件列表</a>
<br>
<img src="/download/${encodeURIComponent(fileName)}" alt="Image Preview">
</body></html>
             `);
             res.end();
             return;
        }

        // Excel Preview
        try {
            const workbook = XLSX.readFile(filePath);
            const sheetNames = workbook.SheetNames;
            
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.write(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>预览: ${fileName}</title><style>body{font-family:sans-serif;padding:20px;background:#f4f4f9;}.container{background:white;padding:20px;border-radius:8px;max-width:1200px;margin:0 auto;}h2{color:#0052cc;border-bottom:2px solid #eee;margin-top:0;}.nav{margin-bottom:20px;display:flex;gap:10px;}.nav button{padding:8px 16px;border:1px solid #ddd;background:#f8f9fa;border-radius:4px;cursor:pointer;}.nav button.active{background:#0052cc;color:white;}.sheet-container{display:none;overflow-x:auto;border:1px solid #eee;}.sheet-container.active{display:block;}table{border-collapse:collapse;width:100%;font-size:14px;min-width:600px;}th,td{border:1px solid #ddd;padding:10px;text-align:left;}tr:nth-child(even){background-color:#f9f9f9;}.back-link{display:inline-block;margin-bottom:20px;color:#666;text-decoration:none;}</style></head><body><div class="container"><a href="/" class="back-link">← 返回</a><h2>📊 预览: ${fileName}</h2><div class="nav">${sheetNames.map((n,i)=>`<button onclick="showSheet(${i})" class="${i===0?'active':''}" id="tab-${i}">${n}</button>`).join('')}</div>`);

            sheetNames.forEach((name, i) => {
                const sheet = workbook.Sheets[name];
                const json = XLSX.utils.sheet_to_json(sheet, {header: 1, defval: ''});
                res.write(`<div id="sheet-${i}" class="sheet-container ${i===0?'active':''}"><table>`);
                json.forEach(row => {
                    res.write('<tr>');
                    row.forEach(cell => res.write(`<td>${cell!==undefined?cell:''}</td>`));
                    res.write('</tr>');
                });
                res.write('</table></div>');
            });

            res.write(`</div><script>function showSheet(i){document.querySelectorAll('.sheet-container').forEach(e=>e.classList.remove('active'));document.querySelectorAll('.nav button').forEach(e=>e.classList.remove('active'));document.getElementById('sheet-'+i).classList.add('active');document.getElementById('tab-'+i).classList.add('active');}</script></body></html>`);
            res.end();
        } catch (e) {
            res.writeHead(500); res.end(`预览失败: 此文件类型暂不支持在线预览，请下载查看。(${e.message})`);
        }
        return;
    }

    // --- HOME (Protected) ---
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
        h2 { margin: 0 0 2rem 0; color: #0052cc; border-bottom: 2px solid #f0f0f0; padding-bottom: 1rem; display:flex; justify-content:space-between; align-items:center; }
        .badge { background: #0052cc; color: white; padding: 4px 8px; border-radius: 4px; font-size: 0.8rem; vertical-align: middle; margin-left: 10px; }
        .logout-btn { font-size: 0.9rem; color: #666; text-decoration: none; border: 1px solid #ddd; padding: 4px 10px; border-radius: 4px; }
        .logout-btn:hover { background: #eee; }
        .upload-section { background: #f8f9fa; border: 2px dashed #dde2e6; border-radius: 8px; padding: 2rem; text-align: center; margin-bottom: 2rem; transition: all 0.2s; }
        .upload-section:hover { border-color: #0052cc; background: #f0f4ff; }
        .btn { border: none; color: white; background-color: #0052cc; padding: 10px 24px; border-radius: 6px; font-size: 16px; cursor: pointer; }
        .btn:hover { background-color: #003d99; }
        input[type=file] { display: none; }
        .file-list h3 { font-size: 1.2rem; color: #333; margin-bottom: 1rem; display: flex; justify-content: space-between; align-items: center; }
        .refresh-btn { background: none; border: 1px solid #ddd; color: #666; padding: 4px 10px; border-radius: 4px; font-size: 0.8rem; cursor: pointer; }
        .file-table { width: 100%; border-collapse: collapse; }
        .file-table th { text-align: left; padding: 12px; border-bottom: 2px solid #eee; color: #666; font-weight: 600; font-size: 0.9rem; }
        .file-table td { padding: 12px; border-bottom: 1px solid #eee; vertical-align: middle; }
        .file-table tr:hover { background-color: #f9f9f9; }
        .actions { display: flex; gap: 8px; }
        .btn-sm { padding: 6px 12px; font-size: 0.85rem; border-radius: 4px; text-decoration: none; display: inline-flex; align-items: center; border: 1px solid transparent; cursor: pointer; }
        .btn-dl { background: #e7f1ff; color: #0052cc; }
        .btn-dl:hover { background: #d0e3ff; }
        .btn-pre { background: #e6ffed; color: #28a745; }
        .btn-pre:hover { background: #d4fcdb; }
        .btn-del { background: #fff0f0; color: #dc3545; border-color: #fadbdc; }
        .btn-del:hover { background: #ffe6e6; }
        #progress-bar { width: 0%; height: 4px; background: #28a745; transition: width 0.3s; margin-top: 10px; border-radius: 2px; }
        #status { margin-top: 10px; font-size: 0.9rem; font-weight: 500; }
        .success { color: #28a745; } .error { color: #dc3545; }
    </style>
</head>
<body>
    <div class="container">
        <h2>
            <span>波波的文件站 <span class="badge">v5.1 (图片预览版)</span></span>
            <a href="/logout" class="logout-btn">退出登录</a>
        </h2>
        
        <div class="upload-section" id="drop-zone">
            <div style="margin-bottom: 1rem; color: #555;">拖拽文件到这里，或点击上传</div>
            <label for="file-input" class="btn">选择文件</label>
            <input type="file" id="file-input" name="filetoupload">
            <div id="file-name" style="margin-top: 10px; color: #666;"></div>
            <div id="progress-bar"></div>
            <div id="status"></div>
            <button class="btn" onclick="uploadFile()" id="upload-btn" style="display:none; margin-top: 15px;">开始上传</button>
        </div>

        <div class="file-list">
            <h3><span>🗂️ 文件列表</span><button class="refresh-btn" onclick="location.reload()">🔄 刷新</button></h3>
            <table class="file-table">
                <thead><tr><th width="50%">文件名</th><th width="20%">大小</th><th width="30%">操作</th></tr></thead>
                <tbody>
`);

    try {
        const files = fs.readdirSync(UPLOAD_DIR);
        const visibleFiles = files.filter(f => !f.startsWith('.'));
        if (visibleFiles.length === 0) {
            res.write('<tr><td colspan="3" style="text-align:center; padding: 2rem; color:#999;">暂无文件</td></tr>');
        } else {
            visibleFiles.sort((a, b) => fs.statSync(path.join(UPLOAD_DIR, b)).mtime.getTime() - fs.statSync(path.join(UPLOAD_DIR, a)).mtime.getTime());
            visibleFiles.forEach(f => {
                const stats = fs.statSync(path.join(UPLOAD_DIR, f));
                const isExcel = f.endsWith('.xlsx') || f.endsWith('.xls') || f.endsWith('.csv');
                const isImage = f.match(/\.(jpg|jpeg|png|gif|webp|svg)$/i);
                
                let icon = '📄';
                if (isExcel) icon = '📊';
                if (isImage) icon = '🖼️';
                
                const encName = encodeURIComponent(f);
                
                // Determine preview button state
                let previewBtn = '';
                if (isExcel || isImage) {
                    previewBtn = `<a href="/preview/${encName}" class="btn-sm btn-pre" target="_blank">👁️ 预览</a>`;
                }

                res.write(`
                <tr id="row-${encName}">
                    <td><span style="margin-right:8px;">${icon}</span><b>${f}</b><div style="color:#999; font-size:0.85rem;">${formatDate(stats.mtime)}</div></td>
                    <td style="color:#666;">${formatSize(stats.size)}</td>
                    <td class="actions">
                        ${previewBtn}
                        <a href="/download/${encName}" class="btn-sm btn-dl">⬇️ 下载</a>
                        <button onclick="deleteFile('${f}', '${encName}')" class="btn-sm btn-del">🗑️ 删除</button>
                    </td>
                </tr>`); 
            });
        }
    } catch (e) { res.write('<tr><td colspan="3">无法读取列表</td></tr>'); }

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
        const dropZone = document.getElementById('drop-zone');

        dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = '#0052cc'; dropZone.style.background = '#eef3ff'; });
        dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dropZone.style.borderColor = '#dde2e6'; dropZone.style.background = '#f8f9fa'; });
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.style.borderColor = '#dde2e6';
            dropZone.style.background = '#f8f9fa';
            if (e.dataTransfer.files.length > 0) { fileInput.files = e.dataTransfer.files; handleFileSelect(); }
        });

        fileInput.addEventListener('change', handleFileSelect);

        function handleFileSelect() {
            if (fileInput.files.length > 0) {
                fileNameDisplay.textContent = '选定: ' + fileInput.files[0].name;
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
                    statusDisplay.textContent = '✅ 上传成功！刷新中...';
                    statusDisplay.className = 'success';
                    setTimeout(() => location.reload(), 1000);
                } else {
                    statusDisplay.textContent = '❌ 上传失败';
                    statusDisplay.className = 'error';
                }
            };
            xhr.open('POST', '/upload', true);
            xhr.send(formData);
            uploadBtn.style.display = 'none';
            statusDisplay.textContent = '正在上传...';
        }

        function deleteFile(filename, rowId) {
            if (!confirm('确定要删除文件 "' + filename + '" 吗？')) return;
            const xhr = new XMLHttpRequest();
            xhr.open('POST', '/delete', true);
            xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
            xhr.onload = function() {
                if (xhr.status === 200) {
                    try {
                        const resp = JSON.parse(xhr.responseText);
                        if (resp.success) {
                            const row = document.getElementById('row-' + rowId);
                            if (row) row.remove();
                        } else { alert('删除失败: ' + resp.message); }
                    } catch(e) { alert('服务器错误'); }
                } else { alert('网络错误'); }
            };
            xhr.send('filename=' + encodeURIComponent(filename));
        }
    </script>
</body>
</html>
`);
    res.end();
});

server.listen(PORT, '0.0.0.0', () => {
    console.log('Server listening on ' + PORT);
});

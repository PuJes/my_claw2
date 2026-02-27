const net = require('net');

const args = process.argv.slice(2);

if (args.length < 2) {
    console.log(JSON.stringify({ status: 'ERROR', message: 'Usage: node port_check.js <host> <port>' }));
    process.exit(1);
}

const host = args[0];
const port = parseInt(args[1], 10);

if (isNaN(port)) {
    console.log(JSON.stringify({ status: 'ERROR', message: 'Port must be a number.' }));
    process.exit(1);
}

const timeout = 3000; // 3 seconds timeout
const start = Date.now();

const socket = new net.Socket();

socket.setTimeout(timeout);

socket.on('connect', () => {
    const elapsed = Date.now() - start;
    console.log(JSON.stringify({
        status: 'OPEN',
        host: host,
        port: port,
        time: elapsed,
        message: `✅ 连接成功！${host}:${port} 是开放的 (耗时 ${elapsed}ms)`
    }));
    socket.destroy();
});

socket.on('timeout', () => {
    console.log(JSON.stringify({
        status: 'TIMEOUT',
        host: host,
        port: port,
        message: `❌ 连接超时！${host}:${port} (可能是防火墙拦截或目标未监听)`
    }));
    socket.destroy();
});

socket.on('error', (err) => {
    console.log(JSON.stringify({
        status: 'CLOSED',
        host: host,
        port: port,
        message: `❌ 连接失败！${host}:${port} (原因: ${err.message})`
    }));
});

socket.connect(port, host);

/**
 * FPS対戦用 WebSocketサーバー
 * Railway / Render にデプロイ可能
 *
 * 送受信メッセージ形式:
 *   { type: "init",       playerId }
 *   { type: "move",       x, y, z, rotY }
 *   { type: "shoot",      fromX, fromY, fromZ, dirX, dirY, dirZ }
 *   { type: "hit",        targetId, damage }
 *   { type: "disconnect", playerId }
 */

const { WebSocketServer } = require('ws');
const http = require('http');

const PORT = parseInt(process.env.PORT) || 3000;

// HTTPサーバー（Railway/Renderはヘルスチェックで使用）
const httpServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('DUEL FPS Server OK\n');
});

const wss = new WebSocketServer({ server: httpServer });

// 接続中のプレイヤー（最大2人）
// { id: 1|2, ws: WebSocket }
const players = new Map(); // id -> ws
let nextId = 1;

function broadcast(senderWs, message) {
    // 送信者以外の全接続にメッセージを転送
    wss.clients.forEach(client => {
        if (client !== senderWs && client.readyState === 1) {
            client.send(JSON.stringify(message));
        }
    });
}

function getPlayerIdByWs(ws) {
    for (const [id, playerWs] of players.entries()) {
        if (playerWs === ws) return id;
    }
    return null;
}

wss.on('connection', (ws) => {
    // 最大2人制限
    if (players.size >= 2) {
        ws.send(JSON.stringify({ type: 'error', message: 'サーバーが満員です（最大2人）' }));
        ws.close();
        return;
    }

    // プレイヤーIDを割り当て
    const playerId = nextId <= 2 ? nextId++ : (nextId = 2, nextId);
    players.set(playerId, ws);

    console.log(`[接続] Player ${playerId} が参加 (合計: ${players.size}人)`);

    // 接続したプレイヤーにIDを通知
    ws.send(JSON.stringify({ type: 'init', playerId }));

    // 相手プレイヤーへ「新規参加」を通知
    broadcast(ws, { type: 'playerJoined', playerId });

    // メッセージ受信
    ws.on('message', (raw) => {
        let msg;
        try {
            msg = JSON.parse(raw.toString());
        } catch {
            return; // 不正なJSONは無視
        }

        // 送信者のIDを付与して相手に転送
        msg.playerId = playerId;

        switch (msg.type) {
            case 'move':
                // { type, x, y, z, rotY }
                broadcast(ws, msg);
                break;

            case 'shoot':
                // { type, fromX, fromY, fromZ, dirX, dirY, dirZ }
                broadcast(ws, msg);
                break;

            case 'hit':
                // { type, targetId, damage }
                broadcast(ws, msg);
                break;

            default:
                // その他は全てそのまま転送
                broadcast(ws, msg);
        }
    });

    // 切断処理
    ws.on('close', () => {
        console.log(`[切断] Player ${playerId} が退出 (残り: ${players.size - 1}人)`);
        players.delete(playerId);

        // 相手に切断を通知
        broadcast(ws, { type: 'disconnect', playerId });

        // 次の接続のためにIDを再利用可能にする
        if (players.size === 0) nextId = 1;
    });

    ws.on('error', (err) => {
        console.error(`[エラー] Player ${playerId}: ${err.message}`);
    });
});

httpServer.listen(PORT, () => {
    console.log(`DUEL FPS サーバー起動: ポート ${PORT}`);
    console.log(`接続待機中...`);
});

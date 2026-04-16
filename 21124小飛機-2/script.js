// --- 基礎初始化與防錯 ---
const canvas = document.getElementById('gameCanvas');
if (!canvas) {
    alert("找不到遊戲畫布 gameCanvas，請檢查 HTML！");
}
const ctx = canvas.getContext('2d');
const startButton = document.getElementById('startButton');

// --- 遊戲狀態 ---
const GAME_STATE = {
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    GAME_OVER: 'GAME_OVER',
    LEVEL_UP_SCREEN: 'LEVEL_UP_SCREEN'
};
let currentState = GAME_STATE.MENU;

let score = 0;
let lives = 3;
let currentLevel = 1;
let backgroundY = 0;
let bossTimer = 60000;
const BOSS_INTERVAL = 60000;
let gameTick = 0;

// --- 玩家飛機設定 ---
const player = {
    x: canvas.width / 2 - 25,
    y: canvas.height - 100,
    width: 50,
    height: 50,
    speed: 5,
    bullets: [],
    fireRate: 150,
    lastFireTime: 0,
    damage: 10,
    isInvincible: false,
    invincibleTimer: 0
};

let enemies = [];
let boss = null;
let bossDefeatedCount = 0;
let enemySpawnTimer = 0;
let baseSpawnInterval = 1500;

// --- 繪圖美化：精緻飛機 ---
function drawPlayer(x, y, w, h) {
    ctx.save();
    // 噴射火焰效果
    const fireH = 15 + Math.sin(gameTick * 0.3) * 5;
    const gradFire = ctx.createLinearGradient(x + w/2, y + h, x + w/2, y + h + fireH);
    gradFire.addColorStop(0, '#f0932b');
    gradFire.addColorStop(1, 'transparent');
    ctx.fillStyle = gradFire;
    ctx.fillRect(x + w/4, y + h - 5, w/2, fireH);

    // 飛機機身 (流線三角形)
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#00d2ff';
    const bodyGrad = ctx.createLinearGradient(x, y, x + w, y);
    bodyGrad.addColorStop(0, '#0984e3');
    bodyGrad.addColorStop(0.5, '#74b9ff');
    bodyGrad.addColorStop(1, '#0984e3');
    ctx.fillStyle = bodyGrad;

    ctx.beginPath();
    ctx.moveTo(x + w/2, y); 
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w/2, y + h - 10);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();

    // 駕駛艙發光
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(x + w/2, y + h/2.5, 5, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
}

// --- 繪圖美化：有機細菌 ---
function drawBacterium(x, y, w, h) {
    ctx.save();
    const cx = x + w/2;
    const cy = y + h/2;
    const pulse = Math.sin(gameTick * 0.15) * 4;

    // 細菌外膜
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#2ed573';
    ctx.fillStyle = 'rgba(46, 213, 115, 0.7)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        let angle = (i * Math.PI * 2) / 10;
        let r = (w/2) + (i % 2 === 0 ? pulse : -pulse);
        let px = cx + Math.cos(angle) * r;
        let py = cy + Math.sin(angle) * r;
        if(i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // 細胞核
    ctx.fillStyle = '#01a3a4';
    ctx.beginPath();
    ctx.arc(cx, cy, w/5, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
}

// --- 數據面板 (HUD) ---
function drawHUD() {
    ctx.save();
    // 玻璃質感面板
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.strokeStyle = '#00d2ff';
    ctx.lineWidth = 2;
    ctx.fillRect(15, 15, 180, 100);
    ctx.strokeRect(15, 15, 180, 100);

    ctx.fillStyle = 'white';
    ctx.font = 'bold 15px Courier New';
    ctx.fillText(`SCORE: ${score.toString().padStart(6, '0')}`, 30, 40);
    
    ctx.fillStyle = lives === 1 ? '#ff4757' : '#2ed573';
    ctx.fillText(`HP   : ${'❤️'.repeat(Math.max(0, lives))}`, 30, 65);
    
    ctx.fillStyle = '#f1c40f';
    ctx.fillText(`LEVEL: ${currentLevel}`, 30, 90);

    // Boss 進度條
    if (!boss) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(30, 100, 150, 5);
        ctx.fillStyle = '#00d2ff';
        ctx.fillRect(30, 100, 150 * (bossTimer / BOSS_INTERVAL), 5);
    }
    ctx.restore();
}

// --- 核心邏輯 ---
function update() {
    gameTick++;
    const dt = 16.6;

    if (player.isInvincible) {
        player.invincibleTimer -= dt;
        if (player.invincibleTimer <= 0) player.isInvincible = false;
    }

    // 移動
    if (window.keys['w'] && player.y > 0) player.y -= player.speed;
    if (window.keys['s'] && player.y + player.height < canvas.height) player.y += player.speed;
    if (window.keys['a'] && player.x > 0) player.x -= player.speed;
    if (window.keys['d'] && player.x + player.width < canvas.width) player.x += player.speed;

    // 自動射擊
    if (Date.now() - player.lastFireTime > player.fireRate) {
        player.bullets.push({ x: player.x + player.width / 2 - 2, y: player.y, w: 4, h: 12 });
        player.lastFireTime = Date.now();
    }
    player.bullets.forEach((b, i) => {
        b.y -= 10;
        if (b.y < 0) player.bullets.splice(i, 1);
    });

    // Boss 邏輯
    if (!boss) {
        bossTimer -= dt;
        if (bossTimer <= 0) {
            boss = { x: canvas.width/2 - 75, y: -150, w: 150, h: 150, hp: 500 + bossDefeatedCount*500, maxHp: 500 + bossDefeatedCount*500, dir: 1 };
            bossDefeatedCount++;
        }
        enemySpawnTimer += dt;
        if (enemySpawnTimer > baseSpawnInterval) {
            enemies.push({ x: Math.random() * (canvas.width - 40), y: -50, w: 40, h: 40, speed: 2 + Math.random() * 2 });
            enemySpawnTimer = 0;
        }
    } else {
        boss.y = Math.min(boss.y + 1, 80);
        boss.x += 2 * boss.dir;
        if (boss.x <= 0 || boss.x + boss.w >= canvas.width) boss.dir *= -1;
        
        player.bullets.forEach((b, bi) => {
            if (b.x < boss.x + boss.w && b.x + b.w > boss.x && b.y < boss.y + boss.h) {
                boss.hp -= player.damage;
                player.bullets.splice(bi, 1);
                if (boss.hp <= 0) { score += 1000; boss = null; currentState = GAME_STATE.LEVEL_UP_SCREEN; }
            }
        });
    }

    // 碰撞偵測
    for (let i = enemies.length - 1; i >= 0; i--) {
        let en = enemies[i];
        en.y += en.speed;
        if (!player.isInvincible && en.x < player.x + player.width && en.x + en.w > player.x && en.y < player.y + player.height && en.y + en.h > player.y) {
            lives--;
            if (lives <= 0) { currentState = GAME_STATE.GAME_OVER; startButton.style.display = 'block'; }
            else { player.isInvincible = true; player.invincibleTimer = 1500; }
            enemies.splice(i, 1); continue;
        }
        player.bullets.forEach((b, bi) => {
            if (en && b.x < en.x + en.w && b.x + b.w > en.x && b.y < en.y + en.h && b.y + b.h > en.y) {
                score += 20; enemies.splice(i, 1); player.bullets.splice(bi, 1);
            }
        });
        if (en && en.y > canvas.height) enemies.splice(i, 1);
    }
}

// --- 渲染 ---
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0a0a20'; // 深邃星空藍
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 背景星星
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    for(let i=0; i<25; i++) {
        let sy = (gameTick + i*150) % canvas.height;
        ctx.fillRect((i*43)%canvas.width, sy, 2, 2);
    }

    if (!player.isInvincible || Math.floor(gameTick/5) % 2 === 0) {
        drawPlayer(player.x, player.y, player.width, player.height);
    }

    enemies.forEach(en => drawBacterium(en.x, en.y, en.w, en.h));

    if (boss) {
        ctx.fillStyle = '#ff4757';
        ctx.beginPath();
        ctx.arc(boss.x + boss.w/2, boss.y + boss.h/2, boss.w/2, 0, Math.PI*2);
        ctx.fill();
        ctx.fillStyle = 'red';
        ctx.fillRect(boss.x, boss.y - 10, (boss.hp / boss.maxHp) * boss.w, 5);
    }

    ctx.fillStyle = '#f1c40f';
    player.bullets.forEach(b => ctx.fillRect(b.x, b.y, b.w, b.h));

    drawHUD();
}

// --- 控制系統 ---
window.keys = {};
document.addEventListener('keydown', e => {
    window.keys[e.key.toLowerCase()] = true;
    if (currentState === GAME_STATE.LEVEL_UP_SCREEN && ['1','2','3'].includes(e.key)) {
        if (e.key === '1') player.fireRate = Math.max(70, player.fireRate - 20);
        if (e.key === '2') player.damage += 5;
        if (e.key === '3') lives++;
        currentLevel++; bossTimer = BOSS_INTERVAL; enemies = []; player.bullets = [];
        currentState = GAME_STATE.PLAYING;
    }
});
document.addEventListener('keyup', e => window.keys[e.key.toLowerCase()] = false);

startButton.onclick = (e) => {
    e.preventDefault();
    score = 0; lives = 3; currentLevel = 1; bossTimer = BOSS_INTERVAL; boss = null;
    player.x = 225; player.y = 600;
    currentState = GAME_STATE.PLAYING;
    startButton.style.display = 'none';
};

function gameLoop() {
    if (currentState === GAME_STATE.PLAYING) { update(); draw(); }
    else if (currentState === GAME_STATE.LEVEL_UP_SCREEN) {
        draw();
        ctx.fillStyle = 'rgba(0,0,0,0.85)';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.fillStyle = '#00d2ff'; ctx.textAlign = 'center'; ctx.font = '26px Arial';
        ctx.fillText('進化時刻！選擇獎勵', canvas.width/2, canvas.height/2 - 50);
        ctx.fillStyle = 'white'; ctx.font = '18px Arial';
        ctx.fillText('按 1: 提升射速 | 按 2: 強化威力 | 按 3: 修復生命', canvas.width/2, canvas.height/2 + 20);
        ctx.textAlign = 'start';
    } else {
        ctx.fillStyle = 'white'; ctx.textAlign = 'center'; ctx.font = '30px Arial';
        ctx.fillText(currentState === GAME_STATE.MENU ? 'ROGUE-SHOOTER' : 'GAME OVER', canvas.width/2, canvas.height/2);
        ctx.textAlign = 'start';
    }
    requestAnimationFrame(gameLoop);
}
gameLoop();
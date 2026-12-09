const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const loadingMessage = document.getElementById('loading-message');
const status = document.getElementById('game-status');
const WIDTH = canvas.width, HEIGHT = canvas.height;


const IMAGE_FILES = {
    menu:    './assets/bg/bg.png',        
    floor:   './assets/bg/map.png', 
    player:  './assets/character/michaelafton.png',
    ghost:   './assets/enemies/ghostkid.png',      
    springtrap: './assets/enemies/springtrap.png', 
    cupcake: './assets/objects/cupcake.png',
    vent:    './assets/objects/vent.png',
    exit:    './assets/objects/exit-door.png'
};

const SOUND_FILES = {
    bg:      './assets/music/bgmusic.mp3',
    cupcake: './assets/music/cupcake.mp3',
    vent:    './assets/music/vent.mp3',
    chase:   './assets/music/chase.mp3',
    scare:   './assets/music/jumpscare.mp3',
    spring:  './assets/music/springtrap.mp3',
    win:     './assets/music/victory.mp3'
};

const images = {}, sounds = {};
const settings = { sound: true, hints: true };
let screen = 'menu', time = 0, previousTime = 0, buttons = [], pointer = { x: -1, y: -1 };
const keys = new Set();
let interact = false;

const CW = 640, CH = 420, WW = 1920, WH = 1260, T = 24;

const ROOMS = [
    ['Show Stage', 'Dining Area', 'Party Room'],
    ['Arcade', 'Main Hall', 'Kitchen'],
    ['Backstage', 'Entrance Lobby', 'Restrooms']
];

const ROOM_COLORS = [['#3a2a4a', '#4a3a2a', '#2a3a4a'], ['#2a4a3a', '#33333f', '#4a2a2a'], ['#3a3a2a', '#2f3f4f', '#3f2f4f']];

const walls = [];

function rect(x, y, w, h) {
    walls.push({ x, y, width: w, height: h });
}

function vWall(x, y0, y1, g, len = 120) {
    rect(x - T / 2, y0, T, g - y0);
    rect(x - T / 2, g + len, T, y1 - g - len);
}

function hWall(y, x0, x1, g, len = 120) {
    rect(x0, y - T / 2, g - x0, T);
    rect(g + len, y - T / 2, x1 - g - len, T);
}

for (let r = 0; r < 3; r++) {
    vWall(640, r * CH, r * CH + CH, r * CH + [140, 220, 120][r]);
    vWall(1280, r * CH, r * CH + CH, r * CH + [210, 130, 200][r]);
}

for (let c = 0; c < 3; c++) {
    hWall(420, c * CW, c * CW + CW, c * CW + [200, 380, 150][c]);
    hWall(840, c * CW, c * CW + CW, c * CW + [360, 260, 400][c]);
}

rect(0, 0, WW, T);
rect(0, 0, T, WH);
rect(WW - T, 0, T, WH);
rect(0, WH - T, 800, T);
rect(1120, WH - T, WW - 1120, T);

const exitDoor = { x: 800, y: WH - T, width: 320, height: T };

const vents = [
    { x: 300, y: 110 },
    { x: 1580, y: 110 },
    { x: 80, y: 620 },
    { x: 1840, y: 620 },
    { x: 560, y: 1150 },
    { x: 1400, y: 1150 }
];

const cupcakePos = [
    [120, 300], [1000, 120], [1700, 340],
    [180, 560], [1750, 700], [200, 1100],
    [1000, 1000], [1700, 1100]
];

let cupcakes = [], ghosts = [];

const spring = {
    x: 0, y: 0, tx: 0, ty: 0,
    active: false, facing: 1, moving: false, goal: -1
};

const springFrames = [];
const playerFrames = [];

const CHASE_SPEED = 140;
let chaseMusicPlaying = false;

const player = {
    x: 960,
    y: 630,
    angle: Math.PI / 2,
    size: 28,
    hidden: false,
    ventIndex: -1,
    oxygen: 100,
    dizzy: 0,
    stamina: 100,
    tired: false,
    moving: false
};

let collected = 0, escapeMode = false, banner = '', bannerTimer = 0, chaseWarning = 0;

const OXYGEN_SECONDS = 9;
const GHOST_UNLOCKS = [2, 4, 6];
const SPRINT = { speed: 300, drain: 35, regen: 18, recover: 25 };

function loadImage(name, path) {
    return new Promise(resolve => {
        const image = new Image();
        image.onload = () => {
            images[name] = image;
            resolve();
        };
        image.onerror = () => resolve();
        image.src = path;
    });
}

function loadSounds() {
    Object.entries(SOUND_FILES).forEach(([name, path]) => {
        const audio = new Audio();
        audio.src = path;
        audio.preload = 'auto';

        if (name === 'vent') {
            audio.playbackRate = 5.0;
        }

        audio.addEventListener('error', () => {
            delete sounds[name];
        });

        sounds[name] = audio;
        audio.load();
    });

    if (sounds.bg) sounds.bg.loop = true;
}
function play(name) {
    const audio = sounds[name];
    if (!settings.sound || !audio) return;

    audio.currentTime = 0;

    audio.play().catch(() => {});
}

function stopSound(name) {
    if (sounds[name]) {
        sounds[name].pause();
        sounds[name].currentTime = 0;
    }

    if (name === 'chase') {
        chaseMusicPlaying = false;
    }
}

function text(message, x, y, size = 22, color = '#e8dcc4', align = 'center') {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + size + 'px "Trebuchet MS", Arial, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(message, x, y);
}

function roundedBox(x, y, width, height, color, border = '#6b5a85', radius = 14) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();
}

function hitTest(box, point) {
    return point.x >= box.x && point.x <= box.x + box.width &&
        point.y >= box.y && point.y <= box.y + box.height;
}

function button(label, x, y, width, height, action, primary = false) {
    const box = { x, y, width, height, action };
    const hovered = hitTest(box, pointer);
    buttons.push(box);

    roundedBox(
        x, y, width, height,
        primary
            ? (hovered ? '#e45a5a' : '#c23b3b')
            : (hovered ? '#3a2f4d' : '#271f36'),
        primary ? '#ffb0a0' : '#6b5a85'
    );

    text(label, x + width / 2, y + height / 2, primary ? 29 : 23, '#fff3e0');
}

function sprite(name, x, y, w, h, fallback) {
    if (images[name]) ctx.drawImage(images[name], x, y, w, h);
    else fallback(x, y, w, h);
}

function placeholderLabel(label, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#fff8';
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    text(label, x + w / 2, y + h / 2, 11, '#fff');
}

const drawCupcake = (x, y) => sprite('cupcake', x - 18, y - 18, 36, 36, () => {
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(x - 12, y, 24, 14);
    ctx.fillStyle = '#ff8fc0';
    ctx.beginPath();
    ctx.arc(x, y, 14, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#c02040';
    ctx.beginPath();
    ctx.arc(x, y - 15, 4, 0, 7);
    ctx.fill();
});

const drawVent = v => sprite('vent', v.x - 32, v.y - 22, 64, 44, (x, y, w, h) => {
    placeholderLabel('VENT', x, y, w, h, '#555a63');
    ctx.strokeStyle = '#222';

    for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(x + 4, y + i * 8);
        ctx.lineTo(x + w - 4, y + i * 8);
        ctx.stroke();
    }
});

function drawGhost(g) {
    const bob = Math.sin(time * 4 + g.x) * 3;

    ctx.save();
    ctx.globalAlpha = g.state === 'chase' ? 0.95 : 0.7;

    sprite('ghost', g.x - 32, g.y - 32 + bob, 64, 64, (x, y) => {
        ctx.fillStyle = '#dfe9ff';
        ctx.beginPath();
        ctx.arc(g.x, g.y - 6 + bob, 26, Math.PI, 0);
        ctx.lineTo(g.x + 26, g.y + 26 + bob);
        ctx.lineTo(g.x + 13, g.y + 18 + bob);
        ctx.lineTo(g.x, g.y + 26 + bob);
        ctx.lineTo(g.x - 13, g.y + 18 + bob);
        ctx.lineTo(g.x - 26, g.y + 26 + bob);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = g.state === 'chase' ? '#e02020' : '#111';
        ctx.beginPath();
        ctx.arc(g.x - 9, g.y - 8 + bob, 5, 0, 7);
        ctx.arc(g.x + 9, g.y - 8 + bob, 5, 0, 7);
        ctx.fill();
    });

    ctx.restore();
}



function preparePlayerFrames() {
    const img = images.player;
    if (!img) return;

    const cols = 4, rows = 2;
    const cellW = img.width / cols;
    const cellH = img.height / rows;

    const scan = document.createElement('canvas');
    scan.width = img.width;
    scan.height = img.height;

    const scanCtx = scan.getContext('2d', { willReadFrequently: true });
    scanCtx.drawImage(img, 0, 0);

    const pixels = scanCtx.getImageData(
        0, 0, scan.width, scan.height
    ).data;

    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const left = Math.floor(col * cellW);
            const top = Math.floor(row * cellH);
            const right = Math.floor((col + 1) * cellW);
            const bottom = Math.floor((row + 1) * cellH);

            let minX = right;
            let minY = bottom;
            let maxX = left - 1;
            let maxY = top - 1;

            for (let y = top; y < bottom; y++) {
                for (let x = left; x < right; x++) {
                    if (pixels[(y * scan.width + x) * 4 + 3] > 24) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }

            if (maxX >= minX && maxY >= minY) {
                playerFrames.push({
                    x: minX,
                    y: minY,
                    width: maxX - minX + 1,
                    height: maxY - minY + 1,
                    row
                });
            }
        }
    }
}

function drawPlayer() {
    const s = player.size + 18;

    if (playerFrames.length === 8) {
        const idle = !player.moving;

        const frames = idle
            ? playerFrames.slice(0, 4)
            : playerFrames.slice(4, 8);

        const frame = frames[
            Math.floor(time * (idle ? 4 : 10)) % 4
        ];

        const h = s * 1.35;
        const w = h * frame.width / frame.height;

        const breathing = idle
            ? 1 + Math.sin(time * 2.8) * 0.025
            : 1;

        const bob = idle
            ? Math.sin(time * 2.8) * 0.8
            : Math.abs(Math.sin(time * 10)) * 1.8;

        ctx.save();
        ctx.translate(player.x, player.y + bob);
        ctx.scale(1, breathing);

        ctx.drawImage(
            images.player,
            frame.x,
            frame.y,
            frame.width,
            frame.height,
            -w / 2,
            -h / 2,
            w,
            h
        );

        ctx.restore();
        return;
    }

    sprite('player', player.x - s / 2, player.y - s / 2, s, s, () => {
        ctx.fillStyle = '#4aa3ff';
        ctx.beginPath();
        ctx.arc(player.x, player.y, 16, 0, 7);
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(player.x - 5, player.y - 3, 3, 0, 7);
        ctx.arc(player.x + 5, player.y - 3, 3, 0, 7);
        ctx.fill();
    });
}

function prepareSpringtrap() {
    const img = images.springtrap;
    if (!img) return;

    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;

    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);

    const data = cx.getImageData(0, 0, c.width, c.height).data;

    const runs = [];
    let start = -1, last = -1, top = c.height, bottom = 0;

    for (let x = 0; x < c.width; x++) {
        let has = false;

        for (let y = 0; y < c.height; y++) {
            if (data[(y * c.width + x) * 4 + 3] > 24) {
                has = true;
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
            }
        }

        if (!has) continue;

        if (start < 0) start = x;
        else if (x - last > 6) {
            runs.push([start, last]);
            start = x;
        }

        last = x;
    }

    if (start >= 0) runs.push([start, last]);

    if (runs.length !== 4) {
        runs.length = 0;

        for (let i = 0; i < 4; i++) {
            runs.push([
                Math.floor(c.width / 4 * i),
                Math.floor(c.width / 4 * (i + 1)) - 1
            ]);
        }
    }

    runs.forEach(r => springFrames.push({
        x: r[0],
        y: top,
        width: r[1] - r[0] + 1,
        height: bottom - top + 1
    }));
}

function drawSpringtrap() {
    const x = spring.x, y = spring.y;

    if (springFrames.length) {
        const frame = springFrames[
            spring.moving ? Math.floor(time * 8) % 4 : 0
        ];

        const h = 120;
        const w = frame.width * h / frame.height;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(spring.facing, 1);

        ctx.drawImage(
            images.springtrap,
            frame.x,
            frame.y,
            frame.width,
            frame.height,
            -w / 2,
            -80,
            w,
            h
        );

        ctx.restore();
        return;
    }

    ctx.fillStyle = '#8a8f3c';
    ctx.fillRect(x - 24, y - 20, 48, 60);
    ctx.fillRect(x - 22, y - 50, 12, 30);
    ctx.fillRect(x + 10, y - 50, 12, 30);

    ctx.fillStyle = '#6d7230';
    ctx.beginPath();
    ctx.arc(x, y - 24, 22, 0, 7);
    ctx.fill();

    ctx.fillStyle = '#e02020';
    ctx.beginPath();
    ctx.arc(x - 8, y - 26, 4, 0, 7);
    ctx.arc(x + 8, y - 26, 4, 0, 7);
    ctx.fill();

    text('SPRINGTRAP', x, y + 54, 11, '#fff');
}


function changeScreen(next) {
    screen = next;
    keys.clear();
    interact = false;

    if (next === 'menu' || next === 'settings') {
        stopSound('bg');
        stopSound('spring');
        stopSound('chase');
    }

    status.textContent =
        next === 'menu' ? 'Cupcake Night menu.' :
        next === 'settings' ? 'Settings open.' :
        next === 'play' ? 'Find all 8 cupcakes. Hide in vents when ghosts chase you.' : '';

    canvas.focus({ preventScroll: true });
}

function startGame() {
    Object.assign(player, {
        x: 960,
        y: 630,
        hidden: false,
        ventIndex: -1,
        oxygen: 100,
        dizzy: 0,
        stamina: 100,
        tired: false
    });

    cupcakes = cupcakePos.map(p => ({
        x: p[0],
        y: p[1],
        taken: false
    }));

    ghosts = [
        [320, 220, 0],
        [1600, 220, 0],
        [300, 1000, 2],
        [1600, 1000, 4],
        [960, 200, 6]
    ].map(g => ({
        x: g[0],
        y: g[1],
        state: 'patrol',
        tx: g[0],
        ty: g[1],
        timer: 0,
        needs: g[2]
    }));

    spring.active = false;
    collected = 0;
    escapeMode = false;
    banner = '';
    chaseWarning = 0;

    stopSound('win');
    stopSound('spring');   // <-- added
    play('bg');
    changeScreen('play');
}

function blocked(x, y) {
    const h = player.size / 2;

    const box = {
        x: x - h,
        y: y - h,
        width: player.size,
        height: player.size
    };

    const hit = w =>
        box.x < w.x + w.width &&
        box.x + box.width > w.x &&
        box.y < w.y + w.height &&
        box.y + box.height > w.y;

    return walls.some(hit) || (!escapeMode && hit(exitDoor));
}

function showBanner(message) {
    banner = message;
    bannerTimer = 4;
    status.textContent = message;
}

function enterVent(i) {
    player.hidden = true;
    player.ventIndex = i;
    player.x = vents[i].x;
    player.y = vents[i].y;

    stopSound('chase');
    play('vent');

    ghosts.forEach(g => {
        let p;

        for (let n = 0; n < 20; n++) {
            p = [
                80 + Math.random() * (WW - 160),
                80 + Math.random() * (WH - 160)
            ];

            if (Math.hypot(p[0] - vents[i].x, p[1] - vents[i].y) >= 800) break;
        }

        g.state = 'leave';
        g.tx = p[0];
        g.ty = p[1];
        g.timer = 8;
    });
}

function leaveVent(forced) {
    player.hidden = false;

    if (forced) {
        player.dizzy = 2.5;
        showBanner('Out of air! You gasp for breath…');
    }

    play('vent');
}

function updatePlayer(dt) {
    const startX = player.x, startY = player.y;

    const wantsInteract = interact;
    interact = false;

    player.dizzy = Math.max(0, player.dizzy - dt);

    if (player.hidden) {
        player.oxygen -= 100 / OXYGEN_SECONDS * dt;

        if (wantsInteract) leaveVent(false);
        else if (player.oxygen <= 0) {
            player.oxygen = 0;
            leaveVent(true);
        }
    } else {
        player.oxygen = Math.min(100, player.oxygen + 20 * dt);

        if (wantsInteract) {
            const i = vents.findIndex(v =>
                Math.hypot(v.x - player.x, v.y - player.y) < 60
            );

            if (i >= 0 && player.oxygen >= 25 && player.dizzy <= 0) {
                enterVent(i);
            } else if (i >= 0) {
                showBanner('Not enough air to hide yet!');
            }
        }

        const dx =
            (keys.has('arrowright') || keys.has('d') ? 1 : 0) -
            (keys.has('arrowleft') || keys.has('a') ? 1 : 0);

        const dy =
            (keys.has('arrowdown') || keys.has('s') ? 1 : 0) -
            (keys.has('arrowup') || keys.has('w') ? 1 : 0);

        const len = Math.hypot(dx, dy) || 1;

        if (dx || dy) player.angle = Math.atan2(dy, dx);

        const wantsSprint =
            keys.has('sprint') && (dx || dy) &&
            !player.tired && player.stamina > 0;

        if (wantsSprint) {
            player.stamina = Math.max(0, player.stamina - SPRINT.drain * dt);
            if (player.stamina <= 0) player.tired = true;
        } else {
            player.stamina = Math.min(100, player.stamina + SPRINT.regen * dt);
            if (player.tired && player.stamina >= SPRINT.recover) {
                player.tired = false;
            }
        }

        const speed = (player.dizzy > 0 ? 110 : wantsSprint ? SPRINT.speed : 200) * dt;

        const nx = player.x + dx / len * speed;
        const ny = player.y + dy / len * speed;

        if (!blocked(nx, player.y)) player.x = nx;
        if (!blocked(player.x, ny)) player.y = ny;
    }

    player.moving =
        !player.hidden &&
        Math.hypot(player.x - startX, player.y - startY) > 0.1;

    cupcakes.forEach(c => {
        if (!c.taken && Math.hypot(c.x - player.x, c.y - player.y) < 32) {
            c.taken = true;
            collected++;
            play('cupcake');

            status.textContent = 'Cupcake ' + collected + ' of ' + cupcakes.length + '.';

            if (collected === cupcakes.length) {
                escapeMode = true;
                releaseSpringtrap();
            } else if (GHOST_UNLOCKS.includes(collected)) {
                showBanner('You hear more footsteps…');
            }
        }
    });

    if (escapeMode && player.y > WH - 6) {
        screen = 'win';
        stopSound('bg');
        stopSound('chase');
        stopSound('spring');   // <-- cut Springtrap music
        play('win');
        status.textContent = 'You escaped the pizzeria!';
    }
}

function updateGhosts(dt) {
    chaseWarning = Math.max(0, chaseWarning - dt * 2);

    ghosts.forEach(g => {
        if (collected < g.needs) return;

        const dist = Math.hypot(player.x - g.x, player.y - g.y);
        const sight = 360;

        if (!player.hidden && dist < sight) {
            g.state = 'chase';
            g.tx = player.x;
            g.ty = player.y;
        } else if (g.state === 'chase') {
            g.state = 'search';
            g.timer = 5;
        }

        if (g.state === 'leave' && Math.hypot(g.tx - g.x, g.ty - g.y) < 20) {
            g.state = 'patrol';
        }

        if (g.state === 'search') {
            g.timer -= dt;
            if (g.timer <= 0) g.state = 'patrol';
        }

        if (g.state === 'patrol' &&
            (Math.hypot(g.tx - g.x, g.ty - g.y) < 20 || g.timer <= 0)) {
            g.tx = 80 + Math.random() * (WW - 160);
            g.ty = 80 + Math.random() * (WH - 160);
            g.timer = 8;
        }

        if (g.state === 'patrol') g.timer -= dt;

        const speed =
            g.state === 'chase' ? CHASE_SPEED :
            g.state === 'search' ? 70 :
            g.state === 'leave' ? 130 : 85;

        const d = Math.hypot(g.tx - g.x, g.ty - g.y);

        if (d > 6) {
            g.x += (g.tx - g.x) / d * speed * dt;
            g.y += (g.ty - g.y) / d * speed * dt;
        }

        if (g.state === 'chase') {
            chaseWarning = Math.min(1, chaseWarning + dt * 4);
        }

        if (!player.hidden && dist < 34) {
            screen = 'gameover';
            stopSound('bg');
            stopSound('chase');
            stopSound('spring');   // <-- added
            play('scare');
            status.textContent = 'The ghosts caught you.';
        }
    });

    const anyGhostChasing =
        !player.hidden && ghosts.some(g => g.state === 'chase');

    if (anyGhostChasing && !chaseMusicPlaying) {
        if (settings.sound && sounds.chase) {
            sounds.chase.currentTime = 0;
            sounds.chase.play().catch(() => {});
            chaseMusicPlaying = true;
        }
    }
    else if (!anyGhostChasing && chaseMusicPlaying) {
        stopSound('chase');
    }
}

const SPRING_SIZE = 36, PATH_SIZE = 46, GRID = 24;
const GW = Math.ceil(WW / GRID), GH = Math.ceil(WH / GRID);

const walkable = new Uint8Array(GW * GH);
const field = new Int16Array(GW * GH);
const queue = new Int32Array(GW * GH);

const NEIGHBORS = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1]
];

function springBlocked(x, y, size = SPRING_SIZE) {
    const h = size / 2;

    const hit = w =>
        x - h < w.x + w.width &&
        x + h > w.x &&
        y - h < w.y + w.height &&
        y + h > w.y;

    return walls.some(hit) || hit(exitDoor);
}

function buildGrid() {
    for (let gy = 0; gy < GH; gy++) {
        for (let gx = 0; gx < GW; gx++) {
            walkable[gy * GW + gx] =
                springBlocked(gx * GRID + GRID / 2, gy * GRID + GRID / 2, PATH_SIZE) ? 0 : 1;
        }
    }
}

function cellOf(x, y) {
    return Math.max(0, Math.min(GH - 1, Math.floor(y / GRID))) * GW +
        Math.max(0, Math.min(GW - 1, Math.floor(x / GRID)));
}

function cellCenter(c) {
    return [
        (c % GW) * GRID + GRID / 2,
        Math.floor(c / GW) * GRID + GRID / 2
    ];
}

function nearestWalkable(x, y) {
    const c0 = cellOf(x, y);
    if (walkable[c0]) return c0;

    const gx0 = c0 % GW;
    const gy0 = Math.floor(c0 / GW);

    let best = -1, bestD = 1e9;

    for (let dy = -8; dy <= 8; dy++) {
        for (let dx = -8; dx <= 8; dx++) {
            const gx = gx0 + dx, gy = gy0 + dy;

            if (gx < 0 || gy < 0 || gx >= GW || gy >= GH ||
                !walkable[gy * GW + gx]) continue;

            if (dx * dx + dy * dy < bestD) {
                bestD = dx * dx + dy * dy;
                best = gy * GW + gx;
            }
        }
    }

    return best;
}

function canStep(cx, cy, dx, dy) {
    const nx = cx + dx, ny = cy + dy;

    if (nx < 0 || ny < 0 || nx >= GW || ny >= GH ||
        !walkable[ny * GW + nx]) return false;

    return !(dx && dy) ||
        (walkable[cy * GW + nx] && walkable[ny * GW + cx]);
}

function computeField(goal) {
    field.fill(-1);

    let head = 0, tail = 0;
    field[goal] = 0;
    queue[tail++] = goal;

    while (head < tail) {
        const c = queue[head++];
        const cx = c % GW;
        const cy = (c - cx) / GW;

        for (const [dx, dy] of NEIGHBORS) {
            if (!canStep(cx, cy, dx, dy)) continue;

            const n = (cy + dy) * GW + cx + dx;

            if (field[n] < 0) {
                field[n] = field[c] + 1;
                queue[tail++] = n;
            }
        }
    }

    spring.goal = goal;
}

function lineClear(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10);

    for (let i = 1; i <= n; i++) {
        if (springBlocked(
            x0 + (x1 - x0) * i / n,
            y0 + (y1 - y0) * i / n
        )) return false;
    }

    return true;
}

function releaseSpringtrap() {
    const spots = [
        [320, 210], [960, 210], [1600, 210],
        [320, 630], [960, 630], [1600, 630],
        [320, 1050], [960, 1050], [1600, 1050]
    ];

    const score = p =>
        Math.abs(Math.hypot(p[0] - player.x, p[1] - player.y) - 650);

    spots.sort((a, b) => score(a) - score(b));

    const [sx, sy] = cellCenter(nearestWalkable(spots[0][0], spots[0][1]));

    Object.assign(spring, {
        x: sx,
        y: sy,
        tx: player.x,
        ty: player.y,
        active: true,
        facing: 1,
        moving: false,
        goal: -1
    });

    play('spring');
    showBanner('All cupcakes found! Springtrap breaks loose — RUN to the front door!');
}

function updateSpring(dt) {
    if (!spring.active) return;

    if (!player.hidden) {
        spring.tx = player.x;
        spring.ty = player.y;
    }

    const goal = nearestWalkable(spring.tx, spring.ty);

    if (goal >= 0 && goal !== spring.goal) computeField(goal);

    let aimX = spring.tx, aimY = spring.ty;

    const here = cellOf(spring.x, spring.y);
    const hx = here % GW, hy = (here - hx) / GW;

    const direct =
        Math.hypot(spring.tx - spring.x, spring.ty - spring.y) < 160 &&
        lineClear(spring.x, spring.y, spring.tx, spring.ty);

    if (!direct) {
        let best = here;
        let bestD = field[here] >= 0 ? field[here] : 1e9;

        for (const [dx, dy] of NEIGHBORS) {
            if (!canStep(hx, hy, dx, dy)) continue;

            const n = (hy + dy) * GW + hx + dx;

            if (field[n] >= 0 && field[n] < bestD) {
                bestD = field[n];
                best = n;
            }
        }

        if (best !== here) [aimX, aimY] = cellCenter(best);
    }

    const before = [spring.x, spring.y];
    const d = Math.hypot(aimX - spring.x, aimY - spring.y);

    if (d > 2) {
        const step = Math.min(d, CHASE_SPEED * dt);

        const mx = (aimX - spring.x) / d * step;
        const my = (aimY - spring.y) / d * step;

        if (!springBlocked(spring.x + mx, spring.y)) spring.x += mx;
        if (!springBlocked(spring.x, spring.y + my)) spring.y += my;

        if (Math.abs(mx) > 0.05) spring.facing = mx > 0 ? 1 : -1;
    }

    spring.moving =
        Math.hypot(spring.x - before[0], spring.y - before[1]) > 0.1;

    if (!player.hidden &&
        Math.hypot(player.x - spring.x, player.y - spring.y) < 360) {
        chaseWarning = Math.min(1, chaseWarning + dt * 4);
    }

    if (!player.hidden &&
        Math.abs(player.x - spring.x) < 34 &&
        Math.abs(player.y - spring.y) < 34) {
        screen = 'gameover';
        stopSound('bg');
        stopSound('chase');
        stopSound('spring');   // <-- added
        play('scare');
        status.textContent = 'Springtrap caught you.';
    }
}

/* ============ DRAWING THE WORLD ============ */

function roomName() {
    return ROOMS[
        Math.min(2, Math.max(0, Math.floor(player.y / CH)))
    ][
        Math.min(2, Math.max(0, Math.floor(player.x / CW)))
    ];
}

function drawWorld() {
    if (images.floor) {
        ctx.drawImage(images.floor, 0, 0, WW, WH);
    } else {
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                ctx.fillStyle = ROOM_COLORS[r][c];
                ctx.fillRect(c * CW, r * CH, CW, CH);
                text(ROOMS[r][c].toUpperCase(), c * CW + CW / 2, r * CH + CH / 2, 34, '#ffffff22');
            }
        }
    }

    ctx.fillStyle = '#1b1524';
    walls.forEach(w => ctx.fillRect(w.x, w.y, w.width, w.height));

    ctx.strokeStyle = '#6b5a85';
    ctx.lineWidth = 2;
    walls.forEach(w => ctx.strokeRect(w.x, w.y, w.width, w.height));

    if (!escapeMode) {
        sprite('exit', exitDoor.x, exitDoor.y, exitDoor.width, exitDoor.height,
            (x, y, w, h) => placeholderLabel('FRONT DOOR (LOCKED)', x, y, w, h, '#7a2020'));
    } else {
        text('EXIT ▼', 960, WH - 40, 30, '#7dff9a');
    }

    vents.forEach(drawVent);

    cupcakes.forEach(c => {
        if (!c.taken) drawCupcake(c.x, c.y + Math.sin(time * 3 + c.x) * 3);
    });

    ghosts.forEach(g => {
        if (collected >= g.needs) drawGhost(g);
    });

    if (spring.active) drawSpringtrap();

    if (!player.hidden) drawPlayer();
    else {
        ctx.globalAlpha = 0.6;
        text('hiding…', player.x, player.y - 34, 14);
        ctx.globalAlpha = 1;
    }
}

const darkLayer = document.createElement('canvas');
darkLayer.width = WIDTH;
darkLayer.height = HEIGHT;

const dctx = darkLayer.getContext('2d');

const FLASH = {
    range: 520,
    halfAngle: 0.42,
    ambient: 150,
    darkness: 0.82
};

function lightCone(sx, sy, range, half, alpha) {
    const g = dctx.createRadialGradient(0, 0, 0, 0, 0, range);

    g.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
    g.addColorStop(0.7, 'rgba(0,0,0,' + alpha * 0.6 + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');

    dctx.save();
    dctx.translate(sx, sy);
    dctx.rotate(player.angle);

    dctx.beginPath();
    dctx.moveTo(0, 0);
    dctx.arc(0, 0, range, -half, half);
    dctx.closePath();

    dctx.fillStyle = g;
    dctx.fill();
    dctx.restore();
}

function drawDarkness(camX, camY) {
    const sx = player.x - camX;
    const sy = player.y - camY;

    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, WIDTH, HEIGHT);

    dctx.fillStyle = 'rgba(5,3,10,' + FLASH.darkness + ')';
    dctx.fillRect(0, 0, WIDTH, HEIGHT);

    dctx.globalCompositeOperation = 'destination-out';

    const r = player.hidden ? 70 : FLASH.ambient;

    const glow = dctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    glow.addColorStop(0, 'rgba(0,0,0,0.9)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');

    dctx.fillStyle = glow;
    dctx.beginPath();
    dctx.arc(sx, sy, r, 0, 7);
    dctx.fill();

    if (!player.hidden) {
        lightCone(sx, sy, FLASH.range, FLASH.halfAngle, 0.55);
        lightCone(sx, sy, FLASH.range * 0.9, FLASH.halfAngle * 0.5, 0.75);
    }

    ctx.drawImage(darkLayer, 0, 0);

    if (chaseWarning > 0) {
        const v = ctx.createRadialGradient(640, 360, 300, 640, 360, 760);

        v.addColorStop(0, 'rgba(200,0,0,0)');
        v.addColorStop(1,
            'rgba(200,0,0,' +
            (0.5 * chaseWarning * (0.7 + 0.3 * Math.sin(time * 14))) + ')'
        );

        ctx.fillStyle = v;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
}

function drawHud(delta) {
    roundedBox(24, 22, 250, 58, '#1a1424dd');
    cupcakeIcon(52, 50);
    text(collected + ' / ' + cupcakes.length, 82, 52, 26, '#ffd7ec', 'left');

    roundedBox(24, 90, 250, 46, '#1a1424dd');
    text('AIR', 40, 113, 16, '#9ad4ff', 'left');

    ctx.fillStyle = '#2b3b4d';
    ctx.fillRect(90, 103, 165, 20);

    ctx.fillStyle = player.oxygen < 30 ? '#ff5a5a' : '#6cc6ff';
    ctx.fillRect(90, 103, 165 * player.oxygen / 100, 20);

    roundedBox(24, 146, 250, 46, '#1a1424dd');
    text('RUN', 40, 169, 16, '#ffd37a', 'left');

    ctx.fillStyle = '#4d422b';
    ctx.fillRect(90, 159, 165, 20);

    ctx.fillStyle = player.tired ? '#ff5a5a' : '#ffc94d';
    ctx.fillRect(90, 159, 165 * player.stamina / 100, 20);

    text(roomName(), 640, 40, 24, '#c9bde0');

    button('Back', 1100, 24, 150, 50, () => changeScreen('menu'));

    if (settings.hints && !banner) {
        text(
            escapeMode
                ? 'Reach the front door at the bottom of the map!'
                : player.hidden
                    ? 'Press E to leave the vent — air is running out!'
                    : 'Collect all cupcakes · E: hide in a vent · Left Shift: sprint',
            640, 690, 18, '#cfc5e0'
        );
    }

    if (banner) {
        bannerTimer -= delta;
        text(banner, 640, 100, 28, '#ffe08a');
        if (bannerTimer <= 0) banner = '';
    }
}

function cupcakeIcon(x, y) {
    drawCupcake(x, y);
}

/* ============ SCREENS ============ */

function drawMenu() {
    if (images.menu) {
        ctx.drawImage(images.menu, 0, 0, WIDTH, HEIGHT);
    } else {
        ctx.fillStyle = '#14101c';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        text('[ menu.png placeholder — assets/background/menu.png ]', 640, 690, 14, '#6b5a85');
    }

    ctx.save();
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 12;
    ctx.font = 'bold 104px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e8b4c8';
    ctx.fillText('CUPCAKE NIGHT', 640, 190);
    ctx.restore();

    text('Find every cupcake. Don’t let them find you.', 640, 235, 24, '#c9bde0');

    button('Play', 475, 330, 330, 68, startGame, true);
    button('Settings', 510, 418, 260, 55, () => changeScreen('settings'));
}

function drawSettings() {
    ctx.fillStyle = '#14101c';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    roundedBox(380, 160, 520, 430, '#1d1729', '#6b5a85', 24);
    text('Settings', 640, 218, 36);

    text('Sound', 420, 325, 22, '#e8dcc4', 'left');

    button(
        settings.sound ? 'On' : 'Off',
        745, 299, 104, 48,
        () => {
            settings.sound = !settings.sound;
            if (!settings.sound) {
                stopSound('bg');
                stopSound('chase');
                stopSound('spring');
            }
        }
    );

    text('Show control hints', 420, 400, 22, '#e8dcc4', 'left');

    button(
        settings.hints ? 'On' : 'Off',
        745, 374, 104, 48,
        () => {
            settings.hints = !settings.hints;
        }
    );

    button('Back', 535, 482, 210, 56, () => changeScreen('menu'));
}

function drawEndOverlay(title, sub, color) {
    ctx.fillStyle = '#000000b0';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    roundedBox(390, 200, 500, 300, '#1d1729', color, 24);

    text(title, 640, 265, 42, color);
    text(sub, 640, 320, 20, '#c9bde0');

    button('Play again', 520, 370, 240, 60, startGame, true);
    button('Menu', 540, 440, 200, 44, () => changeScreen('menu'));
}

function drawPlay(delta) {
    if (screen === 'play') {
        updatePlayer(delta);
        if (screen === 'play') updateGhosts(delta);
        if (screen === 'play') updateSpring(delta);
    }

    const camX = Math.max(0, Math.min(WW - WIDTH, player.x - WIDTH / 2));
    const camY = Math.max(0, Math.min(WH + 40 - HEIGHT, player.y - HEIGHT / 2));

    ctx.save();
    ctx.translate(-camX, -camY);
    drawWorld();
    ctx.restore();

    drawDarkness(camX, camY);

    if (screen === 'play') drawHud(delta);

    if (screen === 'gameover') {
        drawEndOverlay('They caught you…', 'Cupcakes found: ' + collected + ' / ' + cupcakes.length, '#e45a5a');
    }

    if (screen === 'win') {
        drawEndOverlay('You escaped!', 'Fresh air, and a belly full of cupcakes.', '#7dff9a');
    }
}

function animate(timestamp) {
    const delta = Math.min((timestamp - previousTime) / 1000 || 0, 0.033);

    previousTime = timestamp;
    time += delta;

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    buttons = [];

    if (screen === 'menu') drawMenu();
    else if (screen === 'settings') drawSettings();
    else drawPlay(delta);

    canvas.style.cursor =
        buttons.some(box => hitTest(box, pointer)) ? 'pointer' : 'default';

    requestAnimationFrame(animate);
}

/* ============ INPUT ============ */

function pointerPosition(event) {
    const box = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - box.left) * WIDTH / box.width,
        y: (event.clientY - box.top) * HEIGHT / box.height
    };
}

canvas.addEventListener('pointermove', e => {
    pointer = pointerPosition(e);
});

canvas.addEventListener('pointerleave', () => {
    pointer = { x: -1, y: -1 };
});

canvas.addEventListener('click', e => {
    const p = pointerPosition(e);
    const b = buttons.find(box => hitTest(box, p));
    if (b) b.action();
});

canvas.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();

    if (k === 'escape') {
        stopSound('chase');
        changeScreen('menu');
        return;
    }

    if (screen !== 'play') return;

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'e', ' '].includes(k)) {
        e.preventDefault();
    }

    if (k === 'e' && !e.repeat) interact = true;
    if (e.code === 'ShiftLeft') keys.add('sprint');

    keys.add(k);
});

window.addEventListener('keyup', e => {
    keys.delete(e.key.toLowerCase());
    if (e.code === 'ShiftLeft') keys.delete('sprint');
});

canvas.addEventListener('blur', () => keys.clear());
window.addEventListener('blur', () => keys.clear());

document.getElementById('accessible-play').addEventListener('click', startGame);
document.getElementById('accessible-settings').addEventListener('click', () => changeScreen('settings'));
document.getElementById('accessible-back').addEventListener('click', () => changeScreen('menu'));


loadSounds();
buildGrid();

Promise.all(
    Object.entries(IMAGE_FILES).map(([name, path]) => loadImage(name, path))
).then(() => {
    prepareSpringtrap();
    preparePlayerFrames();

    loadingMessage.hidden = true;
    status.textContent = 'Cupcake Night ready. Choose Play or Settings.';

    requestAnimationFrame(animate);
});

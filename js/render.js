// Pseudo-3D canvas renderer: a road seen from behind and above the army.
import { ROAD, CAM_BACK, opText, isGood } from './level.js';

const BLUE = { body: '#3f7dff', dark: '#1f4fc4', head: '#a9c8ff' };
const RED = { body: '#e8473c', dark: '#9e2219', head: '#ffb3aa' };
const CAM_H = 8;      // camera height
const FAR = 110;      // draw distance

export class Renderer {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.W = this.c.clientWidth;
    this.H = this.c.clientHeight;
    this.c.width = Math.round(this.W * this.dpr);
    this.c.height = Math.round(this.H * this.dpr);
    // Road fills ~85% of the width at the army's depth; the army sits at 70% height.
    this.F = Math.min((this.W * 0.425 * CAM_BACK) / ROAD, this.H * 0.55);
    this.horizon = this.H * 0.7 - (this.F * CAM_H) / CAM_BACK;
  }

  proj(x, y, z) {
    const dz = z - this.camZ;
    if (dz < 0.4) return null;
    const s = this.F / dz;
    return { x: this.W / 2 + (x - this.camX) * s, y: this.horizon + (CAM_H - y) * s, s };
  }

  quad(pts, fill) {
    const p = pts.map(([x, y, z]) => this.proj(x, y, z));
    if (p.some((q) => !q)) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  draw(g) {
    const { ctx, W, H } = this;
    this.camZ = g.camZ;
    this.camX = g.x * 0.3;
    const shake = g.shake > 0 ? g.shake * 10 : 0;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, this.horizon));
    sky.addColorStop(0, '#7cc3ff');
    sky.addColorStop(1, '#d6efff');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, this.horizon + 20);
    const sea = ctx.createLinearGradient(0, this.horizon, 0, H);
    sea.addColorStop(0, '#5aa7e0');
    sea.addColorStop(1, '#1f5f9e');
    ctx.fillStyle = sea;
    ctx.fillRect(-20, this.horizon, W + 40, H - this.horizon + 20);

    this.drawRoad(g);

    const list = [];
    const near = this.camZ + 0.5, far = this.camZ + FAR;
    const visible = (z) => z > near && z < far;
    for (const it of g.level.items) {
      if (!visible(it.z)) continue;
      if (it.kind === 'gate') list.push({ z: it.z, f: () => this.drawGate(it) });
      else if (it.kind === 'saw') list.push({ z: it.z, f: () => this.drawSaw(it, g.time) });
      else if (it.kind === 'enemy' && it.count > 0) {
        for (const s of it.vis) list.push({ z: s.z, f: () => this.soldier(s.x, s.z, RED, s.bob) });
        list.push({ z: it.z - 3, f: () => this.label(0, 1.7, it.z + 1, Math.ceil(it.count), RED.dark) });
      }
    }
    if (visible(g.level.bossZ) && g.boss.hp > 0) list.push({ z: g.level.bossZ, f: () => this.drawBoss(g) });
    for (const s of g.vis) list.push({ z: s.z, f: () => this.soldier(s.x, s.z, BLUE, s.bob) });
    for (const p of g.particles) list.push({ z: p.z, f: () => this.particle(p) });
    list.sort((a, b) => b.z - a.z);
    for (const d of list) d.f();

    if (g.count > 0) this.label(g.x, 1.9, g.z, Math.ceil(g.count), BLUE.dark);
    for (const t of g.floaters) this.floater(t);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  drawRoad(g) {
    const n = this.camZ + 0.5, f = this.camZ + FAR;
    this.quad([[-ROAD - 0.5, -0.3, n], [ROAD + 0.5, -0.3, n], [ROAD + 0.5, -0.3, f], [-ROAD - 0.5, -0.3, f]], '#6d7480');
    this.quad([[-ROAD, 0, n], [ROAD, 0, n], [ROAD, 0, f], [-ROAD, 0, f]], '#a9aeb6');
    for (const side of [-1, 1]) {
      const a = side * ROAD, b = side * (ROAD + 0.35);
      this.quad([[a, 0, n], [b, 0, n], [b, 0, f], [a, 0, f]], '#e9ecef');
      this.quad([[b, 0, n], [b, -0.3, n], [b, -0.3, f], [b, 0, f]], '#5c626c');
    }
    const start = Math.floor(this.camZ / 5) * 5;
    for (let z = start; z < f; z += 5) {
      if (z + 2.5 < n) continue;
      this.quad([[-0.07, 0, Math.max(z, n)], [0.07, 0, Math.max(z, n)], [0.07, 0, z + 2.5], [-0.07, 0, z + 2.5]], 'rgba(255,255,255,0.75)');
    }
    // finish line
    const L = g.level.length;
    if (L > n && L < f) {
      const cells = 8, w = (ROAD * 2) / cells;
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < cells; i++) {
          const x = -ROAD + i * w, z = L + row * w * 0.6;
          this.quad([[x, 0.01, z], [x + w, 0.01, z], [x + w, 0.01, z + w * 0.6], [x, 0.01, z + w * 0.6]], (i + row) % 2 ? '#222' : '#fff');
        }
      }
    }
  }

  soldier(x, z, pal, bob = 0, scale = 1) {
    const g = this.proj(x, 0, z);
    if (!g) return;
    const ctx = this.ctx;
    const s = g.s * scale, r = 0.19 * s;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, r * 1.1, r * 0.4, 0, 0, 6.283);
    ctx.fill();
    const by = g.y - (0.4 + bob) * s;
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.ellipse(g.x, by + r * 0.15, r * 0.9, r * 1.15, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.ellipse(g.x - r * 0.12, by, r * 0.72, r * 1.0, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = pal.head;
    ctx.beginPath();
    ctx.arc(g.x, g.y - (0.68 + bob) * s, r * 0.55, 0, 6.283);
    ctx.fill();
  }

  label(x, y, z, text, color) {
    const p = this.proj(x, y, z);
    if (!p) return;
    const ctx = this.ctx;
    const size = Math.max(13, Math.min(26, p.s * 0.45));
    ctx.font = `800 ${size}px -apple-system, system-ui, sans-serif`;
    const w = ctx.measureText(String(text)).width + size * 0.8, h = size * 1.35;
    ctx.fillStyle = color;
    roundRect(ctx, p.x - w / 2, p.y - h / 2, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(text), p.x, p.y + 1);
  }

  drawGate(it) {
    const ctx = this.ctx;
    for (const [gate, x0, x1] of [[it.left, -ROAD + 0.05, -0.05], [it.right, 0.05, ROAD - 0.05]]) {
      const a = this.proj(x0, 2.6, it.z), b = this.proj(x1, 0, it.z);
      if (!a || !b) continue;
      const good = isGood(gate);
      ctx.fillStyle = good ? 'rgba(60,150,255,0.45)' : 'rgba(255,70,60,0.45)';
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.lineWidth = Math.max(2, a.s * 0.08);
      ctx.strokeStyle = good ? '#bfe0ff' : '#ffc2bc';
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      const size = Math.max(10, a.s * 0.9);
      ctx.font = `900 ${size}px -apple-system, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = size * 0.12;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      ctx.strokeText(opText(gate), cx, cy);
      ctx.fillStyle = '#fff';
      ctx.fillText(opText(gate), cx, cy);
    }
  }

  drawSaw(it, t) {
    this.quad([[-ROAD, 0.02, it.z - 0.12], [ROAD, 0.02, it.z - 0.12], [ROAD, 0.02, it.z + 0.12], [-ROAD, 0.02, it.z + 0.12]], '#4b4f57');
    const p = this.proj(it.x, 0.55, it.z);
    if (!p) return;
    const ctx = this.ctx;
    const R = 0.6 * p.s, teeth = 12, rot = t * 12;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = rot + (i * Math.PI) / teeth, rr = i % 2 ? R * 0.78 : R;
      ctx.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#cfd4dc';
    ctx.fill();
    ctx.strokeStyle = '#6b717b';
    ctx.lineWidth = Math.max(1, R * 0.08);
    ctx.stroke();
    ctx.fillStyle = '#e8473c';
    ctx.beginPath();
    ctx.arc(p.x, p.y, R * 0.22, 0, 6.283);
    ctx.fill();
  }

  drawBoss(g) {
    const b = g.boss, z = g.level.bossZ;
    const base = this.proj(0, 0, z);
    if (!base) return;
    const ctx = this.ctx;
    const S = 3.4, s = base.s * S, r = 0.19 * s;
    const lift = Math.sin(b.slam * Math.PI) * 0.12; // hop while slamming
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, r * 1.3, r * 0.45, 0, 0, 6.283);
    ctx.fill();
    const by = base.y - (0.45 + lift) * s;
    // arms: raised during the first half of a slam, smashing down in the second
    const armUp = b.slam < 0.5 ? b.slam * 2 : (1 - b.slam) * 2;
    ctx.strokeStyle = RED.dark;
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.45;
    for (const side of [-1, 1]) {
      const ang = side * (0.5 + armUp * 1.9);
      ctx.beginPath();
      ctx.moveTo(base.x + side * r * 0.6, by - r * 0.5);
      ctx.lineTo(base.x + side * r * 0.6 + Math.sin(ang) * r * 1.4, by - r * 0.5 + Math.cos(ang) * r * 1.4);
      ctx.stroke();
    }
    ctx.fillStyle = RED.dark;
    ctx.beginPath();
    ctx.ellipse(base.x, by + r * 0.15, r * 0.95, r * 1.2, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = b.flash > 0 ? '#ff8f85' : RED.body;
    ctx.beginPath();
    ctx.ellipse(base.x - r * 0.1, by, r * 0.78, r * 1.05, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = RED.head;
    ctx.beginPath();
    ctx.arc(base.x, base.y - (0.72 + lift) * s, r * 0.58, 0, 6.283);
    ctx.fill();
    // health bar with number
    const top = this.proj(0, 4.4, z);
    const w = 2.8 * top.s, h = Math.max(8, 0.32 * top.s);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(top.x - w / 2, top.y, w, h);
    ctx.fillStyle = '#ff4b3e';
    ctx.fillRect(top.x - w / 2, top.y, (w * Math.max(0, b.hp)) / b.maxHp, h);
    const size = Math.max(14, 0.7 * top.s);
    ctx.font = `900 ${size}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = size * 0.14;
    ctx.strokeStyle = '#000';
    ctx.strokeText(Math.ceil(b.hp), top.x, top.y + h / 2);
    ctx.fillStyle = '#fff';
    ctx.fillText(Math.ceil(b.hp), top.x, top.y + h / 2);
  }

  particle(p) {
    const q = this.proj(p.x, p.y, p.z);
    if (!q) return;
    this.ctx.globalAlpha = Math.max(0, p.life);
    this.ctx.fillStyle = p.color;
    this.ctx.fillRect(q.x - 0.06 * q.s, q.y - 0.06 * q.s, 0.12 * q.s, 0.12 * q.s);
    this.ctx.globalAlpha = 1;
  }

  floater(t) {
    const q = this.proj(t.x, 2.2 + t.age * 2, t.z);
    if (!q) return;
    const ctx = this.ctx;
    ctx.globalAlpha = Math.max(0, 1 - t.age);
    const size = Math.max(18, Math.min(40, q.s * 0.8));
    ctx.font = `900 ${size}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = size * 0.12;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeText(t.text, q.x, q.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, q.x, q.y);
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}


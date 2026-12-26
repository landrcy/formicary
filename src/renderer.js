// FORMICARY — Storybook Gouache & Botanical Cross-Section Renderer

import { COLS, ROWS, SURFACE_Y, CELL } from './sim.js';

const SOIL_SHADES = [
  ['#754f37', '#6a4630', '#7f573d', '#613f2b'], // Loam topsoil
  ['#88543d', '#7b4a34', '#945e45', '#6e412e'], // Terracotta clay
];

export class FormicaryRenderer {
  constructor() {
    this.time = 0;
  }

  render(ctx, sim, width, height, showPheromones, hoverCell, brushRadius) {
    this.time += 0.016;
    const cw = width / COLS;
    const ch = height / ROWS;

    ctx.save();

    // 1. Sunlit Botanical Sky Gradient (shifts warmly across day/afternoon/rain)
    const skyH = (SURFACE_Y + 5) * ch;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, skyH);
    if (sim.raining) {
      skyGrad.addColorStop(0, '#9eb4ad');
      skyGrad.addColorStop(1, '#c5d3c7');
    } else {
      const dusk = Math.max(0, Math.sin(sim.dayTime * Math.PI * 2 - Math.PI * 0.5) * -0.4);
      skyGrad.addColorStop(0, dusk > 0.1 ? '#d4b89c' : '#c6dcc6');
      skyGrad.addColorStop(1, dusk > 0.1 ? '#eed8bc' : '#ebf1df');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, skyH);

    // Subtle sunlit meadow sun disc
    if (!sim.raining) {
      const sunX = width * (0.14 + sim.dayTime * 0.72);
      const sunY = (SURFACE_Y + 1) * ch * (0.45 - Math.sin(sim.dayTime * Math.PI) * 0.25);
      ctx.fillStyle = 'rgba(246, 212, 128, 0.55)';
      ctx.beginPath();
      ctx.arc(sunX, sunY, Math.max(14, ch * 2.1), 0, Math.PI * 2);
      ctx.fill();
    }

    // Precompute natural rolling meadow contour so sky cleanly meets grass with no seam
    const naturalSurf = new Int16Array(COLS);
    for (let x = 0; x < COLS; x++) {
      naturalSurf[x] = SURFACE_Y + Math.round(Math.sin(x * 0.08) * 1.4 + Math.cos(x * 0.17) * 0.8);
    }

    // 2. Render Soil Strata, Tunnels, Rocks, Buried Amber, Truffles & Rainwater
    for (let y = 0; y < ROWS; y++) {
      const rowOff = y * COLS;
      const py = Math.floor(y * ch);
      const ph = Math.ceil(ch + 0.5);
      for (let x = 0; x < COLS; x++) {
        const i = rowOff + x;
        const c = sim.grid[i];
        const px = Math.floor(x * cw);
        const pw = Math.ceil(cw + 0.5);

        if (c === CELL.AIR) {
          if (y >= naturalSurf[x]) {
            ctx.fillStyle = (sim.shade[i] & 1) === 0 ? '#2c1b14' : '#332018';
            ctx.fillRect(px, py, pw, ph);
          }
          continue;
        }

        const sh = sim.shade[i] & 3;
        if (c === CELL.SOIL) {
          ctx.fillStyle = SOIL_SHADES[0][sh];
          ctx.fillRect(px, py, pw, ph);
          // Lush mossy sage grass crust on top surface row!
          if (y > 0 && sim.grid[i - COLS] === CELL.AIR && y <= SURFACE_Y + 2) {
            ctx.fillStyle = sh % 2 === 0 ? '#6e9468' : '#84a977';
            ctx.fillRect(px, py, pw, Math.ceil(ch * 0.55));
          }
        } else if (c === CELL.CLAY) {
          ctx.fillStyle = SOIL_SHADES[1][sh];
          ctx.fillRect(px, py, pw, ph);
        } else if (c === CELL.ROCK) {
          ctx.fillStyle = sh % 2 === 0 ? '#8c8379' : '#797067';
          ctx.fillRect(px, py, pw, ph);
        } else if (c === CELL.AMBER) {
          ctx.fillStyle = sh % 2 === 0 ? '#e6ac44' : '#f2c567';
          ctx.fillRect(px, py, pw, ph);
        } else if (c === CELL.TRUFFLE) {
          ctx.fillStyle = sh % 2 === 0 ? '#8cb88a' : '#a8cf9e';
          ctx.fillRect(px, py, pw, ph);
        } else if (c === CELL.WATER) {
          ctx.fillStyle = '#6ba6b8';
          ctx.fillRect(px, py, pw, ph);
        }
      }
    }

    // 3. Swaying Meadow Grass Blades & Tiny Wildflowers along Surface
    ctx.strokeStyle = '#60855b';
    ctx.lineWidth = Math.max(1.2, cw * 0.16);
    for (let x = 2; x < COLS - 2; x += 2) {
      const sy = sim.surfaceYAt(x);
      if (sim.grid[sy * COLS + x] === CELL.AIR) continue;
      const bx = (x + 0.5) * cw;
      const by = sy * ch;
      const sway = Math.sin(this.time * 2.2 + x * 0.5) * (sim.raining ? 3.5 : 1.5);
      ctx.beginPath();
      ctx.moveTo(bx, by + 1);
      ctx.quadraticCurveTo(bx + sway * 0.5, by - ch * 1.1, bx + sway, by - ch * (1.2 + (x % 3) * 0.35));
      ctx.stroke();

      if (x % 14 === 4) {
        ctx.fillStyle = x % 28 === 4 ? '#d96b52' : '#f3cf72';
        ctx.beginPath();
        ctx.arc(bx + sway, by - ch * 1.8, Math.max(2, cw * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Pheromone Trail Overlay (subtle ambient or vivid when Pheromone Lens is ON!)
    for (let y = SURFACE_Y - 2; y < ROWS; y++) {
      const rowOff = y * COLS;
      for (let x = 0; x < COLS; x++) {
        const i = rowOff + x;
        const fp = sim.foodPher[i];
        const ap = sim.alarmPher[i];
        const hp = sim.homePher[i];
        if (!showPheromones && fp < 0.22 && ap < 0.2) continue;

        const px = x * cw;
        const py = y * ch;
        if (showPheromones && hp > 0.08) {
          ctx.fillStyle = `rgba(116, 178, 186, ${Math.min(0.45, hp * 0.35)})`;
          ctx.fillRect(px, py, cw + 0.5, ch + 0.5);
        }
        if (fp > 0.08) {
          const mul = showPheromones ? 0.58 : 0.22;
          ctx.fillStyle = `rgba(244, 198, 92, ${Math.min(0.7, fp * mul)})`;
          ctx.fillRect(px, py, cw + 0.5, ch + 0.5);
        }
        if (ap > 0.08) {
          const mul = showPheromones ? 0.62 : 0.3;
          ctx.fillStyle = `rgba(222, 82, 68, ${Math.min(0.75, ap * mul)})`;
          ctx.fillRect(px, py, cw + 0.5, ch + 0.5);
        }
      }
    }

    // 5. Specialized Underground Chambers (Fungus Gardens, Nurseries, Granaries)
    for (const chb of sim.chambers) {
      const cx = chb.x * cw;
      const cy = chb.y * ch;
      const rad = chb.r * cw;
      ctx.save();
      if (chb.type === 'fungus') {
        // Pale sage coral-like leafcutter fungus sponge
        ctx.fillStyle = 'rgba(156, 196, 155, 0.25)';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + Math.sin(chb.pulse) * 0.08;
          const bx = cx + Math.cos(a) * rad * 0.42;
          const by = cy + Math.sin(a) * rad * 0.36;
          ctx.fillStyle = k % 2 === 0 ? '#9cc49b' : '#b7dbb2';
          ctx.beginPath();
          ctx.arc(bx, by, rad * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (chb.type === 'nursery') {
        // Warm cream larvae eggs tucked in chamber
        ctx.fillStyle = 'rgba(244, 227, 190, 0.16)';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f5e7c4';
        for (let k = 0; k < 6; k++) {
          const ex = cx + Math.cos(k * 1.1) * rad * 0.38;
          const ey = cy + Math.sin(k * 1.3) * rad * 0.28 + Math.sin(chb.pulse + k) * 1.2;
          ctx.beginPath();
          ctx.ellipse(ex, ey, cw * 0.7, ch * 0.45, k * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (chb.type === 'granary') {
        // Golden amber honey droplets
        ctx.fillStyle = 'rgba(230, 178, 82, 0.2)';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 5; k++) {
          const gx = cx + (k - 2) * cw * 1.2;
          const gy = cy + ((k % 2) - 0.5) * ch * 1.1;
          ctx.fillStyle = '#e8b34c';
          ctx.beginPath();
          ctx.arc(gx, gy, cw * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 6. Surface Food Nodes (Crimson Berries & Fresh Meadow Leaves)
    for (const f of sim.foodNodes) {
      const fx = f.x * cw;
      const fy = f.y * ch;
      const ratio = Math.max(0.35, f.amount / f.maxAmount);
      ctx.save();
      if (f.kind === 'berry') {
        ctx.fillStyle = '#c84b3c';
        ctx.beginPath();
        ctx.arc(fx, fy, cw * 1.35 * ratio, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f29a86';
        ctx.beginPath();
        ctx.arc(fx - cw * 0.35, fy - ch * 0.35, cw * 0.35 * ratio, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#73a368';
        ctx.beginPath();
        ctx.ellipse(fx, fy, cw * 1.7 * ratio, ch * 0.85 * ratio, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4e7346';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx - cw * 1.2 * ratio, fy + ch * 0.2);
        ctx.lineTo(fx + cw * 1.2 * ratio, fy - ch * 0.2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. The Colony Queen (Large Warm Terracotta & Gold Monarch in Royal Chamber)
    {
      const qx = sim.queen.x * cw;
      const qy = sim.queen.y * ch;
      ctx.save();
      ctx.translate(qx, qy);
      ctx.fillStyle = 'rgba(232, 179, 76, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, cw * 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Abdomen, thorax, head
      ctx.fillStyle = '#b95335';
      ctx.beginPath();
      ctx.ellipse(-cw * 1.4, 0, cw * 1.5, ch * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8b34c';
      ctx.fillRect(-cw * 1.9, -ch * 0.8, cw * 0.45, ch * 1.6);
      ctx.fillStyle = '#993e26';
      ctx.beginPath();
      ctx.ellipse(cw * 0.3, 0, cw * 0.85, ch * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cw * 1.35, 0, cw * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Every Individual Ant Agent (Segmented 3-Part Anatomy + Carried Morsel)
    for (const a of sim.ants) {
      const ax = a.x * cw;
      const ay = a.y * ch;
      const sc = a.caste === 'soldier' ? 1.38 : 1.0;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a.angle);

      const bodyCol = a.caste === 'soldier' ? '#c94332' : '#d67449';
      const headCol = a.caste === 'soldier' ? '#8c261b' : '#9c4628';

      // Gaster, thorax, head
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(-cw * 0.55 * sc, 0, cw * 0.48 * sc, ch * 0.34 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = headCol;
      ctx.beginPath();
      ctx.arc(0, 0, cw * 0.32 * sc, 0, Math.PI * 2);
      ctx.arc(cw * 0.48 * sc, 0, cw * 0.34 * sc, 0, Math.PI * 2);
      ctx.fill();

      // Carried morsel held in mandibles!
      if (a.carrying) {
        ctx.fillStyle = a.carrying === 'amber' ? '#f2c567' : a.carrying === 'berry' ? '#d95343' : '#8abf7a';
        ctx.beginPath();
        ctx.arc(cw * 0.95, 0, cw * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 9. Surface Centipede Predators
    for (const pr of sim.predators) {
      const px = pr.x * cw;
      const py = pr.y * ch;
      const dir = Math.sign(pr.vx) || 1;
      ctx.save();
      for (let seg = 0; seg < 6; seg++) {
        const sx = px - dir * seg * cw * 1.1;
        const sy = py + Math.sin(this.time * 12 + seg) * 1.8;
        ctx.fillStyle = seg === 0 ? '#5c2328' : seg % 2 === 0 ? '#8c3138' : '#b5493a';
        ctx.beginPath();
        ctx.arc(sx, sy, cw * (seg === 0 ? 0.85 : 0.68), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 10. Falling Rain Streaks
    if (sim.raindrops.length) {
      ctx.strokeStyle = 'rgba(98, 152, 168, 0.55)';
      ctx.lineWidth = 1.3;
      for (const r of sim.raindrops) {
        ctx.beginPath();
        ctx.moveTo(r.x * cw, r.y * ch);
        ctx.lineTo(r.x * cw - 2, r.y * ch + 9);
        ctx.stroke();
      }
    }

    // 11. Interactive Brush Cursor Ring
    if (hoverCell) {
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 232, 198, 0.88)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc((hoverCell.x + 0.5) * cw, (hoverCell.y + 0.5) * ch, Math.max(8, brushRadius * cw), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}

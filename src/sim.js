// FORMICARY — 2D Cross-Section Ant Colony Pheromone Ecology & Terrarium Simulator
// Dual-pheromone ACO stigmergy (Home, Food, Alarm), excavatable soil strata,
// Atta leafcutter fungus gardens, brood nurseries, rainstorms, and predator defense.

export const COLS = 120;
export const ROWS = 74;
export const SURFACE_Y = 14; // rows 0..13 are sunlit meadow sky!

export const CELL = {
  AIR: 0,
  SOIL: 1,
  CLAY: 2,
  ROCK: 3,
  AMBER: 4, // Buried golden nectar pocket!
  TRUFFLE: 5, // Buried rich fungal root!
  WATER: 6, // Seeping rain droplet
};

export const CHAMBER_TYPES = {
  FUNGUS: { id: 'fungus', name: 'Fungus Garden', cost: 22, color: '#9cc49b', desc: 'Cultivates leaves into steady passive nectar (+1 food / 4s).' },
  NURSERY: { id: 'nursery', name: 'Brood Nursery', cost: 18, color: '#f4e3be', desc: 'Warms queen eggs, accelerating automatic hatching.' },
  GRANARY: { id: 'granary', name: 'Amber Granary', cost: 20, color: '#e6b252', desc: 'Expands colony population capacity (+16 max ants).' },
};

export const MILESTONES = [
  { id: 'm1', title: 'First Harvest', check: (s) => s.totalHarvested >= 15, reward: '+12 Food', apply: (s) => { s.food += 12; } },
  { id: 'm2', title: 'Symbiotic Roots', check: (s) => s.chambers.some((c) => c.type === 'fungus'), reward: '+4 Workers', apply: (s) => { for (let i = 0; i < 4; i++) s.spawnAnt('worker'); } },
  { id: 'm3', title: 'Buried Treasure', check: (s) => s.amberMined >= 10, reward: '+2 Soldiers', apply: (s) => { s.spawnAnt('soldier'); s.spawnAnt('soldier'); } },
  { id: 'm4', title: 'Thriving Colony', check: (s) => s.ants.length >= 36, reward: '+25 Food', apply: (s) => { s.food += 25; } },
  { id: 'm5', title: 'The Great Formicary', check: (s) => s.ants.length >= 55 && s.chambers.length >= 3, reward: 'Colony Mastery!', apply: () => {} },
];

export class FormicarySim {
  constructor(audio, callbacks = {}) {
    this.audio = audio;
    this.cb = callbacks;

    this.grid = new Uint8Array(COLS * ROWS);
    this.shade = new Uint8Array(COLS * ROWS);
    this.homePher = new Float32Array(COLS * ROWS);
    this.foodPher = new Float32Array(COLS * ROWS);
    this.alarmPher = new Float32Array(COLS * ROWS);

    this.queen = { x: COLS * 0.5, y: 31 };
    this.ants = [];
    this.foodNodes = []; // surface berries & leaves: { x, y, amount, kind }
    this.chambers = []; // { x, y, r, type, progress }
    this.predators = []; // { x, y, vx, hp, maxHp, kind }
    this.raindrops = []; // sky rain visual

    this.food = 34;
    this.totalHarvested = 0;
    this.amberMined = 0;
    this.predatorsDefeated = 0;
    this.dayTime = 0.15; // 0..1 day cycle
    this.dayCount = 1;
    this.raining = false;
    this.rainTimer = 0;
    this.elapsed = 0;
    this.hatchTimer = 0;
    this.fungusTimer = 0;
    this.feastCooldown = 0;
    this.completedMilestones = new Set();

    this.resetWorld();
  }

  idx(x, y) {
    return y * COLS + x;
  }

  inBounds(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  isSolid(x, y) {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (!this.inBounds(cx, cy)) return true;
    const c = this.grid[cy * COLS + cx];
    return c === CELL.SOIL || c === CELL.CLAY || c === CELL.ROCK || c === CELL.AMBER || c === CELL.TRUFFLE;
  }

  resetWorld() {
    this.grid.fill(CELL.AIR);
    this.homePher.fill(0);
    this.foodPher.fill(0);
    this.alarmPher.fill(0);
    this.ants = [];
    this.foodNodes = [];
    this.chambers = [];
    this.predators = [];
    this.raindrops = [];
    this.food = 34;
    this.totalHarvested = 0;
    this.amberMined = 0;
    this.predatorsDefeated = 0;
    this.dayTime = 0.18;
    this.dayCount = 1;
    this.raining = false;
    this.rainTimer = 0;
    this.elapsed = 0;
    this.hatchTimer = 0;
    this.fungusTimer = 0;
    this.feastCooldown = 0;
    this.completedMilestones.clear();

    // Build stratified storybook soil layers
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        this.shade[i] = ((x * 53 + y * 97 + ((x ^ y) * 19)) & 3);
        // Gentle rolling meadow hills at surface
        const hill = Math.round(Math.sin(x * 0.08) * 1.4 + Math.cos(x * 0.17) * 0.8);
        const surf = SURFACE_Y + hill;
        if (y < surf) {
          this.grid[i] = CELL.AIR;
        } else if (y < surf + 22) {
          this.grid[i] = CELL.SOIL;
        } else {
          this.grid[i] = CELL.CLAY;
        }
      }
    }

    // Embed decorative limestone rocks (avoiding central nest shaft)
    for (let k = 0; k < 14; k++) {
      const rx = 8 + Math.floor(Math.random() * (COLS - 16));
      const ry = SURFACE_Y + 10 + Math.floor(Math.random() * (ROWS - SURFACE_Y - 16));
      if (Math.abs(rx - COLS * 0.5) < 16 && ry < 40) continue;
      this._paintCircle(rx, ry, 2 + Math.floor(Math.random() * 2), CELL.ROCK);
    }

    // Bury 6 Golden Amber Nectar Pockets & 4 Fungal Truffle Roots to reward excavation!
    const amberSpots = [
      [24, 34], [94, 32], [36, 56], [82, 54], [18, 60], [102, 58],
    ];
    for (const [ax, ay] of amberSpots) {
      this._paintCircle(ax, ay, 3, CELL.AMBER);
    }
    const truffleSpots = [
      [44, 42], [74, 44], [58, 62], [28, 48],
    ];
    for (const [tx, ty] of truffleSpots) {
      this._paintCircle(tx, ty, 2, CELL.TRUFFLE);
    }

    // Carve initial starter entrance tunnel + Queen's Royal Chamber + Side Alcove
    this.queen = { x: Math.floor(COLS * 0.5), y: 31 };
    this._carveLine(this.queen.x, SURFACE_Y - 1, this.queen.x, this.queen.y, 2);
    this._paintCircle(this.queen.x, this.queen.y, 6, CELL.AIR);
    // Initial side gallery toward left & right
    this._carveLine(this.queen.x, this.queen.y, this.queen.x - 16, this.queen.y + 4, 2);
    this._paintCircle(this.queen.x - 17, this.queen.y + 4, 4, CELL.AIR);
    this._carveLine(this.queen.x, this.queen.y, this.queen.x + 15, this.queen.y + 6, 2);
    this._paintCircle(this.queen.x + 16, this.queen.y + 6, 4, CELL.AIR);

    // Seed initial surface berries & clover leaves!
    this.spawnSurfaceFood(22, 'berry', 18);
    this.spawnSurfaceFood(96, 'leaf', 22);
    this.spawnSurfaceFood(38, 'leaf', 16);
    this.spawnSurfaceFood(80, 'berry', 18);

    // Seed faint starter scent from entrance to queen
    for (let y = SURFACE_Y; y <= this.queen.y; y++) {
      this.homePher[y * COLS + this.queen.x] = 1.0;
    }

    // Spawn founding colony: 14 workers + 2 soldiers!
    for (let i = 0; i < 14; i++) this.spawnAnt('worker');
    for (let i = 0; i < 2; i++) this.spawnAnt('soldier');

    this.cb.onUpdate && this.cb.onUpdate();
  }

  _paintCircle(cx, cy, r, cellType) {
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (this.inBounds(x, y) && y >= SURFACE_Y - 1 && y < ROWS - 1) {
          this.grid[y * COLS + x] = cellType;
        }
      }
    }
  }

  _carveLine(x0, y0, x1, y1, r) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      this._paintCircle(x, y, r, CELL.AIR);
    }
  }

  surfaceYAt(x) {
    const cx = Math.max(0, Math.min(COLS - 1, Math.floor(x)));
    for (let y = 0; y < ROWS; y++) {
      if (this.grid[y * COLS + cx] !== CELL.AIR && this.grid[y * COLS + cx] !== CELL.WATER) {
        return y;
      }
    }
    return SURFACE_Y;
  }

  maxPopulation() {
    const granaries = this.chambers.filter((c) => c.type === 'granary').length;
    return 32 + granaries * 16;
  }

  spawnAnt(caste = 'worker') {
    if (this.ants.length >= this.maxPopulation()) return false;
    this.ants.push({
      x: this.queen.x + (Math.random() - 0.5) * 6,
      y: this.queen.y + (Math.random() - 0.5) * 3,
      angle: Math.random() * Math.PI * 2,
      caste, // 'worker' | 'soldier'
      carrying: null, // null | 'berry' | 'leaf' | 'amber'
      hp: caste === 'soldier' ? 4 : 2,
      wiggle: Math.random() * 10,
      homeCharge: 1.0,
      foodCharge: 0,
    });
    return true;
  }

  buyAnt(caste) {
    const cost = caste === 'soldier' ? 14 : 8;
    if (this.food < cost || this.ants.length >= this.maxPopulation()) return false;
    this.food -= cost;
    this.spawnAnt(caste);
    this.audio && this.audio.playKalimba(caste === 'soldier' ? 1 : 4, 0.12);
    this.cb.onUpdate && this.cb.onUpdate();
    return true;
  }

  spawnSurfaceFood(x, kind = 'berry', amount = 18) {
    const cx = Math.max(6, Math.min(COLS - 7, Math.round(x)));
    const sy = this.surfaceYAt(cx) - 1;
    this.foodNodes.push({ x: cx, y: Math.max(4, sy), kind, amount, maxAmount: amount });
  }

  dropMeadowFeast(x) {
    if (this.feastCooldown > 0) return false;
    this.feastCooldown = 5.0;
    this.spawnSurfaceFood(x, Math.random() < 0.5 ? 'berry' : 'leaf', 20);
    this.audio && this.audio.playKalimba(5, 0.11);
    return true;
  }

  placeChamber(gx, gy, typeId) {
    const def = Object.values(CHAMBER_TYPES).find((c) => c.id === typeId);
    if (!def) return { ok: false, msg: 'Unknown chamber' };
    if (gy < SURFACE_Y + 6 || gy > ROWS - 6) return { ok: false, msg: 'Build chambers deeper underground!' };
    if (this.food < def.cost) return { ok: false, msg: `Need ${def.cost} food for ${def.name}` };
    if (Math.hypot(gx - this.queen.x, gy - this.queen.y) < 11) return { ok: false, msg: 'Too close to the Royal Chamber!' };
    for (const c of this.chambers) {
      if (Math.hypot(gx - c.x, gy - c.y) < 11) return { ok: false, msg: 'Too close to another chamber!' };
    }
    this.food -= def.cost;
    this._paintCircle(gx, gy, 4, CELL.AIR);
    this.chambers.push({ x: gx, y: gy, r: 4.5, type: def.id, pulse: 0 });
    this.audio && this.audio.playKalimba(3, 0.14);
    this.cb.onToast && this.cb.onToast('CHAMBER BUILT', `${def.name} established underground!`);
    this.cb.onUpdate && this.cb.onUpdate();
    return { ok: true };
  }

  applyTool(gx, gy, tool, radius = 2, chamberType = 'fungus') {
    if (!this.inBounds(gx, gy)) return;
    if (tool === 'dig') {
      if (gy < SURFACE_Y - 1) return;
      let dug = 0;
      const r2 = radius * radius;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const x = gx + dx;
          const y = gy + dy;
          if (!this.inBounds(x, y) || y < SURFACE_Y - 1 || y >= ROWS - 1) continue;
          const i = y * COLS + x;
          const c = this.grid[i];
          if (c === CELL.SOIL || c === CELL.CLAY) {
            this.grid[i] = CELL.AIR;
            dug++;
          } else if (c === CELL.AMBER || c === CELL.TRUFFLE) {
            this.grid[i] = CELL.AIR;
            this.food += c === CELL.AMBER ? 4 : 3;
            this.totalHarvested += c === CELL.AMBER ? 4 : 3;
            this.amberMined++;
            dug++;
            this.audio && this.audio.playKalimba(6, 0.1);
          }
        }
      }
      if (dug > 0) this.audio && this.audio.playDig();
    } else if (tool === 'soil') {
      if (gy < SURFACE_Y) return;
      if (Math.hypot(gx - this.queen.x, gy - this.queen.y) < 7) return;
      const r2 = radius * radius;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const x = gx + dx;
          const y = gy + dy;
          if (this.inBounds(x, y) && y >= SURFACE_Y && y < ROWS - 1 && this.grid[y * COLS + x] === CELL.AIR) {
            this.grid[y * COLS + x] = y > SURFACE_Y + 22 ? CELL.CLAY : CELL.SOIL;
          }
        }
      }
      this.audio && this.audio.playDig();
    } else if (tool === 'forage' || tool === 'alarm') {
      const target = tool === 'forage' ? this.foodPher : this.alarmPher;
      const r = radius + 1;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r) continue;
          const x = gx + dx;
          const y = gy + dy;
          if (this.inBounds(x, y)) {
            const i = y * COLS + x;
            target[i] = Math.min(1.5, target[i] + 0.55);
          }
        }
      }
      this.audio && this.audio.playScent(tool === 'alarm');
    } else if (tool === 'chamber') {
      const res = this.placeChamber(gx, gy, chamberType);
      if (!res.ok && res.msg) this.cb.onToast && this.cb.onToast('CANNOT BUILD', res.msg);
    } else if (tool === 'feast') {
      this.dropMeadowFeast(gx);
    }
  }

  step(dt) {
    const cdt = Math.min(0.05, dt);
    this.elapsed += cdt;
    if (this.feastCooldown > 0) this.feastCooldown = Math.max(0, this.feastCooldown - cdt);

    // Day & Weather Cycle
    this.dayTime += cdt * 0.012;
    if (this.dayTime >= 1) {
      this.dayTime -= 1;
      this.dayCount++;
      // Replenish surface berries & clover on new morning!
      if (this.foodNodes.length < 5) {
        this.spawnSurfaceFood(12 + Math.random() * (COLS - 24), Math.random() < 0.5 ? 'berry' : 'leaf', 18);
      }
      // Occasional meadow centipede intruder on day 2+
      if (this.dayCount >= 2 && this.predators.length < 1 && Math.random() < 0.65) {
        const fromLeft = Math.random() < 0.5;
        this.predators.push({
          x: fromLeft ? 4 : COLS - 5,
          y: SURFACE_Y - 1,
          vx: fromLeft ? 5.5 : -5.5,
          hp: 10 + this.dayCount * 2,
          maxHp: 10 + this.dayCount * 2,
          kind: 'centipede',
        });
        this.cb.onToast && this.cb.onToast('MEADOW INTRUDER', 'A hungry Centipede approaches! Paint Alarm Scent to rally Soldiers.');
      }
    }

    // Passing gentle rainstorm every ~45 seconds
    this.rainTimer += cdt;
    if (!this.raining && this.rainTimer > 42) {
      this.raining = true;
      this.rainTimer = 0;
      this.cb.onToast && this.cb.onToast('MEADOW RAINSTORM', 'Raindrops are seeping into open shafts! Dig a sump or seal upper vents.');
    } else if (this.raining && this.rainTimer > 12) {
      this.raining = false;
      this.rainTimer = 0;
    }

    if (this.raining) {
      // Spawn gentle sky rain particles & occasional tunnel seepage droplets
      if (Math.random() < 0.65) {
        this.raindrops.push({ x: Math.random() * COLS, y: 0, vy: 36 + Math.random() * 14 });
      }
      if (Math.random() < 0.16) {
        const rx = 4 + Math.floor(Math.random() * (COLS - 8));
        if (this.grid[SURFACE_Y * COLS + rx] === CELL.AIR) {
          this.grid[SURFACE_Y * COLS + rx] = CELL.WATER;
        }
      }
    }
    for (let i = this.raindrops.length - 1; i >= 0; i--) {
      this.raindrops[i].y += this.raindrops[i].vy * cdt;
      if (this.raindrops[i].y >= this.surfaceYAt(this.raindrops[i].x)) this.raindrops.splice(i, 1);
    }

    // Seeping water physics (gentle downward trickle + absorption into clay)
    if (Math.random() < 0.5) {
      for (let y = ROWS - 2; y >= SURFACE_Y; y--) {
        for (let x = 1; x < COLS - 1; x++) {
          const i = y * COLS + x;
          if (this.grid[i] !== CELL.WATER) continue;
          const below = i + COLS;
          if (this.grid[below] === CELL.AIR) {
            this.grid[below] = CELL.WATER;
            this.grid[i] = CELL.AIR;
          } else {
            const dir = Math.random() < 0.5 ? -1 : 1;
            if (this.grid[below + dir] === CELL.AIR) {
              this.grid[below + dir] = CELL.WATER;
              this.grid[i] = CELL.AIR;
            } else if (this.grid[i + dir] === CELL.AIR && Math.random() < 0.5) {
              this.grid[i + dir] = CELL.WATER;
              this.grid[i] = CELL.AIR;
            } else if (Math.random() < 0.015) {
              // Absorbed slowly into deep earth
              this.grid[i] = CELL.AIR;
            }
          }
        }
      }
    }

    // Pheromone Evaporation (exponential ACO decay!)
    const evapHome = Math.pow(0.92, cdt);
    const evapFood = Math.pow(0.88, cdt);
    const evapAlarm = Math.pow(0.82, cdt);
    for (let i = 0; i < COLS * ROWS; i++) {
      this.homePher[i] *= evapHome;
      this.foodPher[i] *= evapFood;
      this.alarmPher[i] *= evapAlarm;
    }
    // Queen continually radiates strong Home scent
    const qi = Math.floor(this.queen.y) * COLS + Math.floor(this.queen.x);
    this.homePher[qi] = 1.6;

    // Fungus Gardens produce steady passive nectar & Queen hatches brood!
    const fungusCount = this.chambers.filter((c) => c.type === 'fungus').length;
    if (fungusCount > 0) {
      this.fungusTimer += cdt * fungusCount;
      if (this.fungusTimer >= 4.0) {
        this.fungusTimer -= 4.0;
        this.food += 1;
        this.totalHarvested += 1;
      }
    }
    for (const ch of this.chambers) ch.pulse += cdt * 2.2;

    const nurseryCount = this.chambers.filter((c) => c.type === 'nursery').length;
    this.hatchTimer += cdt * (1 + nurseryCount * 0.9);
    if (this.hatchTimer >= 6.5 && this.food >= 10 && this.ants.length < this.maxPopulation()) {
      this.hatchTimer = 0;
      this.food -= 6;
      this.spawnAnt(Math.random() < 0.18 ? 'soldier' : 'worker');
      this.audio && this.audio.playKalimba(2, 0.08);
    }

    // Replenish surface meadow berries if depleted
    if (this.foodNodes.length < 3 && Math.random() < cdt * 0.25) {
      this.spawnSurfaceFood(10 + Math.random() * (COLS - 20), Math.random() < 0.55 ? 'berry' : 'leaf', 18);
    }

    // Step Ant Agents (real stigmergic pheromone steering!)
    this._stepAnts(cdt);
    this._stepPredators(cdt);

    // Check Milestones
    for (const m of MILESTONES) {
      if (!this.completedMilestones.has(m.id) && m.check(this)) {
        this.completedMilestones.add(m.id);
        m.apply(this);
        this.audio && this.audio.playMilestone();
        this.cb.onToast && this.cb.onToast(`MILESTONE: ${m.title}`, m.reward);
        this.cb.onUpdate && this.cb.onUpdate();
      }
    }
  }

  _stepAnts(dt) {
    for (let idx = this.ants.length - 1; idx >= 0; idx--) {
      const a = this.ants[idx];
      a.wiggle += dt * 16;

      // Stay near navigable air/surface (ants cling to walls & floors inside tunnels!)
      const spd = a.caste === 'soldier' ? 14.5 : 13.0;
      const nearQueen = Math.hypot(a.x - this.queen.x, a.y - this.queen.y) < 6;

      if (nearQueen) {
        a.homeCharge = 1.0;
        if (a.carrying) {
          const val = a.carrying === 'amber' ? 4 : a.carrying === 'berry' ? 3 : 2;
          this.food += val;
          this.totalHarvested += val;
          a.carrying = null;
          a.angle += Math.PI + (Math.random() - 0.5) * 0.6;
          this.audio && this.audio.playKalimba(4, 0.06);
        }
      }

      // Deposit pheromone trail into current cell
      const cx = Math.max(0, Math.min(COLS - 1, Math.floor(a.x)));
      const cy = Math.max(0, Math.min(ROWS - 1, Math.floor(a.y)));
      const ci = cy * COLS + cx;
      if (a.carrying) {
        a.foodCharge = Math.max(0.15, a.foodCharge * 0.992);
        this.foodPher[ci] = Math.min(1.5, this.foodPher[ci] + a.foodCharge * 0.45);
      } else {
        a.homeCharge = Math.max(0.1, a.homeCharge * 0.994);
        this.homePher[ci] = Math.min(1.5, this.homePher[ci] + a.homeCharge * 0.35);
      }

      // Check predator interception for soldiers!
      let steered = false;
      if (a.caste === 'soldier' && this.predators.length > 0) {
        const pr = this.predators[0];
        const dist = Math.hypot(pr.x - a.x, pr.y - a.y);
        if (dist < 26) {
          const desired = Math.atan2(pr.y - a.y, pr.x - a.x);
          a.angle += Math.sin(desired - a.angle) * 0.35;
          steered = true;
          if (dist < 3.2 && Math.random() < dt * 4.5) {
            pr.hp -= 1.6;
            this.audio && this.audio.playBite();
          }
        }
      }

      // Sensor antennae sampling (Left / Forward / Right pheromone gradient!)
      if (!steered) {
        const field = a.carrying
          ? this.homePher
          : a.caste === 'soldier'
          ? this.alarmPher
          : this.foodPher;
        const senseD = 3.2;
        const senseSpread = 0.65;
        const sample = (ang) => {
          const sx = Math.floor(a.x + Math.cos(ang) * senseD);
          const sy = Math.floor(a.y + Math.sin(ang) * senseD);
          if (!this.inBounds(sx, sy) || this.isSolid(sx, sy)) return -1;
          // Keep ants below sky ceiling (on grass surface or underground)
          if (sy < SURFACE_Y - 2) return -1;
          let v = field[sy * COLS + sx];
          if (a.carrying) {
            // Slight homing pull toward queen so ants always return cleanly
            const dNow = Math.hypot(a.x - this.queen.x, a.y - this.queen.y);
            const dNext = Math.hypot(sx - this.queen.x, sy - this.queen.y);
            v += (dNow - dNext) * 0.09;
          } else if (a.caste === 'worker') {
            // Smell nearby surface berries/leaves within 10 cells!
            for (const f of this.foodNodes) {
              const df = Math.hypot(f.x - sx, f.y - sy);
              if (df < 12) v += (12 - df) * 0.14;
            }
          }
          return v;
        };

        const vL = sample(a.angle - senseSpread);
        const vF = sample(a.angle);
        const vR = sample(a.angle + senseSpread);

        if (vL > vF && vL > vR) a.angle -= 0.32;
        else if (vR > vF && vR > vL) a.angle += 0.32;
        else a.angle += (Math.random() - 0.5) * 0.36;
      }

      // Attempt step along heading
      const nx = a.x + Math.cos(a.angle) * spd * dt;
      const ny = a.y + Math.sin(a.angle) * spd * dt;
      const outSky = ny < this.surfaceYAt(nx) - 1.5;

      if (!this.inBounds(Math.floor(nx), Math.floor(ny)) || this.isSolid(nx, ny) || outSky) {
        // Check if worker bumped into buried Amber/Truffle — harvest directly!
        const bx = Math.floor(nx);
        const by = Math.floor(ny);
        if (a.caste === 'worker' && !a.carrying && this.inBounds(bx, by)) {
          const hitC = this.grid[by * COLS + bx];
          if (hitC === CELL.AMBER || hitC === CELL.TRUFFLE) {
            this.grid[by * COLS + bx] = CELL.AIR;
            a.carrying = 'amber';
            a.foodCharge = 1.2;
            this.amberMined++;
            a.angle += Math.PI;
            continue;
          }
        }
        a.angle += (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random() * 1.1);
      } else {
        a.x = nx;
        a.y = ny;
      }

      // Pick up surface berries / leaves
      if (a.caste === 'worker' && !a.carrying) {
        for (let f = this.foodNodes.length - 1; f >= 0; f--) {
          const node = this.foodNodes[f];
          if (Math.hypot(a.x - node.x, a.y - node.y) < 3.4) {
            a.carrying = node.kind;
            a.foodCharge = 1.2;
            a.angle += Math.PI;
            node.amount--;
            if (node.amount <= 0) this.foodNodes.splice(f, 1);
            break;
          }
        }
      }
    }
  }

  _stepPredators(dt) {
    for (let i = this.predators.length - 1; i >= 0; i--) {
      const pr = this.predators[i];
      pr.x += pr.vx * dt;
      pr.y = this.surfaceYAt(pr.x) - 1;
      if (pr.x < 4 || pr.x > COLS - 5) pr.vx *= -1;

      // Fight nearby ants
      for (let j = this.ants.length - 1; j >= 0; j--) {
        const a = this.ants[j];
        if (Math.hypot(a.x - pr.x, a.y - pr.y) < 2.6 && Math.random() < dt * 2.5) {
          a.hp -= 1;
          if (a.hp <= 0) this.ants.splice(j, 1);
        }
      }

      if (pr.hp <= 0) {
        this.predators.splice(i, 1);
        this.predatorsDefeated++;
        this.spawnSurfaceFood(pr.x, 'berry', 14);
        this.audio && this.audio.playMilestone();
        this.cb.onToast && this.cb.onToast('INTRUDER REPELLED', 'Soldiers defeated the Centipede — rich harvest left behind!');
      }
    }
  }
}

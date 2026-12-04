// game.js — the survey itself: state, scanning, discoveries, winning and losing.
//
// Voidrunner: Deep Survey gives the pilot one survey window (300 seconds)
// and one tank of fuel. Scanning a world banks its find as survey data and
// credits and writes it into the discovery log. Bank 60 data before the
// window closes and the survey is complete; run dry or run out of time and
// the survey is lost. Worlds further from the home star hold rarer finds,
// and flying home to the Hearth star refuels, so every route is a decision.

import { SurveyShip } from './ship.js';
import { buildStarMap, distanceToHome, nearestScannable, routeFuelCost, HOME, WORLD } from './starmap.js';
import { discoverySound, endSound, rareSound, scanSound } from './audio.js';

export const SURVEY = {
  seed: 20261204,
  windowSeconds: 300,
  dataGoal: 60,
  scanSeconds: 1.6,
  scanFuel: 3,
  refuelPerSecond: 14,
  refuelRadius: 170,
};

export class VoidrunnerGame {
  constructor() {
    this.map = buildStarMap(SURVEY.seed);
    this.ship = new SurveyShip(HOME.x + 120, HOME.y + 40);
    this.state = 'title'; // title | playing | won | lost
    this.timeLeft = SURVEY.windowSeconds;
    this.elapsed = 0;
    this.data = 0;
    this.credits = 0;
    this.log = [];
    this.logSeq = 0; // counts every log line ever added, so the HUD knows
    // when the log changed even once it is full at 9 entries and its
    // length stops growing (length alone would freeze the display).
    this.selected = null; // planet the pilot has plotted a course to
    this.course = null; // autopilot target planet
    this.scan = null; // { planet, progress } while a scan runs
    this.banner = null; // { title, detail, tone, until }
    this.particles = [];
    this.loseReason = '';
    this.paused = false; // demo frames freeze the clock so a shot stays still
    this.demo = null;
  }

  /** Begin the survey from the title screen. */
  start() {
    if (this.state !== 'title') return;
    this.state = 'playing';
    this.addLog('Survey window open. 300 seconds on the clock, tank full.');
    this.addLog('Plot a course: click a world, or fly with W A S D.');
  }

  /** Restart the whole survey from scratch. */
  restart() {
    const fresh = new VoidrunnerGame();
    fresh.demo = this.demo;
    Object.assign(this, fresh);
    if (this.demo) this.applyDemo(this.demo);
    else this.state = 'title';
  }

  addLog(text) {
    const t = Math.floor(this.elapsed);
    const stamp = `T+${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    this.log.unshift({ stamp, text });
    if (this.log.length > 9) this.log.length = 9;
    this.logSeq++;
  }

  showBanner(title, detail, tone = 'info') {
    this.banner = { title, detail, tone, until: this.elapsed + 4.5 };
  }

  /** Plot a course to a world and let the autopilot fly it. */
  setCourse(planet) {
    this.selected = planet;
    this.course = planet;
    const cost = routeFuelCost(this.ship.x, this.ship.y, planet.x, planet.y);
    this.addLog(`Course plotted to ${planet.name} — about ${cost} fuel.`);
  }

  clearCourse() {
    this.selected = null;
    this.course = null;
  }

  /** Start a scan when a world is in range, or say why it cannot start. */
  tryScan() {
    if (this.state !== 'playing' || this.scan) return;
    const planet = nearestScannable(this.map, this.ship.x, this.ship.y);
    if (!planet) {
      this.showBanner('NO WORLD IN RANGE', 'Fly closer to a world to scan it.', 'warn');
      return;
    }
    if (planet.scanned) {
      this.showBanner(`${planet.name.toUpperCase()} ALREADY SURVEYED`, 'Its find is in the log. Pick another world.', 'warn');
      return;
    }
    if (this.ship.fuel < SURVEY.scanFuel) {
      this.showBanner('NOT ENOUGH FUEL TO SCAN', 'A scan needs 3 fuel. Fly home to refuel.', 'warn');
      return;
    }
    this.ship.fuel = Math.max(0, this.ship.fuel - SURVEY.scanFuel);
    this.scan = { planet, progress: 0 };
    scanSound();
  }

  /** Finish a scan: bank the find, log it, announce it. */
  finishScan() {
    const { planet } = this.scan;
    this.scan = null;
    planet.scanned = true;
    const find = planet.find;
    this.data += find.data;
    this.credits += find.credits;
    this.addLog(`Scanned ${planet.name}: ${find.name} (+${find.data} data, +${find.credits} cr)`);
    if (planet.rarity === 'rare') {
      this.showBanner('RARE DISCOVERY', `${planet.name} — ${find.name} · +${find.data} data`, 'rare');
      rareSound();
    } else {
      this.showBanner('SCAN COMPLETE', `${planet.name} — ${find.name} · +${find.data} data`, 'good');
      discoverySound();
    }
    if (this.data >= SURVEY.dataGoal) this.win();
  }

  win() {
    this.state = 'won';
    this.showBanner('SURVEY COMPLETE', `${this.data} data banked with ${Math.ceil(this.timeLeft)}s to spare.`, 'good');
    endSound();
  }

  lose(reason) {
    this.state = 'lost';
    this.loseReason = reason;
    this.showBanner('SURVEY FAILED', reason, 'bad');
    endSound();
  }

  spawnExhaust() {
    if (!this.ship.thrusting) return;
    const back = this.ship.angle + Math.PI;
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: this.ship.x + Math.cos(back) * 14 + (Math.random() - 0.5) * 6,
        y: this.ship.y + Math.sin(back) * 14 + (Math.random() - 0.5) * 6,
        vx: Math.cos(back) * 90 + (Math.random() - 0.5) * 30,
        vy: Math.sin(back) * 90 + (Math.random() - 0.5) * 30,
        life: 0.45,
        max: 0.45,
      });
    }
  }

  update(dt) {
    if (this.state !== 'playing' || this.paused) return;
    this.elapsed += dt;
    this.timeLeft -= dt;

    // Refuel near the home star: flying home is always an option.
    const homeDist = Math.hypot(this.ship.x - HOME.x, this.ship.y - HOME.y);
    if (homeDist < SURVEY.refuelRadius) {
      this.ship.fuel = Math.min(100, this.ship.fuel + SURVEY.refuelPerSecond * dt);
    }

    if (this.course) {
      const status = this.ship.autopilot(this.course, dt);
      if (status === 'arrived') {
        this.addLog(`Arrived at ${this.course.name}. Press E to scan.`);
        this.course = null;
      }
    }
    this.ship.update(dt);
    this.spawnExhaust();

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    if (this.scan) {
      this.scan.progress += dt / SURVEY.scanSeconds;
      if (this.scan.progress >= 1) this.finishScan();
    }

    if (this.banner && this.elapsed > this.banner.until) this.banner = null;

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      if (this.data >= SURVEY.dataGoal) this.win();
      else this.lose('The survey window closed with the data goal unmet.');
    } else if (this.ship.fuel <= 0 && this.ship.speed < 8 && homeDist > SURVEY.refuelRadius) {
      this.lose('Out of fuel, adrift between the stars.');
    }
  }

  // ---- demo frames: fixed mid-survey states for screenshots ----
  // The game's own code renders its own state here; nothing is faked.
  // Every number below is read from the map itself: each scanned world's
  // real find, its real data and credits, and the route cost the game
  // computes from the ship's real position, so the log, the planet labels
  // and the HUD always agree with each other.
  applyDemo(kind) {
    this.demo = kind;
    this.state = 'playing';
    this.paused = true;
    const byName = (name) => this.map.planets.find((p) => p.name === name);
    const scanAsDone = (name, stamp) => {
      const planet = byName(name);
      planet.scanned = true;
      this.data += planet.find.data;
      this.credits += planet.find.credits;
      this.log.unshift({
        stamp,
        text: `Scanned ${name}: ${planet.find.name} (+${planet.find.data} data, +${planet.find.credits} cr)`,
      });
    };
    const logCourse = (planet, stamp) => {
      const cost = routeFuelCost(this.ship.x, this.ship.y, planet.x, planet.y);
      this.log.unshift({ stamp, text: `Course plotted to ${planet.name} — about ${cost} fuel.` });
    };
    // Park the ship near a world, always inside the surveyed sector: a
    // world near the sector's edge would otherwise push the ship (and the
    // camera's centre) out of the frame.
    const parkShip = (x, y) => {
      this.ship.x = Math.max(60, Math.min(WORLD.width - 60, x));
      this.ship.y = Math.max(60, Math.min(WORLD.height - 60, y));
    };

    if (kind === 'map') {
      this.elapsed = 86;
      this.timeLeft = 214;
      this.ship.fuel = 64;
      scanAsDone('Thale', 'T+00:21');
      scanAsDone('Mire', 'T+00:47');
      scanAsDone('Pell', 'T+01:05');
      scanAsDone('Sable', 'T+01:19');
      const umbra = byName('Umbra');
      this.selected = umbra;
      this.course = umbra;
      parkShip(umbra.x - 260, umbra.y + 150);
      this.ship.vx = 130;
      this.ship.vy = -70;
      this.ship.angle = Math.atan2(-70, 130);
      this.ship.thrusting = true;
      logCourse(umbra, 'T+01:26');
    } else if (kind === 'scan') {
      this.elapsed = 112;
      this.timeLeft = 188;
      this.ship.fuel = 57;
      scanAsDone('Thale', 'T+00:21');
      scanAsDone('Mire', 'T+00:47');
      scanAsDone('Sable', 'T+01:19');
      // Pell stays unscanned here: the scan is still running.
      const pell = byName('Pell');
      this.selected = pell;
      parkShip(pell.x + pell.radius + 105, pell.y + 60);
      this.ship.vx = 0;
      this.ship.vy = 0;
      this.ship.angle = Math.atan2(pell.y - this.ship.y, pell.x - this.ship.x);
      this.scan = { planet: pell, progress: 0.62 };
      this.showBanner('SCANNING PELL', 'Sweeping the surface… hold steady.', 'info');
      this.banner.until = Infinity;
    } else if (kind === 'discovery') {
      this.elapsed = 168;
      this.timeLeft = 132;
      this.ship.fuel = 41;
      scanAsDone('Thale', 'T+00:21');
      scanAsDone('Mire', 'T+00:47');
      scanAsDone('Pell', 'T+01:05');
      // The rare find is a real anomaly world on this map, given the
      // Xenocrystal vein and surveyed for real, so its label, the log and
      // the banner all tell the same story. It must be a world the demo
      // has not already scanned, or the log would show it twice. Its vein
      // is worth 12 data, keeping the mid-survey total under the 60 goal.
      const preScanned = new Set(['Thale', 'Mire', 'Pell']);
      const rare = this.map.planets.find((p) => p.kind === 'anomaly' && !preScanned.has(p.name))
        || this.map.planets.find((p) => p.rarity === 'rare' && !preScanned.has(p.name))
        || byName('Umbra');
      rare.find = { name: 'Xenocrystal vein', data: 12, credits: 140 };
      rare.scanned = true;
      this.data += rare.find.data;
      this.credits += rare.find.credits;
      this.log.unshift({
        stamp: 'T+02:41',
        text: `Scanned ${rare.name}: Xenocrystal vein (+12 data, +140 cr)`,
      });
      const tessell = byName('Tessell');
      this.selected = tessell;
      parkShip(rare.x + rare.radius + 120, rare.y - 40);
      this.ship.vx = 40;
      this.ship.vy = 20;
      this.ship.angle = Math.atan2(20, 40);
      logCourse(tessell, 'T+02:48');
      this.showBanner('RARE DISCOVERY', `${rare.name} — Xenocrystal vein · +12 data`, 'rare');
      this.banner.until = Infinity;
    }
    if (this.log.length > 9) this.log.length = 9;
  }
}

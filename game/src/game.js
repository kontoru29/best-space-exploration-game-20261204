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
  // The anomaly choice: studying a scanned anomaly banks bonus data,
  // but the deep look costs fuel and survey time, so it is a real
  // tradeoff against flying on to the next world.
  studyBonusData: 6,
  studyFuelCost: 10,
  studyTimeCost: 10,
};

export class VoidrunnerGame {
  constructor() {
    this.map = buildStarMap(SURVEY.seed);
    // The ship starts just below the home star, so the title backdrop
    // keeps every world fully inside the frame or fully out of it: Nadir
    // and Kestrel sit clear above the frame, none half cut at the top.
    this.ship = new SurveyShip(HOME.x + 120, HOME.y + 90);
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
    this.anomalyChoice = null; // { planet, find } while the pilot decides
    // what to do with a scanned anomaly: study it or log it and move on.
    // The survey clock holds while the choice is open.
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
    if (this.anomalyChoice) return; // decide first, then fly on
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
    if (this.state !== 'playing' || this.scan || this.anomalyChoice) return;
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
    // The derelict station hides a fuel cache: scanning it salvages 25
    // fuel into the tank, capped at 100, and says so in the log and banner.
    let salvage = 0;
    if (planet.kind === 'station') {
      const before = this.ship.fuel;
      this.ship.fuel = Math.min(100, this.ship.fuel + 25);
      salvage = Math.round(this.ship.fuel - before);
      this.addLog(`Salvaged fuel cache at ${planet.name}: +${salvage} fuel.`);
    }
    const detail = `${planet.name} — ${find.name} · +${find.data} data${salvage ? ` · fuel cache +${salvage} fuel` : ''}`;
    // Banking the goal ends the survey at once, choice or not.
    if (this.data >= SURVEY.dataGoal) {
      this.win();
      return;
    }
    // An anomaly ends its scan with a decision, not a plain banner: the
    // pilot studies it for bonus data at a cost in fuel and survey time,
    // or logs it and moves on. The clock holds until the choice is made.
    if (planet.kind === 'anomaly') {
      this.anomalyChoice = { planet, find };
      this.paused = true;
      this.showBanner('ANOMALY FOUND', `${detail} · study it or log it`, 'rare');
      rareSound();
      return;
    }
    if (planet.rarity === 'rare') {
      this.showBanner('RARE DISCOVERY', detail, 'rare');
      rareSound();
    } else {
      this.showBanner('SCAN COMPLETE', detail, 'good');
      discoverySound();
    }
  }

  /** Resolve the anomaly choice: study it, or log it and move on. */
  resolveAnomalyChoice(study) {
    const choice = this.anomalyChoice;
    if (!choice) return;
    this.anomalyChoice = null;
    const { planet, find } = choice;
    if (study) {
      // The deep look banks bonus data, but it burns fuel and survey
      // time: the pilot pays for the extra data out of both budgets.
      this.data += SURVEY.studyBonusData;
      this.ship.fuel = Math.max(0, this.ship.fuel - SURVEY.studyFuelCost);
      this.timeLeft = Math.max(0, this.timeLeft - SURVEY.studyTimeCost);
      this.elapsed += SURVEY.studyTimeCost;
      this.addLog(`Studied the anomaly at ${planet.name}: +${SURVEY.studyBonusData} data, ${SURVEY.studyFuelCost} fuel and ${SURVEY.studyTimeCost}s spent.`);
      this.showBanner('ANOMALY STUDIED', `${planet.name} — ${find.name} · +${SURVEY.studyBonusData} bonus data`, 'rare');
      rareSound();
    } else {
      this.addLog(`Logged the anomaly at ${planet.name} and moved on.`);
      this.showBanner('ANOMALY LOGGED', `${planet.name} — ${find.name} · logged, no extra cost`, 'info');
      discoverySound();
    }
    // A demo frame stays frozen: only live play unpauses after a choice.
    if (!this.demo) this.paused = false;
    if (this.data >= SURVEY.dataGoal) this.win();
    else if (this.timeLeft <= 0) this.lose('The survey window closed with the data goal unmet.');
    else if (this.ship.fuel <= 0 && this.ship.speed < 8
      && Math.hypot(this.ship.x - HOME.x, this.ship.y - HOME.y) > SURVEY.refuelRadius) {
      this.lose('Out of fuel, adrift between the stars.');
    }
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
      // Scanning the station salvages its fuel cache too, exactly as a
      // live scan does, so the log and the fuel gauge agree.
      if (planet.kind === 'station') {
        const before = this.ship.fuel;
        this.ship.fuel = Math.min(100, this.ship.fuel + 25);
        const gained = Math.round(this.ship.fuel - before);
        this.log.unshift({ stamp, text: `Salvaged fuel cache at ${name}: +${gained} fuel.` });
      }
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
      // Fuel sits at 39 here: the Tessell salvage below adds 25, leaving
      // 64 in the tank. The four scans bank 10 plus 18 plus 16 plus 15,
      // 59 data, under the 60 goal, and 95 plus 190 plus 160 plus 150,
      // 595 credits, all read from the map itself.
      this.ship.fuel = 39;
      scanAsDone('Thale', 'T+00:21');
      scanAsDone('Mire', 'T+00:47');
      scanAsDone('Pell', 'T+01:05');
      scanAsDone('Tessell', 'T+01:19');
      const umbra = byName('Umbra');
      this.selected = umbra;
      this.course = umbra;
      parkShip(umbra.x - 117, umbra.y + 60);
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
      // Parked close by Pell and a touch above it, so the scan ring, the
      // rare worlds around it and the ship all read in one frame, with no
      // label sitting under the banner. Parked a little further left than
      // before, so Osra's ring clears the left edge instead of running
      // off it, and a touch lower, so Vireo clears the top edge too.
      parkShip(pell.x + 45, pell.y - 4);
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
      // The rare world is a real anomaly on this map, surveyed with the
      // find the map dealt it, nothing replaced: its label, the log and
      // the banner all read the same dealt find. It must be a world the
      // demo has not already scanned, or the log would show it twice.
      // On this seed that is Vireo, dealt Water ice, 4 data, 30 credits,
      // keeping the mid-survey total under the 60 goal.
      const preScanned = new Set(['Thale', 'Mire', 'Pell']);
      const rare = this.map.planets.find((p) => p.kind === 'anomaly' && !preScanned.has(p.name))
        || this.map.planets.find((p) => p.rarity === 'rare' && !preScanned.has(p.name))
        || byName('Umbra');
      rare.scanned = true;
      this.data += rare.find.data;
      this.credits += rare.find.credits;
      this.log.unshift({
        stamp: 'T+02:41',
        text: `Scanned ${rare.name}: ${rare.find.name} (+${rare.find.data} data, +${rare.find.credits} cr)`,
      });
      const tessell = byName('Tessell');
      this.selected = tessell;
      // Parked below the rare world, so Vireo, the home star, Osra,
      // Sable and Rook all read in one frame, Kestrel and Nadir sit
      // just out of frame above, and Tessell sits just out of frame
      // right, so no body is clipped at any edge. The ship flies on
      // toward Tessell, its route line passing clear of Vireo's label.
      parkShip(rare.x - 69, rare.y + 136);
      const toTessell = Math.atan2(tessell.y - this.ship.y, tessell.x - this.ship.x);
      this.ship.vx = Math.cos(toTessell) * 45;
      this.ship.vy = Math.sin(toTessell) * 45;
      this.ship.angle = toTessell;
      logCourse(tessell, 'T+02:48');
      // The rare world is an anomaly, so its scan ends with the choice
      // a live scan would open: study it for bonus data at a cost, or
      // log it and move on. The frame shows the decision as the pilot
      // sees it, banner, decision ring and side panel together.
      this.anomalyChoice = { planet: rare, find: rare.find };
      this.showBanner('ANOMALY FOUND', `${rare.name} — ${rare.find.name} · +${rare.find.data} data · study it or log it`, 'rare');
      this.banner.until = Infinity;
    }
    if (this.log.length > 9) this.log.length = 9;
  }
}

// render.js — draws the whole survey on one canvas.
//
// Deep-space gradient, seeded nebulae and stars, a glowing home star,
// fourteen worlds that each read as a place (banded gas giants, cratered
// rock, capped ice, swirling anomalies), the plotted route, the survey ship
// with a visible engine flame, and the scan ring that answers a scan.

import { makeRng } from './rng.js';
import { KINDS, WORLD, distanceToHome, routeFuelCost } from './starmap.js';

const STAR_COUNT = 420;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = { x: 0, y: 0 };
    this.view = { width: 0, height: 0 };
    this.stars = [];
    this.nebulae = [];
    this.buildBackdrop(20261204);
  }

  buildBackdrop(seed) {
    const rng = makeRng(seed);
    for (let i = 0; i < STAR_COUNT; i++) {
      this.stars.push({
        x: rng.range(0, WORLD.width),
        y: rng.range(0, WORLD.height),
        r: rng.range(0.5, 1.8),
        tw: rng.range(0, Math.PI * 2),
        warm: rng.chance(0.3),
      });
    }
    const nebulaColors = ['88, 60, 160', '40, 90, 140', '160, 60, 90', '50, 110, 90'];
    for (let i = 0; i < 11; i++) {
      this.nebulae.push({
        x: rng.range(100, WORLD.width - 100),
        y: rng.range(100, WORLD.height - 100),
        r: rng.range(180, 420),
        color: nebulaColors[i % nebulaColors.length],
      });
    }
  }

  /** Keep the camera on the ship, clamped inside the surveyed sector. */
  follow(ship) {
    const cx = Math.max(0, Math.min(WORLD.width - this.view.width, ship.x - this.view.width / 2));
    const cy = Math.max(0, Math.min(WORLD.height - this.view.height, ship.y - this.view.height / 2));
    this.camera.x = cx;
    this.camera.y = cy;
  }

  resize(width, height, dpr) {
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.view.width = width;
    this.view.height = height;
  }

  // Keep a centred label fully inside the view: shift its centre in from
  // the edge when the planet sits near the frame border.
  clampLabelX(text, cx) {
    const half = this.ctx.measureText(text).width / 2;
    return Math.max(half + 6, Math.min(this.view.width - half - 6, cx));
  }

  // The discovery banner floats over the top centre of the canvas while it
  // shows. Measure its real rect so a label that would hide under it can
  // stay off instead of reading as cut off.
  measureBannerZone() {
    const el = document.getElementById('banner');
    if (!el || el.classList.contains('hidden')) return null;
    const c = this.canvas.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return { x0: b.left - c.left, x1: b.right - c.left, y0: b.top - c.top, y1: b.bottom - c.top };
  }

  // True when a centred label would sit under the discovery banner.
  // The whole span counts, not just the centre: a label that starts
  // under the banner edge still reads as cut off.
  labelUnderBanner(text, cx, y) {
    const z = this.bannerZone;
    if (!z) return false;
    const half = this.ctx.measureText(text).width / 2;
    return cx + half >= z.x0 && cx - half <= z.x1 && y >= z.y0 && y <= z.y1;
  }

  // A faint sector grid, fixed to the world so it scrolls with the map.
  // It fills the dark gaps between worlds at very low alpha.
  drawSectorGrid(ctx, cam) {
    const step = 200;
    const { width, height } = this.view;
    ctx.strokeStyle = 'rgba(120, 160, 220, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(cam.x / step) * step; x <= cam.x + width; x += step) {
      ctx.moveTo(x - cam.x, 0);
      ctx.lineTo(x - cam.x, height);
    }
    for (let y = Math.floor(cam.y / step) * step; y <= cam.y + height; y += step) {
      ctx.moveTo(0, y - cam.y);
      ctx.lineTo(width, y - cam.y);
    }
    ctx.stroke();
  }

  draw(game, time) {
    const ctx = this.ctx;
    const { width, height } = this.view;
    const cam = this.camera;
    this.bannerZone = this.measureBannerZone();

    // Deep space.
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#05070f');
    bg.addColorStop(0.55, '#0a0f24');
    bg.addColorStop(1, '#120a24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Nebulae, fixed to the world so they drift past as the ship flies.
    for (const n of this.nebulae) {
      const sx = n.x - cam.x;
      const sy = n.y - cam.y;
      if (sx < -n.r || sx > width + n.r || sy < -n.r || sy > height + n.r) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      g.addColorStop(0, `rgba(${n.color}, 0.26)`);
      g.addColorStop(1, `rgba(${n.color}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
    }

    // Stars, twinkling gently.
    for (const s of this.stars) {
      const sx = s.x - cam.x;
      const sy = s.y - cam.y;
      if (sx < 0 || sx > width || sy < 0 || sy > height) continue;
      const a = 0.45 + 0.4 * Math.sin(time * 1.4 + s.tw);
      ctx.fillStyle = s.warm ? `rgba(255, 230, 190, ${a})` : `rgba(220, 235, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawSectorGrid(ctx, cam);
    this.drawHomeStar(ctx, game, cam);
    for (const planet of game.map.planets) this.drawPlanet(ctx, game, planet, cam, time);
    this.drawRoute(ctx, game, cam);
    this.drawParticles(ctx, game, cam);
    this.drawShip(ctx, game, cam);
    if (game.scan) this.drawScanRing(ctx, game, cam, time);
  }

  drawHomeStar(ctx, game, cam) {
    const home = game.map.home;
    const sx = home.x - cam.x;
    const sy = home.y - cam.y;
    if (sx < -200 || sx > this.view.width + 200 || sy < -200 || sy > this.view.height + 200) return;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, home.radius * 3.2);
    glow.addColorStop(0, 'rgba(255, 190, 90, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 140, 60, 0.18)');
    glow.addColorStop(1, 'rgba(255, 140, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - home.radius * 3.2, sy - home.radius * 3.2, home.radius * 6.4, home.radius * 6.4);
    const body = ctx.createRadialGradient(sx - 10, sy - 12, 4, sx, sy, home.radius);
    body.addColorStop(0, '#fff3c8');
    body.addColorStop(0.55, '#ffc85e');
    body.addColorStop(1, '#e07f2e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(sx, sy, home.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.95)';
    ctx.font = '600 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HEARTH STAR', this.clampLabelX('HEARTH STAR', sx), sy + home.radius + 20);
    ctx.fillStyle = 'rgba(255, 220, 160, 0.7)';
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('refuel zone', this.clampLabelX('refuel zone', sx), sy + home.radius + 36);
  }

  drawPlanet(ctx, game, planet, cam, time) {
    const sx = planet.x - cam.x;
    const sy = planet.y - cam.y;
    if (sx < -120 || sx > this.view.width + 120 || sy < -120 || sy > this.view.height + 120) return;
    const kind = KINDS[planet.kind];
    const r = planet.radius;

    // Selection halo on the plotted course.
    if (game.selected === planet) {
      ctx.strokeStyle = 'rgba(127, 231, 255, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 12 + Math.sin(time * 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Decision ring on a scanned anomaly that waits for the pilot to
    // choose: study it or log it. It pulses so the choice reads on the
    // map itself, not only in the side panel.
    if (game.anomalyChoice && game.anomalyChoice.planet === planet) {
      ctx.strokeStyle = `rgba(216, 168, 255, ${0.55 + 0.35 * Math.sin(time * 3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 18 + Math.sin(time * 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Body with a light side and a dark side, so it reads as a sphere.
    const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
    g.addColorStop(0, kind.light);
    g.addColorStop(0.55, kind.body);
    g.addColorStop(1, kind.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    // Surface character per kind.
    if (planet.kind === 'gas') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(sx - r, sy + i * r * 0.38, r * 2, r * 0.16);
      ctx.fillStyle = 'rgba(120, 60, 20, 0.25)';
      ctx.beginPath();
      ctx.ellipse(sx + r * 0.25, sy + r * 0.15, r * 0.3, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Ring.
      ctx.strokeStyle = 'rgba(220, 190, 140, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    } else if (planet.kind === 'rocky') {
      const rng = makeRng(planet.seed);
      ctx.fillStyle = 'rgba(60, 30, 12, 0.35)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(sx + rng.range(-r, r) * 0.6, sy + rng.range(-r, r) * 0.6, rng.range(2, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (planet.kind === 'ice') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(sx, sy - r * 0.72, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy + r * 0.72, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.kind === 'ocean') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sx - r * 0.2, sy - r * 0.3, r * 0.5, r * 0.16, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(sx + r * 0.3, sy + r * 0.35, r * 0.42, r * 0.13, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.kind === 'anomaly') {
      ctx.strokeStyle = `rgba(230, 190, 255, ${0.5 + 0.3 * Math.sin(time * 2.4)})`;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(sx, sy, r * (0.35 + i * 0.22), time * 0.7 + i, time * 0.7 + i + 3.6);
        ctx.stroke();
      }
    } else if (planet.kind === 'station') {
      ctx.strokeStyle = '#e8eef4';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - r * 0.7, sy - r * 0.4, r * 1.4, r * 0.8);
      ctx.beginPath();
      ctx.moveTo(sx - r * 1.3, sy);
      ctx.lineTo(sx + r * 1.3, sy);
      ctx.stroke();
      ctx.fillStyle = '#ffd27f';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Name, and what a scan found, once it is known. Labels only draw
    // while the body is at least partly on screen, and the label centre
    // is clamped inside the view, so no name is ever cut at an edge.
    // While a scan runs on this world the labels drop a little, so the
    // scan ring never crosses them.
    const bodyOnScreen = sx + r > 0 && sx - r < this.view.width && sy + r > 0 && sy - r < this.view.height;
    const scanShift = game.scan && game.scan.planet === planet ? 20 : 0;
    if (bodyOnScreen) {
      const nameText = planet.name.toUpperCase();
      ctx.textAlign = 'center';
      ctx.fillStyle = planet.scanned ? 'rgba(140, 230, 170, 0.95)' : 'rgba(235, 242, 255, 0.92)';
      ctx.font = '600 13px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(nameText, this.clampLabelX(nameText, sx), sy + r + 18 + scanShift);
      ctx.fillStyle = 'rgba(180, 200, 230, 0.75)';
      ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
      const sub = planet.scanned
        ? `surveyed · ${planet.find.name}`
        : `${KINDS[planet.kind].label} · ${Math.round(distanceToHome(planet))}u out`;
      ctx.fillText(sub, this.clampLabelX(sub, sx), sy + r + 34 + scanShift);
    }

    // A small marker on the far, rare worlds so the eye is drawn outward.
    // While a scan runs on this world the marker stays off, so it never
    // crowds the scan ring or its percent text. It also stays off while
    // it would sit under the discovery banner.
    if (!planet.scanned && planet.rarity === 'rare' && bodyOnScreen
      && !(game.scan && game.scan.planet === planet)) {
      ctx.fillStyle = `rgba(255, 210, 127, ${0.65 + 0.3 * Math.sin(time * 3)})`;
      ctx.font = '13px ui-monospace, Menlo, Consolas, monospace';
      const rareText = '◆ rare signal';
      const rx = this.clampLabelX(rareText, sx);
      if (!this.labelUnderBanner(rareText, rx, sy - r - 12)) {
        ctx.fillText(rareText, rx, sy - r - 12);
      }
    }
  }

  drawRoute(ctx, game, cam) {
    if (!game.selected) return;
    const ship = game.ship;
    const target = game.selected;
    ctx.strokeStyle = 'rgba(127, 231, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.moveTo(ship.x - cam.x, ship.y - cam.y);
    ctx.lineTo(target.x - cam.x, target.y - cam.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // No mid route label for the world being scanned: its ring and percent
    // text already sit there, and a fuel figure on top would crowd them.
    if (game.scan && game.scan.planet === target) return;
    const mx = (ship.x + target.x) / 2 - cam.x;
    const my = (ship.y + target.y) / 2 - cam.y;
    // Same cost the planet card shows, so the two never disagree. The
    // label stays off when it would sit under the discovery banner: a
    // fuel figure hidden behind the banner reads as a missing one.
    const costText = `~${routeFuelCost(ship.x, ship.y, target.x, target.y)} fuel`;
    ctx.fillStyle = 'rgba(127, 231, 255, 0.9)';
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    if (this.labelUnderBanner(costText, mx, my - 8)) return;
    ctx.fillText(costText, mx, my - 8);
  }

  drawParticles(ctx, game, cam) {
    for (const p of game.particles) {
      const a = Math.max(0, p.life / p.max);
      ctx.fillStyle = `rgba(255, ${170 + Math.floor(60 * a)}, 90, ${a * 0.9})`;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, 2.6 * a + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawShip(ctx, game, cam) {
    const ship = game.ship;
    const sx = ship.x - cam.x;
    const sy = ship.y - cam.y;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle + Math.PI / 2);

    // Engine flame while burning.
    if (ship.thrusting) {
      const flick = 14 + Math.sin(performance.now() / 28) * 5;
      const flame = ctx.createLinearGradient(0, 10, 0, 10 + flick + 12);
      flame.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
      flame.addColorStop(0.5, 'rgba(255, 140, 60, 0.8)');
      flame.addColorStop(1, 'rgba(255, 90, 40, 0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-5, 10);
      ctx.lineTo(0, 10 + flick + 12);
      ctx.lineTo(5, 10);
      ctx.closePath();
      ctx.fill();
    }

    // Hull: a long survey dart with swept wings, cyan trim, lit cockpit.
    ctx.fillStyle = '#dfe8f2';
    ctx.strokeStyle = '#7fe7ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(6, 6);
    ctx.lineTo(13, 12);
    ctx.lineTo(5, 9);
    ctx.lineTo(0, 12);
    ctx.lineTo(-5, 9);
    ctx.lineTo(-13, 12);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#35c8f0';
    ctx.beginPath();
    ctx.arc(0, -6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ship label and fuel warning.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(235, 242, 255, 0.92)';
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('SS KESTREL', sx, sy + 30);
    if (ship.fuel < 25) {
      ctx.fillStyle = `rgba(255, 120, 90, ${0.7 + 0.3 * Math.sin(performance.now() / 200)})`;
      ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText('LOW FUEL — fly home to refuel', sx, sy + 46);
    }
  }

  drawScanRing(ctx, game, cam, time) {
    const scan = game.scan;
    const sx = scan.planet.x - cam.x;
    const sy = scan.planet.y - cam.y;
    const r = scan.planet.radius + 20 + Math.sin(time * 4) * 2;
    ctx.strokeStyle = 'rgba(127, 231, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd27f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * scan.progress);
    ctx.stroke();
    ctx.fillStyle = 'rgba(127, 231, 255, 0.95)';
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    // Percent text sits well above the ring, clear of the rare signal
    // marker and the planet labels below.
    const scanText = `SCANNING ${Math.round(scan.progress * 100)}%`;
    ctx.fillText(scanText, this.clampLabelX(scanText, sx), sy - r - 28);
  }
}

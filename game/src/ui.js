// ui.js — the ship's instruments: HUD, discovery log, planet card, banners.
//
// The HUD and log live in the DOM beside the canvas, so their text stays
// crisp at any size and reads at a glance in a screenshot: fuel, time, data
// and credits up top; every find written into the log down the side.

import { routeFuelCost } from './starmap.js';
import { SURVEY } from './game.js';

const $ = (id) => document.getElementById(id);

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Hud {
  constructor(game, onScan, onRestart) {
    this.game = game;
    this.onScan = onScan;
    this.onRestart = onRestart;
    this.lastLogSeq = -1;
    this.lastSelectedId = null;
    $('scan-button').addEventListener('click', () => onScan());
    $('restart-button').addEventListener('click', () => onRestart());
    $('title-begin').addEventListener('click', () => onScan('begin'));
    $('end-restart').addEventListener('click', () => onRestart());
  }

  update() {
    const g = this.game;
    // Top bar: fuel, time, data, credits.
    $('fuel-fill').style.width = `${Math.max(0, g.ship.fuel)}%`;
    $('fuel-fill').classList.toggle('low', g.ship.fuel < 25);
    $('fuel-text').textContent = `${Math.floor(g.ship.fuel)} / 100`;
    $('time-text').textContent = formatTime(g.timeLeft);
    $('time-text').classList.toggle('low', g.timeLeft < 60 && g.state === 'playing');
    $('data-text').textContent = `${g.data} / ${SURVEY.dataGoal}`;
    $('credits-text').textContent = `${g.credits} cr`;
    $('state-text').textContent =
      g.state === 'title' ? 'STANDBY' : g.state === 'playing' ? 'SURVEYING' : g.state === 'won' ? 'COMPLETE' : 'FAILED';

    // Discovery log, rebuilt whenever a line is added. The check is the
    // log's sequence counter, not its length: the log caps at 9 lines, so
    // its length stops changing once full and a length check would freeze
    // the display while new finds kept arriving.
    if (g.logSeq !== this.lastLogSeq) {
      this.lastLogSeq = g.logSeq;
      const list = $('log-list');
      list.innerHTML = '';
      if (g.log.length === 0) {
        const li = document.createElement('li');
        li.className = 'log-empty';
        li.textContent = 'No finds yet — scan a world to log it here.';
        list.appendChild(li);
      } else {
        for (const entry of g.log) {
          const li = document.createElement('li');
          const stamp = document.createElement('span');
          stamp.className = 'log-stamp';
          stamp.textContent = entry.stamp;
          li.appendChild(stamp);
          li.appendChild(document.createTextNode(entry.text));
          list.appendChild(li);
        }
      }
    }

    // Planet card: the selected world, its find status and the scan button.
    const card = $('planet-card');
    const planet = g.selected;
    if (planet && planet.id !== this.lastSelectedId) {
      this.lastSelectedId = planet.id;
    } else if (!planet) {
      this.lastSelectedId = null;
    }
    if (!planet) {
      card.classList.add('hidden');
    } else {
      card.classList.remove('hidden');
      $('planet-name').textContent = planet.name.toUpperCase();
      $('planet-kind').textContent = planet.kind === 'station'
        ? 'Derelict station'
        : `${planet.kind[0].toUpperCase()}${planet.kind.slice(1)} world`;
      $('planet-find').textContent = planet.scanned
        ? `Surveyed: ${planet.find.name} (+${planet.find.data} data)`
        : planet.rarity === 'rare' ? 'Strong signal — something rare is here' : 'Unscanned — signal unknown';
      $('planet-cost').textContent = `Route ≈ ${routeFuelCost(g.ship.x, g.ship.y, planet.x, planet.y)} fuel`;
      const btn = $('scan-button');
      btn.disabled = planet.scanned || g.state !== 'playing';
      btn.textContent = planet.scanned ? 'SURVEYED ✓' : 'SCAN [E]';
    }

    // Banner: the moment a discovery lands.
    const banner = $('banner');
    if (g.banner) {
      banner.className = `banner ${g.banner.tone}`;
      $('banner-title').textContent = g.banner.title;
      $('banner-detail').textContent = g.banner.detail;
    } else {
      banner.className = 'banner hidden';
    }

    // Title and end overlays.
    $('title-screen').classList.toggle('hidden', g.state !== 'title');
    const end = $('end-screen');
    end.classList.toggle('hidden', g.state !== 'won' && g.state !== 'lost');
    if (g.state === 'won') {
      $('end-title').textContent = 'SURVEY COMPLETE';
      $('end-title').className = 'end-good';
      $('end-detail').textContent =
        `The Kestrel banked ${g.data} survey data and ${g.credits} credits with ${formatTime(g.timeLeft)} left on the clock. The cartographers are delighted.`;
    } else if (g.state === 'lost') {
      $('end-title').textContent = 'SURVEY FAILED';
      $('end-title').className = 'end-bad';
      $('end-detail').textContent = `${g.loseReason} The Kestrel logged ${g.data} data and ${g.credits} credits before the end.`;
    }
    $('end-stats').textContent = `DATA ${g.data} / ${SURVEY.dataGoal}   ·   CREDITS ${g.credits}   ·   WORLDS SURVEYED ${g.map.planets.filter((p) => p.scanned).length} / ${g.map.planets.length}`;
  }
}

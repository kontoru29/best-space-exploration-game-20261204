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
  constructor(game, onScan, onRestart, onChoice) {
    this.game = game;
    this.onScan = onScan;
    this.onRestart = onRestart;
    this.onChoice = onChoice;
    this.lastLogSeq = -1;
    this.lastSelectedId = null;
    this.lastChoice = null; // the anomaly choice the panel last showed
    $('scan-button').addEventListener('click', () => onScan());
    $('restart-button').addEventListener('click', () => onRestart());
    $('title-begin').addEventListener('click', () => onScan('begin'));
    $('end-restart').addEventListener('click', () => onRestart());
    $('study-button').addEventListener('click', () => onChoice(true));
    $('log-button').addEventListener('click', () => onChoice(false));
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
    // While an anomaly waits for a decision the card steps aside, so the
    // choice panel, the log and the manual all fit in the side column.
    const card = $('planet-card');
    const planet = g.selected;
    if (g.anomalyChoice) {
      card.classList.add('hidden');
      this.lastSelectedId = planet ? planet.id : null;
    } else if (!planet) {
      card.classList.add('hidden');
      this.lastSelectedId = null;
    } else {
      if (planet.id !== this.lastSelectedId) this.lastSelectedId = planet.id;
      card.classList.remove('hidden');
      $('planet-name').textContent = planet.name.toUpperCase();
      $('planet-kind').textContent = planet.kind === 'station'
        ? 'Derelict station'
        : `${planet.kind[0].toUpperCase()}${planet.kind.slice(1)} world`;
      $('planet-find').textContent = planet.scanned
        ? `Surveyed: ${planet.find.name} (+${planet.find.data} data)`
        : planet.kind === 'anomaly'
          ? 'Anomaly — scanning it ends with a choice: study or log'
          : planet.rarity === 'rare' ? 'Strong signal — something rare is here' : 'Unscanned — signal unknown';
      $('planet-cost').textContent = `Route ≈ ${routeFuelCost(g.ship.x, g.ship.y, planet.x, planet.y)} fuel`;
      const btn = $('scan-button');
      btn.disabled = planet.scanned || g.state !== 'playing';
      btn.textContent = planet.scanned ? 'SURVEYED ✓' : 'SCAN [E]';
    }

    // Anomaly decision panel: shown while a scanned anomaly waits for
    // the pilot to choose study or log. The text is filled when the
    // choice opens, so the panel always names the world in front of
    // the pilot and the exact cost of the deep look.
    const panel = $('choice-panel');
    const choice = g.anomalyChoice;
    if (!choice) {
      panel.classList.add('hidden');
      this.lastChoice = null;
    } else {
      panel.classList.remove('hidden');
      if (this.lastChoice !== choice) {
        this.lastChoice = choice;
        $('choice-title').textContent = `${choice.planet.name} — ${choice.find.name}`;
        $('choice-detail').textContent =
          `Study it: +${SURVEY.studyBonusData} data for ${SURVEY.studyFuelCost} fuel and ${SURVEY.studyTimeCost} seconds. ` +
          `Log it: no extra cost.`;
        $('study-button').textContent = 'STUDY IT [1]';
        $('log-button').textContent = 'LOG IT [2]';
      }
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

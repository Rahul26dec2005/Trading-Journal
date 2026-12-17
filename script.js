'use strict';

const STORAGE_KEYS = {
  journal: 'edgewise-journal-v1',
  checklist: 'edgewise-checklist-v1'
};

// Contract sizes are conventional display assumptions; confirm your broker's specifications.
const MARKETS = {
  EURUSD: { label: 'EUR / USD', unit: 'PIPS', pointSize: 0.0001, contract: 100000, spec: '100,000 units / lot', step: 0.01, note: 'Pip size: 0.0001 · 1 lot = 100,000 units' },
  XAUUSD: { label: 'XAU / USD', unit: 'POINTS', pointSize: 0.01, contract: 100, spec: '100 oz / lot', step: 0.01, note: 'Point size: $0.01 · 1 lot = 100 oz' },
  BTCUSD: { label: 'BTC / USD', unit: 'POINTS', pointSize: 1, contract: 1, spec: '1 BTC / lot', step: 0.001, note: 'Point size: $1 · 1 lot = 1 BTC' },
  ETHUSD: { label: 'ETH / USD', unit: 'POINTS', pointSize: 1, contract: 1, spec: '1 ETH / lot', step: 0.001, note: 'Point size: $1 · 1 lot = 1 ETH' }
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
let tradeDirection = 'long';
let toastTimer;

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.warn(`Could not read ${key} from localStorage.`, error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`Could not save ${key} to localStorage.`, error);
    showToast('Could not save locally. Check your browser storage settings.');
    return false;
  }
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function updateDate() {
  $('#today-label').textContent = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase();
}

function setTab(tabName) {
  const titles = { calculator: 'RISK CALCULATOR', journal: 'TRADE JOURNAL', checklist: 'PRE-TRADE CHECKLIST' };
  $$('.side-link').forEach(button => {
    const active = button.dataset.tab === tabName;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $$('.view').forEach(view => {
    const active = view.id === `${tabName}-view`;
    view.classList.toggle('active', active);
    view.hidden = !active;
  });
  $('#topbar-section').textContent = titles[tabName];
}

function updateMarketDetails() {
  const market = MARKETS[$('#market-pair').value];
  $('#distance-unit').textContent = market.unit;
  $('#pair-note').textContent = market.note;
  $('#stop-distance').step = market.pointSize;
  $('#stop-distance').placeholder = market.unit === 'PIPS' ? 'e.g. 25' : 'e.g. 250';
  updatePositionSize();
}

function updatePositionSize() {
  const market = MARKETS[$('#market-pair').value];
  const balance = Number($('#account-balance').value);
  const riskPercent = Number($('#risk-percent').value);
  const stopDistance = Number($('#stop-distance').value);
  const riskBudget = balance * riskPercent / 100;
  const riskPerLot = stopDistance * market.pointSize * market.contract;
  const lotSize = riskPerLot > 0 ? riskBudget / riskPerLot : 0;
  const valid = balance > 0 && riskPercent > 0 && riskPercent <= 100 && stopDistance > 0 && Number.isFinite(lotSize);

  $('#lot-size').textContent = valid ? lotSize.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 }) : '—';
  $('#risk-amount').textContent = valid ? money.format(riskBudget) : '—';
  $('#risk-percent-label').textContent = valid ? `${riskPercent.toFixed(2)}% of account` : 'Enter valid values';
  $('#risk-per-lot').textContent = stopDistance > 0 ? money.format(riskPerLot) : '—';
  $('#contract-spec').textContent = market.spec;
  $('#risk-percent').setCustomValidity(riskPercent > 100 ? 'Risk percentage cannot exceed 100%.' : '');
}

function setDirection(direction) {
  tradeDirection = direction;
  $$('.direction-button').forEach(button => {
    const selected = button.dataset.direction === direction;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  updateRiskReward();
}

function updateRiskReward() {
  const entry = Number($('#rr-entry').value);
  const stop = Number($('#rr-stop').value);
  const target = Number($('#rr-target').value);
  const hasValues = $('#rr-entry').value !== '' && $('#rr-stop').value !== '' && $('#rr-target').value !== '';
  const risk = Math.abs(entry - stop);
  const reward = tradeDirection === 'long' ? target - entry : entry - target;
  const correctStop = tradeDirection === 'long' ? stop < entry : stop > entry;
  const correctTarget = reward > 0;
  const valid = hasValues && entry > 0 && risk > 0 && reward > 0 && correctStop;

  $('#rr-ratio').textContent = valid ? `${(reward / risk).toFixed(2)}` : '—';
  $('#rr-potential').textContent = valid ? `${(reward / risk).toFixed(2)}R` : '—';
  $('#rr-visual').style.opacity = valid ? '1' : '.35';
  if (!hasValues) $('#rr-hint').textContent = 'Enter entry, stop, and target prices to calculate your setup.';
  else if (!correctStop) $('#rr-hint').textContent = `For a ${tradeDirection}, the stop loss should be ${tradeDirection === 'long' ? 'below' : 'above'} your entry.`;
  else if (!correctTarget) $('#rr-hint').textContent = 'The target should be beyond your entry in the trade direction.';
  else $('#rr-hint').textContent = `A $1 risk aims for $${(reward / risk).toFixed(2)} in reward. Check that the setup fits your plan.`;
}

function loadTrades() {
  const saved = readStorage(STORAGE_KEYS.journal, []);
  return Array.isArray(saved) ? saved.filter(trade => trade && typeof trade.id === 'string') : [];
}

let trades = loadTrades();

function renderJournal() {
  const rows = $('#trade-rows');
  rows.replaceChildren();
  const wins = trades.filter(trade => Number(trade.pnl) > 0).length;
  const closedTrades = trades.filter(trade => Number(trade.pnl) !== 0).length;
  const totalPnl = trades.reduce((total, trade) => total + (Number(trade.pnl) || 0), 0);
  $('#total-trades').textContent = String(trades.length);
  $('#win-rate').textContent = closedTrades ? String(Math.round(wins / closedTrades * 100)) : '0';
  $('#total-pnl').textContent = money.format(totalPnl);
  $('#total-pnl').style.color = totalPnl > 0 ? 'var(--green)' : totalPnl < 0 ? 'var(--red)' : '';
  $('#trade-count-label').textContent = `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'} recorded`;
  $('#empty-state').hidden = trades.length > 0;

  [...trades].reverse().forEach(trade => {
    const row = document.createElement('tr');
    const pair = document.createElement('td');
    pair.className = 'pair-cell';
    pair.textContent = trade.pair;
    row.append(pair);

    const type = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = `type-pill${trade.type === 'Sell' ? ' sell' : ''}`;
    pill.textContent = trade.type === 'Sell' ? 'SELL' : 'BUY';
    type.append(pill);
    row.append(type);

    const values = [trade.entry, trade.stop || '—', trade.target || '—'];
    values.forEach(value => {
      const cell = document.createElement('td');
      cell.textContent = value === '—' ? value : Number(value).toLocaleString('en-US', { maximumFractionDigits: 8 });
      row.append(cell);
    });
    const pnl = document.createElement('td');
    pnl.className = Number(trade.pnl) > 0 ? 'pnl-positive' : Number(trade.pnl) < 0 ? 'pnl-negative' : '';
    pnl.textContent = `${Number(trade.pnl) > 0 ? '+' : ''}${money.format(Number(trade.pnl) || 0)}`;
    row.append(pnl);

    const notes = document.createElement('td');
    notes.className = 'notes-cell';
    notes.textContent = trade.notes || '—';
    notes.title = trade.notes || '';
    row.append(notes);

    const action = document.createElement('td');
    const remove = document.createElement('button');
    remove.className = 'delete-button';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${trade.pair} ${trade.type} trade`);
    remove.addEventListener('click', () => deleteTrade(trade.id));
    action.append(remove);
    row.append(action);
    rows.append(row);
  });
}

function handleJournalSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const trade = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    pair: $('#journal-pair').value,
    type: $('#journal-type').value,
    entry: $('#journal-entry').value,
    stop: $('#journal-stop').value,
    target: $('#journal-target').value,
    pnl: $('#journal-pnl').value,
    notes: $('#journal-notes').value.trim(),
    createdAt: new Date().toISOString()
  };
  trades.push(trade);
  if (writeStorage(STORAGE_KEYS.journal, trades)) {
    renderJournal();
    form.reset();
    showToast('Trade added to your journal.');
  } else {
    trades.pop();
  }
}

function deleteTrade(id) {
  const previous = trades;
  trades = trades.filter(trade => trade.id !== id);
  if (writeStorage(STORAGE_KEYS.journal, trades)) {
    renderJournal();
    showToast('Trade removed from your journal.');
  } else {
    trades = previous;
  }
}

function updateChecklist() {
  const boxes = $$('#checklist-items input[type="checkbox"]');
  const state = Object.fromEntries(boxes.map(box => [box.dataset.check, box.checked]));
  const complete = boxes.filter(box => box.checked).length;
  const percent = boxes.length ? Math.round(complete / boxes.length * 100) : 0;
  $('#progress-ring').style.background = `conic-gradient(var(--green) ${percent}%, #29323b ${percent}%)`;
  $('#progress-ring').setAttribute('aria-label', `${percent}% complete`);
  $('#progress-percent').textContent = `${percent}%`;
  writeStorage(STORAGE_KEYS.checklist, state);
}

function restoreChecklist() {
  const state = readStorage(STORAGE_KEYS.checklist, {});
  $$('#checklist-items input[type="checkbox"]').forEach(box => {
    box.checked = Boolean(state[box.dataset.check]);
  });
  const boxes = $$('#checklist-items input[type="checkbox"]');
  const complete = boxes.filter(box => box.checked).length;
  const percent = boxes.length ? Math.round(complete / boxes.length * 100) : 0;
  $('#progress-ring').style.background = `conic-gradient(var(--green) ${percent}%, #29323b ${percent}%)`;
  $('#progress-ring').setAttribute('aria-label', `${percent}% complete`);
  $('#progress-percent').textContent = `${percent}%`;
}

function initialize() {
  updateDate();
  $$('.side-link').forEach(button => button.addEventListener('click', () => setTab(button.dataset.tab)));
  ['account-balance', 'risk-percent', 'stop-distance'].forEach(id => $(`#${id}`).addEventListener('input', updatePositionSize));
  $('#market-pair').addEventListener('change', updateMarketDetails);
  ['rr-entry', 'rr-stop', 'rr-target'].forEach(id => $(`#${id}`).addEventListener('input', updateRiskReward));
  $$('.direction-button').forEach(button => button.addEventListener('click', () => setDirection(button.dataset.direction)));
  $('#journal-form').addEventListener('submit', handleJournalSubmit);
  $$('#checklist-items input[type="checkbox"]').forEach(box => box.addEventListener('change', updateChecklist));
  $('#reset-checklist').addEventListener('click', () => {
    $$('#checklist-items input[type="checkbox"]').forEach(box => { box.checked = false; });
    updateChecklist();
    showToast('Checklist reset. Your progress is saved.');
  });
  updateMarketDetails();
  updateRiskReward();
  renderJournal();
  restoreChecklist();
}

document.addEventListener('DOMContentLoaded', initialize);

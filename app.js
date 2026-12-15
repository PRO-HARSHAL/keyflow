const get = id => document.getElementById(id);
const input = get('entry'), area = get('area'), passage = get('passage');
const letters = passage.getElementsByTagName('em');

const words = `the sun rises over a quiet lake as morning light fills each room we can
learn new things every day with small steps keep your eyes on this line and let both
hands move at their own pace from here you will find more time to think about what
comes next soft wind blows through tall trees along an old path home birds fly across
blue skies while friends play music near water jump quick brown fox zebra garden
bright calm river world words space book write build dream focus work type simple
kind start again practice makes better never give up just take one deep breath
before you begin`.split(/\s+/);

const usedPassages = new Set();
const sessionScores = [];
const scorePrefix = 'keyflowScore:';
const isScore = key => key === 'keyflowScores' || key.startsWith(scorePrefix);
const warn = message => get('warning').textContent = message;
let duration = parseInt(get('modes').querySelector('[aria-pressed=true]').textContent);
let mixed = false, drillIndex = 0;
let practiceKeys = [], scores = [];
let typed, missed, attempts, hits, correct, start, timer;

// Each test gets a separate key so tabs can't overwrite one another.
function save(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch { warn('Changes could only be saved for this session.'); }
}
function validScore(run) {
  return run && [15, 30, 60].includes(run.duration) &&
    Number.isFinite(run.date) && Math.abs(run.date) <= 8.64e15 &&
    Number.isFinite(run.wpm) && run.wpm >= 0 &&
    Number.isFinite(run.accuracy) && run.accuracy >= 0 && run.accuracy <= 100 &&
    (run.mixed === undefined || typeof run.mixed === 'boolean') &&
    (run.practice === undefined || typeof run.practice === 'boolean') &&
    run.missed && typeof run.missed === 'object' && !Array.isArray(run.missed) &&
    Object.entries(run.missed).every(([key, count]) =>
      key.length === 1 && Number.isSafeInteger(count) && count > 0);
}
function readScores() {
  const runs = sessionScores.slice();
  try {
    for (const key of Object.keys(localStorage).filter(isScore)) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(key)); }
      catch { saved = null; }
      // Old scores are stored together, new ones individually.
      const list = key === 'keyflowScores' && Array.isArray(saved) ? saved : [saved];
      for (const run of list) {
        if (validScore(run)) runs.push(run);
        else warn('Skipped damaged scores.');
      }
    }
  } catch { warn('Could not load saved scores.'); }
  return runs.sort((a, b) => a.date - b.date);
}
function recordScore(run) {
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  if (!save(scorePrefix + id, JSON.stringify(run))) sessionScores.push(run);
  scores.push(run);
}

function append(parent, tag, text = '', first = false) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.insertBefore(element, first ? parent.firstChild : null);
  return element;
}

const pick = list => list[Math.floor(Math.random() * list.length)];
function nextPassage() {
  if (usedPassages.size === passages.length) usedPassages.clear();
  const fresh = passages.filter(text => !usedPassages.has(text));
  const key = practiceKeys[drillIndex];
  if (key) drillIndex = (drillIndex + 1) % practiceKeys.length;
  const matches = key ? fresh.filter(text => text.includes(key)) : fresh;
  const text = pick(matches.length ? matches : fresh);
  usedPassages.add(text);
  return text;
}
function addWords() {
  const batch = [];
  if (mixed) {
    while (batch.length < 60) batch.push(...nextPassage().split(' '));
  } else {
    const spaces = practiceKeys.includes(' ');
    const focused = words.filter(word => practiceKeys.some(key =>
      key === ' ' ? word.length <= 3 : word.includes(key)
    ));
    while (batch.length < 60) {
      const drill = focused.length && (spaces || Math.random() < 0.8);
      batch.push(pick(drill ? focused : words));
    }
  }
  for (const word of batch) {
    const group = append(passage, 'span');
    for (const char of word + ' ') append(group, 'em', char);
  }
}

function reset() {
  clearInterval(timer);
  start = null;
  correct = hits = attempts = drillIndex = 0;
  missed = {};
  input.value = typed = '';
  area.hidden = false;
  get('result').textContent = '';
  usedPassages.clear();
  passage.replaceChildren();
  addWords();
  positionPassage();
  display(0);
  dashboard();
  input.focus({ preventScroll: true });
  showHint();
}
function showHint() {
  let hint = mixed ? 'Match capitals, numbers and punctuation' : 'Start typing to begin';
  if (area.hidden) hint = 'Test complete';
  else if (document.activeElement !== input) hint = 'Click the passage to focus';
  else if (start !== null) hint = 'Keep typing · Backspace to correct';
  else if (practiceKeys.length) hint = 'Start typing to practise ' + labels(practiceKeys);
  get('hint').textContent = hint;
}

function display(seconds) {
  const wpm = seconds ? Math.round(correct / 5 * 60 / seconds) : 0;
  const percent = attempts ? 100 * hits / attempts : 0;
  let accuracy = Math.round(percent);
  if (hits < attempts && accuracy === 100) accuracy = Math.min(99.9, Math.round(percent * 10) / 10);
  get('clock').textContent = Math.ceil(duration - seconds);
  get('speed').textContent = wpm;
  get('accuracy').textContent = attempts ? accuracy : '—';
  return { wpm, accuracy, correct };
}
function tick() {
  if (start === null || area.hidden) return;
  const elapsed = (performance.now() - start) / 1000;
  const stats = display(Math.min(duration, elapsed));
  if (elapsed < duration) return;

  clearInterval(timer);
  area.hidden = true;
  const practice = practiceKeys.length > 0;
  recordScore({ ...stats, duration, mixed, missed, practice, date: Date.now() });
  const title = practice ? 'Drill complete!' : 'Time’s up!';
  get('result').textContent = `${title} ${scoreLabel(stats)} accuracy. ` +
    `${stats.correct} correct characters. ${topKeys(missed)}`;
  showHint();
  dashboard();
}

function positionPassage() {
  if (area.hidden) return;
  const cursor = letters[typed.length];
  cursor.className = 'cursor';
  const line = parseFloat(getComputedStyle(area).lineHeight);
  const shift = Math.max(0, cursor.offsetTop - letters[0].offsetTop - line);
  passage.style.transform = `translateY(-${shift}px)`;
}
function revealPassage() {
  if (area.hidden || document.activeElement !== input) return;
  const top = window.visualViewport?.offsetTop ?? 0;
  const bottom = top + (window.visualViewport?.height ?? innerHeight);
  if (get('clock').getBoundingClientRect().top < top || area.getBoundingClientRect().bottom > bottom) {
    area.scrollIntoView({ block: 'center' });
  }
}

function countKey(counts, key, amount = 1) {
  counts[key] = (counts[key] || 0) + amount;
}

input.oninput = () => {
  tick();
  const value = input.value;
  const index = typed.length;
  if (area.hidden || value === typed) return;

  if (typed.startsWith(value)) {
    // Deleting a word removes its WPM credit but keeps the attempts.
    for (let i = value.length; i <= index; i++) {
      if (letters[i].className === 'right') correct--;
      letters[i].className = '';
    }
  } else if (value.startsWith(typed) && value.length === index + 1) {
    if (start === null) {
      start = performance.now();
      timer = setInterval(tick, 100);
      showHint();
    }
    const expected = letters[index].textContent;
    const right = value[index] === expected;
    letters[index].className = right ? 'right' : 'wrong';
    attempts++;
    if (right) { correct++; hits++; }
    else countKey(missed, expected);
  } else {
    input.value = typed;
    return;
  }
  typed = value;
  if (letters.length - typed.length < 80) addWords();
  positionPassage();
  tick();
};

const scoreLabel = run => `${run.wpm} WPM · ${run.accuracy}%`;
const keyLabel = key => key === ' ' ? 'Space' : key;
const labels = keys => keys.map(keyLabel).join(', ');
const weakest = counts => Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3);
function topKeys(counts, keys = weakest(counts)) {
  if (!keys.length) return 'No missed keys.';
  return 'Most missed · ' + keys.map(k => `${keyLabel(k)} ×${counts[k]}`).join(', ');
}

function dashboard() {
  const history = get('history');
  history.replaceChildren();
  const counts = {}, speeds = [];
  for (const run of scores) {
    if (run.duration !== duration || Boolean(run.mixed) !== mixed) continue;
    const date = new Date(run.date).toLocaleString();
    append(history, 'div', `${date} · ${scoreLabel(run)}${run.practice ? ' · Drill' : ''}`, true);
    if (run.practice) continue;
    speeds.push(run.wpm);
    for (const key in run.missed) countKey(counts, key, run.missed[key]);
  }
  const best = Math.max(0, ...speeds);
  get('best').textContent = `${duration}s · ${speeds.length} tests · Best ${best} WPM`;
  const keys = weakest(counts);
  get('misses').textContent = speeds.length ? topKeys(counts, keys) : 'Darker red marks more frequent mistakes.';
  showPractice(keys);
  showKeyboard(counts);
  showChart(speeds.slice(-20));
}
function showPractice(keys) {
  const drill = get('practice');
  const active = practiceKeys.length > 0;
  drill.disabled = !active && !keys.length;
  drill.textContent = active ? 'Return to standard test' : 'Practise weak keys';
  let hint = 'Finish a test with a mistake to unlock practice.';
  if (keys.length) hint = `Focus on ${labels(keys)}.`;
  if (active) hint = `Drill: ${labels(practiceKeys)}. Standard rankings stay separate.`;
  get('practiceInfo').textContent = hint;
  drill.onclick = () => {
    practiceKeys = active ? [] : keys;
    reset();
    revealPassage();
  };
}

function showKeyboard(counts) {
  const keyboard = get('keyboard');
  keyboard.replaceChildren();
  const totals = {};
  for (const key in counts) countKey(totals, key.toLowerCase(), counts[key]);
  const peak = Math.max(1, ...Object.values(totals));
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const layout = mixed ? ['1234567890', ...rows, ",.'?!:%-", ' '] : [...rows, ' '];
  for (const row of layout) {
    const group = append(keyboard, 'div');
    for (const key of row) {
      const tile = append(group, 'span', key === ' ' ? 'space' : key);
      const misses = totals[key] || 0;
      tile.title = `${tile.textContent} · ${misses} misses`;
      if (misses) tile.style.background = `rgba(229,66,85,${0.22 + 0.57 * misses / peak})`;
    }
  }
}

function showChart(data) {
  window.Chart?.getChart('chart')?.destroy();
  get('plot').hidden = !data.length;
  get('empty').hidden = Boolean(data.length);
  if (!data.length) return;
  const canvas = get('chart');
  const color = getComputedStyle(document.body).getPropertyValue('--accent');
  if (!window.Chart) return drawOffline(canvas, data, color);
  const series = { label: 'WPM', data, borderColor: color, backgroundColor: color };
  new Chart(canvas, {
    type: 'line',
    data: { labels: data.map((_, i) => i + 1), datasets: [series] },
    options: {
      maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}
function drawOffline(canvas, data, color) {
  canvas.width = 620;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.font = '18px Segoe UI';
  ctx.textAlign = 'center';
  const peak = Math.max(1, ...data);
  data.forEach((score, i) => {
    const x = data.length === 1 ? 310 : 24 + i * 572 / (data.length - 1);
    const y = 180 - 140 * score / peak;
    ctx.lineTo(x, y);
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.fillText(score, x, y - 12);
  });
  ctx.stroke();
}

input.onpaste = input.ondrop = event => event.preventDefault();
input.onfocus = input.onclick = () => {
  input.setSelectionRange(typed.length, typed.length);
  showHint();
};
input.onblur = showHint;
input.onkeydown = ({ key }) => !key.startsWith('Arrow') && key !== 'Home' && key !== 'End';
document.onkeydown = event => { if (event.key === 'Escape') reset(); };
get('restart').onclick = reset;

get('modes').onclick = get('formats').onclick = event => {
  const button = event.target;
  if (button.tagName !== 'BUTTON') return;
  for (const choice of event.currentTarget.children) choice.ariaPressed = choice === button;
  if (event.currentTarget.id === 'modes') duration = parseInt(button.textContent);
  else mixed = button.id === 'mixed';
  practiceKeys = [];
  reset();
};

window.onresize = () => { positionPassage(); revealPassage(); };
window.visualViewport?.addEventListener('resize', revealPassage);
window.onstorage = ({ key }) => {
  if (key !== null && !isScore(key)) return;
  scores = readScores();
  dashboard();
};

const theme = get('theme');
function setTheme(light) {
  document.body.classList.toggle('light', light);
  theme.textContent = light ? '☾ Dark' : '☀ Light';
}
theme.onclick = () => {
  const light = !document.body.classList.contains('light');
  setTheme(light);
  save('keyflowTheme', light ? 'light' : 'dark');
  dashboard();
  if (!area.hidden) input.focus({ preventScroll: true });
};

try { setTheme(localStorage.getItem('keyflowTheme') === 'light'); }
catch { setTheme(false); warn('Could not load saved settings.'); }
scores = readScores();
get('charts').onload = dashboard;
reset();

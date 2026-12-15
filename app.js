const get = id => document.getElementById(id);
const input = get('entry');
const area = get('area');
const passage = get('passage');
const letters = passage.getElementsByTagName('em');

const words = `the sun rises over a quiet lake as morning light fills each room we can
learn new things every day with small steps keep your eyes on this line and let both
hands move at their own pace from here you will find more time to think about what
comes next soft wind blows through tall trees along an old path home birds fly across
blue skies while friends play music near water jump quick brown fox zebra garden
bright calm river world words space book write build dream focus work type simple
kind start again practice makes better never give up just take one deep breath
before you begin`.split(/\s+/);

let duration = 30;
let mixed = false; // Keep the original mode flag for saved scores.
const usedPassages = new Set();
let drillIndex = 0;
let practiceKeys = [];
let scores = [];
const scorePrefix = 'keyflowScore:';
const sessionScores = [];
let chart;
let target, typed, missed, correct, attempts, hits, start, timer;

function save(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    get('warning').textContent = 'Changes could only be saved for this session.';
    return false;
  }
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
    for (const key of Object.keys(localStorage)) {
      if (key !== 'keyflowScores' && !key.startsWith(scorePrefix)) continue;
      let saved;
      try {
        saved = JSON.parse(localStorage.getItem(key));
      } catch {
        saved = null;
      }
      // The original history is one array. New tests each have their own entry.
      const entries = key === 'keyflowScores' && Array.isArray(saved) ? saved : [saved];
      for (const run of entries) {
        if (validScore(run)) runs.push(run);
        else get('warning').textContent = 'Skipped damaged scores.';
      }
    }
  } catch {
    get('warning').textContent = 'Could not load saved scores.';
  }
  return runs.sort((a, b) => a.date - b.date);
}

function recordScore(run) {
  // Separate keys prevent simultaneous finishes in different tabs from overwriting each other.
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  if (!save(scorePrefix + id, JSON.stringify(run))) sessionScores.push(run);
  scores.push(run);
}

window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== 'keyflowScores' && !event.key.startsWith(scorePrefix)) return;
  scores = readScores();
  dashboard();
});

function append(parent, tag, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function nextPassage() {
  const key = practiceKeys[drillIndex];
  if (key) drillIndex = (drillIndex + 1) % practiceKeys.length;

  // Use fresh passages first, even when a rare key has only one match.
  if (usedPassages.size === passages.length) usedPassages.clear();
  const fresh = passages.filter(text => !usedPassages.has(text));
  const matches = key ? fresh.filter(text => text.includes(key)) : fresh;
  const text = pick(matches.length ? matches : fresh);
  usedPassages.add(text);
  return text;
}

function nextBatch() {
  if (mixed) {
    const batch = [];
    while (batch.length < 60) batch.push(...nextPassage().split(' '));
    return batch;
  }

  // Short words give more chances to type spaces.
  const spaces = practiceKeys.includes(' ');
  const focused = words.filter(word => practiceKeys.some(key =>
    key === ' ' ? word.length <= 3 : word.includes(key)
  ));
  return Array.from({ length: 60 }, () => {
    const drill = focused.length && (spaces || Math.random() < 0.8);
    return pick(drill ? focused : words);
  });
}

function addWords() {
  for (const word of nextBatch()) {
    const group = append(passage, 'span');
    for (const char of word + ' ') append(group, 'em', char);
    target += word + ' ';
  }
}

function reset() {
  clearInterval(timer);
  for (const choice of get('modes').children) {
    choice.ariaPressed = parseInt(choice.textContent) === duration;
  }
  get('mixed').ariaPressed = mixed;
  get('formats').firstElementChild.ariaPressed = !mixed;
  start = null;
  correct = hits = attempts = 0;
  missed = {};
  input.value = typed = target = '';
  area.hidden = false;
  get('result').textContent = '';
  usedPassages.clear();
  drillIndex = 0;
  passage.replaceChildren();
  addWords();
  passage.style.transform = '';
  letters[0].className = 'cursor';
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
  const accuracy = hits < attempts && percent >= 99.5
    ? Math.min(99.9, Math.round(percent * 10) / 10)
    : Math.round(percent);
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
  get('result').textContent = `${title} ${stats.wpm} WPM · ${stats.accuracy}% accuracy. ` +
    `${correct} correct characters. ${topKeys(missed)}`;
  showHint();
  dashboard();
}

function positionPassage() {
  if (area.hidden) return;
  const line = parseFloat(getComputedStyle(area).lineHeight);
  const shift = Math.max(0, letters[typed.length].offsetTop - letters[0].offsetTop - line);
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

window.addEventListener('resize', () => {
  positionPassage();
  revealPassage();
});
window.visualViewport?.addEventListener('resize', revealPassage);

input.oninput = () => {
  tick();
  if (area.hidden) return;
  const value = input.value;
  if (value === typed) return;
  const index = typed.length;

  // Backspace and Ctrl+Backspace remove credit but keep the original attempts.
  if (typed.startsWith(value)) {
    letters[index].className = '';
    for (let i = value.length; i < index; i++) {
      if (typed[i] === target[i]) correct--;
      letters[i].className = '';
    }
  } else if (value.startsWith(typed) && value.length === index + 1) {
    if (start === null) {
      start = performance.now();
      timer = setInterval(tick, 100);
      showHint();
    }
    attempts++;
    const expected = target[index];
    if (value[index] === expected) {
      correct++;
      hits++;
      letters[index].className = 'right';
    } else {
      missed[expected] = (missed[expected] || 0) + 1;
      letters[index].className = 'wrong';
    }
  } else {
    input.value = typed;
    return;
  }
  typed = value;
  if (target.length - typed.length < 80) addWords();
  letters[typed.length].className = 'cursor';
  positionPassage();
  tick();
};

const keyLabel = key => key === ' ' ? 'Space' : key;
const labels = keys => keys.map(keyLabel).join(', ');

function weakest(counts) {
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3);
}

function topKeys(counts, keys = weakest(counts)) {
  if (!keys.length) return 'No missed keys.';
  return 'Most missed · ' + keys.map(k => `${keyLabel(k)} ×${counts[k]}`).join(', ');
}

function dashboard() {
  const history = get('history');
  history.replaceChildren();
  const counts = {};
  const speeds = [];
  let best = 0;
  for (const run of scores) {
    if (run.duration !== duration || Boolean(run.mixed) !== mixed) continue;
    const row = document.createElement('div');
    const date = new Date(run.date).toLocaleString();
    row.textContent = `${date} · ${run.wpm} WPM · ${run.accuracy}%${run.practice ? ' · Drill' : ''}`;
    history.prepend(row);
    if (run.practice) continue;
    speeds.push(run.wpm);
    best = Math.max(best, run.wpm);
    for (const k in run.missed) counts[k] = (counts[k] || 0) + run.missed[k];
  }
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
  // A and a share one physical key. Drills still use the exact character.
  const totals = {};
  for (const char in counts) {
    const key = char.toLowerCase();
    totals[key] = (totals[key] || 0) + counts[char];
  }
  const peak = Math.max(1, ...Object.values(totals));
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  if (mixed) {
    rows.unshift('1234567890');
    rows.push(",.'?!:%-");
  }
  for (const row of [...rows, ' ']) {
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
  chart?.destroy();
  chart = null;
  get('plot').hidden = !data.length;
  get('empty').hidden = Boolean(data.length);
  if (!data.length) return;
  const canvas = get('chart');
  const color = getComputedStyle(document.body).getPropertyValue('--accent');
  if (!window.Chart) return drawOffline(canvas, data, color);
  chart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: data.map((_, i) => i + 1),
      datasets: [{ label: 'WPM', data, borderColor: color, backgroundColor: color }]
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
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
input.onkeydown = event => {
  const key = event.key;
  if (key.startsWith('Arrow') || key === 'Home' || key === 'End') event.preventDefault();
};
document.onkeydown = event => {
  if (event.key === 'Escape') reset();
};
get('restart').onclick = reset;

for (const button of document.querySelectorAll('#formats button, #modes button')) {
  button.onclick = () => {
    if (button.parentElement.id === 'modes') duration = parseInt(button.textContent);
    else mixed = button.id === 'mixed';
    practiceKeys = [];
    reset();
  };
}

function setTheme(light) {
  document.body.classList.toggle('light', light);
  get('theme').textContent = light ? '☾ Dark' : '☀ Light';
}

get('theme').onclick = () => {
  const light = !document.body.classList.contains('light');
  setTheme(light);
  save('keyflowTheme', light ? 'light' : 'dark');
  dashboard();
  if (!area.hidden) input.focus({ preventScroll: true });
};

try {
  setTheme(localStorage.getItem('keyflowTheme') === 'light');
} catch {
  setTheme(false);
  get('warning').textContent = 'Could not load saved settings.';
}
scores = readScores();
get('charts').onload = dashboard;
reset();

const get = id => document.getElementById(id)
const view = window.visualViewport
const input = get('entry')
const area = get('area')
const passage = get('passage')
const letters = passage.getElementsByTagName('em')

let duration, mixed, timer, start
let typed, correct, hits, attempts, missed
let drill = []
let keyIndex, remaining

function show(id, text) {
  get(id).textContent = text
}

function add(parent, tag, text = '', first = false) {
  const node = document.createElement(tag)
  node.textContent = text
  if (first) parent.prepend(node)
  else parent.append(node)
  return node
}

function count(map, key, amount = 1) {
  map[key] = (map[key] || 0) + amount
}

// Passage generation

const words = `the sun rises over a quiet lake as morning light fills each
room we can learn new things every day with small steps keep your eyes on this
line and let both hands move at their own pace from here you will find more
time to think about what comes next soft wind blows through tall trees along
an old path home birds fly across blue skies while friends play music near
water jump quick brown fox zebra garden bright calm river world words space
book write build dream focus work type simple kind start again practice makes
better never give up just take one deep breath before you begin`.split(/\s+/)

const pick = list => list[Math.floor(Math.random() * list.length)]

function nextPassage() {
  if (!remaining.length) remaining = passages
  const key = drill[keyIndex] || ''
  if (key) keyIndex = (keyIndex + 1) % drill.length

  const matches = remaining.filter(text => text.includes(key))
  const text = pick(matches.length ? matches : remaining)
  remaining = remaining.filter(item => item !== text)
  return text
}

function addWords() {
  const batch = []
  if (mixed) {
    while (batch.length < 60) batch.push(...nextPassage().split(' '))
  } else {
    const focused = words.filter(word => drill.some(key =>
      key === ' ' ? word.length <= 3 : word.includes(key)
    ))
    const spaces = drill.includes(' ')
    while (batch.length < 60) {
      const focus = focused.length && (spaces || Math.random() < 0.8)
      batch.push(pick(focus ? focused : words))
    }
  }

  for (const word of batch) {
    const group = add(passage, 'span')
    for (const char of word + ' ') add(group, 'em', char)
  }
}

// Typing test

const focusInput = () => input.focus({ preventScroll: true })

function reset() {
  clearInterval(timer)
  start = null
  correct = hits = attempts = keyIndex = 0
  missed = {}
  remaining = []
  input.value = typed = ''
  area.hidden = false
  show('result', '')
  passage.replaceChildren()
  addWords()
  moveCursor()
  tick()
  dashboard()
  focusInput()
  updateHint()
}

function hint() {
  if (area.hidden) return 'Test complete'
  if (document.activeElement !== input) return 'Click the passage to focus'
  if (start !== null) return 'Keep typing · Backspace to correct'
  if (drill.length) return 'Start typing to practise ' + labels(drill)
  if (mixed) return 'Match capitals, numbers and punctuation'
  return 'Start typing to begin'
}

const updateHint = () => show('hint', hint())

function elapsed() {
  return start === null ? 0 : (performance.now() - start) / 1000
}

function tick() {
  if (area.hidden) return
  const seconds = Math.min(duration, elapsed())
  const wpm = seconds ? Math.round(correct / 5 * 60 / seconds) : 0
  const percent = attempts ? 100 * hits / attempts : 0
  let accuracy = Math.round(percent)
  if (hits < attempts && accuracy === 100) {
    accuracy = Math.min(99.9, Math.round(percent * 10) / 10)
  }

  show('clock', Math.ceil(duration - seconds))
  show('speed', wpm)
  show('accuracy', attempts ? accuracy : '—')
  if (seconds === duration) finish({ wpm, accuracy, correct })
}

function finish(stats) {
  clearInterval(timer)
  area.hidden = true
  const practice = drill.length > 0
  record({ ...stats, duration, mixed, missed, practice, date: Date.now() })

  const title = practice ? 'Drill complete!' : 'Time’s up!'
  show('result', `${title} ${scoreLabel(stats)} accuracy. ` +
    `${correct} correct characters. ${topKeys(missed)}`)
  updateHint()
  dashboard()
}

function moveCursor() {
  if (area.hidden) return
  const cursor = letters[typed.length]
  cursor.className = 'cursor'
  const line = parseFloat(getComputedStyle(area).lineHeight)
  const shift = Math.max(0, cursor.offsetTop - letters[0].offsetTop - line)
  passage.style.transform = `translateY(-${shift}px)`
}

function keepInView() {
  if (area.hidden || document.activeElement !== input) return
  const top = view?.offsetTop ?? 0
  const bottom = top + (view?.height ?? innerHeight)
  if (get('clock').getBoundingClientRect().top < top ||
      area.getBoundingClientRect().bottom > bottom) {
    area.scrollIntoView({ block: 'center' })
  }
}

function typeLetter(letter, key) {
  if (start === null) {
    start = performance.now()
    timer = setInterval(tick, 100)
    updateHint()
  }

  attempts++
  if (key === letter.textContent) {
    letter.className = 'right'
    correct++
    hits++
  } else {
    letter.className = 'wrong'
    count(missed, letter.textContent)
  }
}

input.oninput = () => {
  if (elapsed() >= duration) return tick()
  const value = input.value
  const index = typed.length
  if (area.hidden || value === typed) return

  if (typed.startsWith(value)) {
    // Backspace reduces WPM credit, but keeps the attempt.
    for (let i = value.length; i <= index; i++) {
      if (letters[i].className === 'right') correct--
      letters[i].className = ''
    }
  } else if (value.startsWith(typed) && value.length === index + 1) {
    typeLetter(letters[index], value[index])
  } else {
    input.value = typed
    return
  }

  typed = value
  if (letters.length - typed.length < 80) addWords()
  moveCursor()
  tick()
}

// Saved results

const warn = message => show('warning', message)
const unsaved = []
const prefix = 'keyflowScore:'
const legacy = 'keyflowScores'
const isScore = key => key === legacy || key.startsWith(prefix)
let scores

function save(key, value) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    warn('Changes could only be saved for this session.')
    return false
  }
}

function validScore(run) {
  if (!run) return false
  const { duration, date, wpm, accuracy, missed,
    mixed = false, practice = false } = run
  return [15, 30, 60].includes(duration) &&
    [date, wpm, accuracy].every(Number.isFinite) &&
    Math.abs(date) <= 8.64e15 && wpm >= 0 && accuracy >= 0 && accuracy <= 100 &&
    typeof mixed === 'boolean' && typeof practice === 'boolean' &&
    missed && typeof missed === 'object' && !Array.isArray(missed) &&
    Object.entries(missed).every(([key, n]) =>
      key.length === 1 && Number.isSafeInteger(n) && n > 0)
}

function readScores() {
  const runs = unsaved.slice()
  try {
    for (const key of Object.keys(localStorage).filter(isScore)) {
      let saved
      try {
        saved = JSON.parse(localStorage.getItem(key))
      } catch {
        saved = null
      }

      const old = key === legacy && Array.isArray(saved)
      for (const run of old ? saved : [saved]) {
        if (validScore(run)) runs.push(run)
        else warn('Skipped damaged scores.')
      }
    }
  } catch {
    warn('Could not load saved scores.')
  }
  return runs.sort((a, b) => a.date - b.date)
}

function record(run) {
  // Each tab saves to a unique key.
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
  if (!save(prefix + id, JSON.stringify(run))) unsaved.push(run)
  scores.push(run)
}

window.onstorage = ({ key }) => {
  if (key !== null && !isScore(key)) return
  scores = readScores()
  dashboard()
}

// Progress and practice

const scoreLabel = run => `${run.wpm} WPM · ${run.accuracy}%`
const keyLabel = key => key === ' ' ? 'Space' : key
const labels = keys => keys.map(keyLabel).join(', ')

function weakest(counts) {
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3)
}

function topKeys(counts, keys = weakest(counts)) {
  if (!keys.length) return 'No missed keys.'
  const list = keys.map(key => `${keyLabel(key)} ×${counts[key]}`)
  return 'Most missed · ' + list.join(', ')
}

function dashboard() {
  const history = get('history')
  history.replaceChildren()
  const counts = {}
  const speeds = []

  for (const run of scores) {
    if (run.duration !== duration || Boolean(run.mixed) !== mixed) continue
    const date = new Date(run.date).toLocaleString()
    const tag = run.practice ? ' · Drill' : ''
    add(history, 'div', `${date} · ${scoreLabel(run)}${tag}`, true)
    if (run.practice) continue

    speeds.push(run.wpm)
    for (const key in run.missed) count(counts, key, run.missed[key])
  }

  const best = Math.max(0, ...speeds)
  const keys = weakest(counts)
  show('best', `${duration}s · ${speeds.length} tests · Best ${best} WPM`)
  show('misses', speeds.length ? topKeys(counts, keys) :
    'Darker red marks more frequent mistakes.')
  showDrill(keys)
  drawKeys(counts)
  drawChart(speeds.slice(-20))
}

function showDrill(keys) {
  const button = get('practice')
  const active = drill.length > 0
  button.disabled = !active && !keys.length
  button.textContent = active ? 'Return to standard test' : 'Practise weak keys'

  let hint = 'Finish a test with a mistake to unlock practice.'
  if (keys.length) hint = `Focus on ${labels(keys)}.`
  if (active) hint = `Drill: ${labels(drill)}. Standard rankings stay separate.`
  show('practiceInfo', hint)

  button.onclick = () => {
    drill = active ? [] : keys
    reset()
    keepInView()
  }
}

function drawKeys(counts) {
  const keyboard = get('keyboard')
  keyboard.replaceChildren()
  const totals = {}
  for (const key in counts) count(totals, key.toLowerCase(), counts[key])
  const peak = Math.max(1, ...Object.values(totals))
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
  const layout = mixed ? ['1234567890', ...rows, ",.'?!:%-"] : rows

  for (const row of [...layout, ' ']) {
    const group = add(keyboard, 'div')
    for (const key of row) {
      const tile = add(group, 'span', key === ' ' ? 'space' : key)
      const misses = totals[key] || 0
      tile.title = `${tile.textContent} · ${misses} misses`
      if (misses) {
        const opacity = 0.22 + 0.57 * misses / peak
        tile.style.background = `rgba(229,66,85,${opacity})`
      }
    }
  }
}

function drawChart(data) {
  window.Chart?.getChart('chart')?.destroy()
  get('plot').hidden = !data.length
  get('empty').hidden = Boolean(data.length)
  if (!data.length) return
  const canvas = get('chart')
  const color = getComputedStyle(get('clock')).color
  if (!window.Chart) return drawOffline(canvas, data, color)
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily
  Chart.defaults.color = getComputedStyle(get('best')).color
  Chart.defaults.borderColor = light ? '#0001' : '#fff1'
  const series = {
    label: 'WPM', data, borderColor: color, backgroundColor: color
  }
  new Chart(canvas, {
    type: 'line',
    data: { labels: data.map((_, i) => i + 1), datasets: [series] },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  })
}

function drawOffline(canvas, data, color) {
  canvas.width = 620
  canvas.height = 200
  const ctx = canvas.getContext('2d')
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = 3
  ctx.font = `18px ${getComputedStyle(document.body).fontFamily}`
  ctx.textAlign = 'center'
  const peak = Math.max(1, ...data)
  data.forEach((score, i) => {
    const x = data.length === 1 ? 310 : 24 + i * 572 / (data.length - 1)
    const y = 180 - 140 * score / peak
    ctx.lineTo(x, y)
    ctx.fillRect(x - 4, y - 4, 8, 8)
    ctx.fillText(score, x, y - 12)
  })
  ctx.stroke()
}

// Controls

input.onpaste = input.ondrop = () => false
input.onfocus = input.onclick = () => {
  input.setSelectionRange(typed.length, typed.length)
  updateHint()
}
input.onblur = updateHint
input.onkeydown = ({ key }) => {
  return !key.startsWith('Arrow') && key !== 'Home' && key !== 'End'
}
document.onkeydown = event => {
  if (event.key === 'Escape') reset()
}
get('restart').onclick = reset

function setupButtons(id, initial) {
  const buttons = get(id).children

  function select(button) {
    for (const item of buttons) item.ariaPressed = item === button
    if (id === 'modes') duration = parseInt(button.textContent)
    else mixed = button.id === 'mixed'
  }

  select(buttons[initial])
  for (const button of buttons) {
    button.onclick = () => {
      select(button)
      drill = []
      reset()
    }
  }
}

window.onresize = () => {
  moveCursor()
  keepInView()
}
view?.addEventListener('resize', keepInView)

const theme = get('theme')
let light = false

function showTheme() {
  document.body.classList.toggle('light', light)
  theme.textContent = light ? '☾ Dark' : '☀︎ Light'
}

theme.onclick = () => {
  light = !light
  save('keyflowTheme', light ? 'light' : 'dark')
  showTheme()
  dashboard()
  if (!area.hidden) focusInput()
}

try {
  light = localStorage.getItem('keyflowTheme') === 'light'
} catch {
  warn('Could not load saved settings.')
}

showTheme()
setupButtons('modes', 1)
setupButtons('formats', 0)
scores = readScores()
get('charts').onload = dashboard
reset()
document.fonts.ready.then(() => {
  moveCursor()
  if (scores.length) dashboard()
})

const {floor, random, min, max, round, ceil, abs} = Math
const get = id => document.getElementById(id)
const style = getComputedStyle
const view = window.visualViewport
const input = get('entry')
const area = get('area')
const passage = get('passage')
const letters = passage.getElementsByTagName('em')

let duration, mixed, timer, start
let typed, correct, hits, tries, missed
let drill = []
let turn, unused

const show = (id, text) => get(id).textContent = text

function empty(id){
	const node = get(id)
	node.replaceChildren()
	return node
}

function add(parent, tag, text = '', first = false){
	const node = document.createElement(tag)
	node.textContent = text
	parent.insertBefore(node, first ? parent.firstChild : null)
	return node
}

function count(map, key, amount = 1){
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

const pick = list => list[floor(random() * list.length)]

function sentence(){
	if(!unused.length) unused = passages
	const key = drill.length ? drill[turn++ % drill.length] : ''

	const matches = unused.filter(text => text.includes(key))
	const text = pick(matches.length ? matches : unused)
	unused = unused.filter(item => item !== text)
	return text
}

function addWords(){
	const batch = []
	if(mixed){
		while (batch.length < 60) batch.push(...sentence().split(' '))
	} else {
		const focused = words.filter(word => drill.some(key =>
			key === ' ' ? word.length <= 3 : word.includes(key)
		))
		for(let i = 0; i < 60; i++){
			const focus = focused.length && (drill.includes(' ') || random() < .8)
			batch.push(pick(focus ? focused : words))
		}
	}

	for(const word of batch){
		const group = add(passage, 'span')
		for(const char of word + ' ') add(group, 'em', char)
	}
}

// Typing test

const focusTest = () => input.focus({preventScroll:true})

function reset(){
	clearInterval(timer)
	timer = null
	correct = hits = tries = turn = 0
	missed = {}
	unused = []
	input.value = typed = ''
	area.hidden = false
	show('result', '')
	empty('passage')
	addWords()
	align()
	tick()
	refresh()
	focusTest()
	showHint()
}

function hint(){
	if(area.hidden) return 'Test complete'
	if(document.activeElement !== input) return 'Click the passage to focus'
	if(timer) return 'Keep typing · Backspace to correct'
	if(drill.length) return 'Start typing to practise ' + labels(drill)
	if(mixed) return 'Match capitals, numbers and punctuation'
	return 'Start typing to begin'
}

const showHint = () => show('hint', hint())

const elapsed = () => !timer ? 0 : (performance.now() - start) / 1000

function tick(){
	if(area.hidden) return
	const seconds = min(duration, elapsed())
	const wpm = seconds ? round(correct / 5 * 60 / seconds) : 0
	const percent = tries ? 100 * hits / tries : 0
	let accuracy = round(percent)
	if(hits < tries && accuracy === 100){
		accuracy = min(99.9, round(percent * 10) / 10)
	}

	show('clock', ceil(duration - seconds))
	show('speed', wpm)
	show('accuracy', tries ? accuracy : '—')
	if(seconds === duration) finish({ wpm, accuracy, correct })
}

function finish(stats){
	clearInterval(timer)
	area.hidden = true
	const practice = drill.length > 0
	record({ ...stats, duration, mixed, missed, practice, date: Date.now() })

	const title = practice ? 'Drill complete!' : 'Time’s up!'
	show('result', `${title} ${scoreText(stats)} accuracy. ` +
		`${correct} correct characters. ${topKeys(missed)}`)
	showHint()
	refresh()
}

function align(){
	if(area.hidden) return
	const cursor = letters[typed.length]
	cursor.className = 'cursor'
	const line = parseFloat(style(area).lineHeight)
	const shift = max(0, cursor.offsetTop - letters[0].offsetTop - line)
	passage.style.transform = `translateY(-${shift}px)`
}

function reveal(){
	if(area.hidden || document.activeElement !== input) return
	const top = view?.offsetTop ?? 0
	const bottom = top + (view?.height ?? innerHeight)
	if(get('clock').getBoundingClientRect().top < top ||
			area.getBoundingClientRect().bottom > bottom){
		area.scrollIntoView({ block: 'center' })
	}
}

function typeKey(letter, key){
	if(!timer){
		start = performance.now()
		timer = setInterval(tick, 100)
		showHint()
	}

	tries++
	if(key === letter.textContent){
		letter.className = 'right'
		correct++
		hits++
	} else {
		letter.className = 'wrong'
		count(missed, letter.textContent)
	}
}

input.oninput = () => {
	if(elapsed() >= duration) return tick()
	const value = input.value
	const index = typed.length
	if(area.hidden || value === typed) return

	if(typed.startsWith(value)){
		// Backspace reduces WPM credit, but keeps the attempt.
		for(let i = value.length; i <= index; i++){
			if(letters[i].className === 'right') correct--
			letters[i].className = ''
		}
	} else if(value.startsWith(typed) && value.length === index + 1){
		typeKey(letters[index], value[index])
	} else {
		input.value = typed
		return
	}

	typed = value
	if(letters.length - typed.length < 80) addWords()
	align()
	tick()
}

// Saved results

const warn = message => show('warning', message)
const pending = []
const prefix = 'keyflowScore:'
const legacy = 'keyflowScores'
const isScore = key => key === legacy || key.startsWith(prefix)
let scores

function save(key, value){
	try {
		localStorage.setItem(key, value)
		return true
	} catch {
		warn('Changes could only be saved for this session.')
		return false
	}
}

function validScore(run){
	if(!run) return false
	const { duration, date, wpm, accuracy, missed,
		mixed = false, practice = false } = run
	return [15, 30, 60].includes(duration) &&
		[date, wpm, accuracy].every(Number.isFinite) &&
		abs(date) <= 8.64e15 && wpm >= 0 && accuracy >= 0 && accuracy <= 100 &&
		typeof mixed === 'boolean' && typeof practice === 'boolean' &&
		missed?.constructor === Object &&
		Object.entries(missed).every(([key, n]) =>
			key.length === 1 && Number.isSafeInteger(n) && n > 0)
}

function readScores(){
	const runs = [...pending]
	try {
		for(const key of Object.keys(localStorage).filter(isScore)){
			let saved
			try { saved = JSON.parse(localStorage.getItem(key)) }
			catch { saved = null }

			const old = key === legacy && Array.isArray(saved)
			for(const run of old ? saved : [saved]){
				if(validScore(run)) runs.push(run)
				else warn('Skipped damaged scores.')
			}
		}
	} catch {
		warn('Could not load saved scores.')
	}
	return runs.sort((a, b) => a.date - b.date)
}

function record(run){
	// Each tab saves to a unique key.
	const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
	if(!save(prefix + id, JSON.stringify(run))) pending.push(run)
	scores.push(run)
}

window.onstorage = ({key}) => {
	if(key !== null && !isScore(key)) return
	scores = readScores()
	refresh()
}

// Progress and practice

const scoreText = run => `${run.wpm} WPM · ${run.accuracy}%`
const keyName = key => key === ' ' ? 'Space' : key
const labels = keys => keys.map(keyName).join(', ')

function weakest(counts){
	return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3)
}

function topKeys(counts, keys = weakest(counts)){
	if(!keys.length) return 'No missed keys.'
	const list = keys.map(key => `${keyName(key)} ×${counts[key]}`)
	return 'Most missed · ' + list.join(', ')
}

function refresh(){
	const history = empty('history')
	const counts = {}
	const speeds = []

	for(const run of scores){
		if(run.duration !== duration || Boolean(run.mixed) !== mixed) continue
		const date = new Date(run.date).toLocaleString()
		const tag = run.practice ? ' · Drill' : ''
		add(history, 'div', `${date} · ${scoreText(run)}${tag}`, true)
		if(run.practice) continue

		speeds.push(run.wpm)
		for(const key in run.missed) count(counts, key, run.missed[key])
	}

	const best = max(0, ...speeds)
	const keys = weakest(counts)
	show('best', `${duration}s · ${speeds.length} tests · Best ${best} WPM`)
	show('misses', speeds.length ? topKeys(counts, keys) :
		'Darker red marks more frequent mistakes.')
	showDrill(keys)
	drawKeys(counts)
	drawChart(speeds.slice(-20))
}

function showDrill(keys){
	const button = get('practice')
	const active = drill.length > 0
	button.disabled = !active && !keys.length
	button.textContent = active ? 'Return to standard test' : 'Practise weak keys'

	let hint = 'Finish a test with a mistake to unlock practice.'
	if(keys.length) hint = `Focus on ${labels(keys)}.`
	if(active) hint = `Drill: ${labels(drill)}. Standard rankings stay separate.`
	show('practiceInfo', hint)

	button.onclick = () => {
		drill = active ? [] : keys
		reset()
		reveal()
	}
}

function drawKeys(counts){
	const keyboard = empty('keyboard')
	const totals = {}
	for(const key in counts) count(totals, key.toLowerCase(), counts[key])
	const peak = max(1, ...Object.values(totals))
	const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
	const layout = mixed ? ['1234567890', ...rows, ",.'?!:%-"] : rows

	for(const row of [...layout, ' ']){
		const group = add(keyboard, 'div')
		for(const key of row){
			const tile = add(group, 'span', key === ' ' ? 'space' : key)
			const misses = totals[key] || 0
			tile.title = `${tile.textContent} · ${misses} misses`
			if(misses){
				const opacity = .22 + .57 * misses / peak
				tile.style.background = `rgba(229,66,85,${opacity})`
			}
		}
	}
}

function drawChart(data){
	window.Chart?.getChart('chart')?.destroy()
	get('plot').hidden = !data.length
	get('empty').hidden = Boolean(data.length)
	if(!data.length) return
	const canvas = get('chart')
	const color = style(get('clock')).color
	const font = style(document.body).fontFamily
	if(!window.Chart) return plot(canvas, data, color, font)
	const defaults = Chart.defaults
	defaults.font.family = font
	defaults.color = style(get('best')).color
	defaults.borderColor = light ? '#0001' : '#fff1'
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

function plot(canvas, data, color, font){
	canvas.width = 620
	canvas.height = 200
	const ctx = canvas.getContext('2d')
	ctx.strokeStyle = ctx.fillStyle = color
	ctx.lineWidth = 3
	ctx.font = `18px ${font}`
	ctx.textAlign = 'center'
	const peak = max(1, ...data)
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
	showHint()
}
input.onblur = showHint
input.onkeydown = ({key}) => {
	return !key.startsWith('Arrow') && key !== 'Home' && key !== 'End'
}
document.onkeydown = event => {
	if(event.key === 'Escape') reset()
}
get('restart').onclick = reset

function setup(id, initial){
	const group = get(id)

	function select(button){
		for(const item of group.children) item.ariaPressed = item === button
		if(id === 'modes') duration = parseInt(button.textContent)
		else mixed = button.id === 'mixed'
	}

	select(group.children[initial])
	group.onclick = event => {
		const button = event.target.closest('button')
		if(!button) return
		select(button)
		drill = []
		reset()
	}
}

window.onresize = () => {
	align()
	reveal()
}
view?.addEventListener('resize', reveal)

let light = false

function setTheme(){
	document.body.classList.toggle('light', light)
	show('theme', light ? '☾ Dark' : '☀︎ Light')
}

get('theme').onclick = () => {
	light = !light
	save('keyflowTheme', light ? 'light' : 'dark')
	setTheme()
	refresh()
	if(!area.hidden) focusTest()
}

try {
	light = localStorage.getItem('keyflowTheme') === 'light'
} catch {
	warn('Could not load saved settings.')
}

setTheme()
setup('modes', 1)
setup('formats', 0)
scores = readScores()
get('charts').onload = refresh
reset()
document.fonts.ready.then(() => {
	align()
	if(scores.length) refresh()
})

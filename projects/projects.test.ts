/**
 * The pure calculations of the Projects rail against fixtures: no test here reads the machine, opens
 * a process or makes a request — they are the functions of `projects.ts` and what the rail promises to
 * show.
 *
 * What matters to pin down:
 *
 * - the state comes written, not just in the colour: `running` and `stopped` are words in the tile's
 *   panel, and the group is the position in the rail;
 * - the tile does not show a port: the label is letters only (`initials`), and the port lives in the
 *   link's href;
 * - the count and the question counter come from a measured number: not measured is not `0`, it is
 *   `unavailable` — the invented zero is the worst possible error, because it makes one ignore the
 *   stuck project;
 * - the host comes up without a window and without a port chosen here — on the first free port from
 *   4747 that the program takes itself;
 * - the stop button kills only what it started itself; the rest asks for confirmation, and a dead-pid
 *   lock is not a host (there is nothing to stop, and the click brings it up);
 * - the command copied is the command that runs (`ultimate <path>`), with quotes when the path asks
 *   for them — and it is never run by this extension;
 * - the dot of the tile comes from the app's scheme: it pulses when working **and the reading is new
 *   enough**, is brand without pulsing when it is old, green idle, grey stopped —
 *   and a host that did not answer does not become idle;
 * - the question number is the one in the tile's corner (`1`..`9`, `9+`), and zero draws nothing;
 * - the tile's sentence says state, counts and the time of the measurement: the indicator ages, but
 *   does not lie;
 * - the splash button writes only the `splash` entry of `extensions.disable` in the user's settings,
 *   preserving the other keys, without duplicating, and refusing what the core would refuse whole;
 * - forgetting a project writes only its **home** into `projects.hidden`, once, preserving the other
 *   keys; the `list` does not return a hidden home, and a crooked file is read as hiding nobody and
 *   refused instead of being rewritten.
 * - the rail groups: running above the thin line, stopped below;
 * - the rail is a **stack**: inside each group the rail shown most recently is the first tile (this
 *   window's project always first), a project with no stamp falls back to when it opened, and only then
 *   to its name — so the project you came from is the second tile;
 * - the stamps are the machine's, in their own file: a missing or crooked one is read as nothing, and only
 *   the newest hundred homes are kept;
 * - the folder of the `+` dialog becomes an absolute path with `~` expanded, and a relative path is
 *   refused instead of becoming some folder at random;
 * - the home of a new project is the same one Ultimate calculates
 *   (`<home>/.ultimate/projects/<name>-<8>`).
 * - the tone of a tile comes from the folder name alone (`colourOf`, copied from the app's sidebar): the same
 *   folder is the same colour everywhere, a family takes neighbouring shades of one hue, Ultimate's own family
 *   is brand, nothing is warm and nothing but the brand is violet — and two projects whose initials collide are
 *   still two tones;
 * - the foot of the rail sums the tiles in one line (`1 for you · 2 working`), questions first, only what is
 *   not zero;
 * - another extension in `shell.rail` wins, so a window never shows two rails;
 * - the panel's repo chip is read from `origin` and drawn only with a visibility that `gh` really answered,
 *   with a lock for what is not public.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  adjustHidden,
  adjustLabels,
  adjustSplash,
  startArgs,
  absolutePath,
  command,
  colourOf,
  hiddenHomes,
  homeKey,
  isHidden,
  workingCount,
  stopDecision,
  groups,
  ordered,
  overrideFor,
  parseOverrideInput,
  shownFile,
  shownStamps,
  stamped,
  SHOWN_CAP,
  projectHome,
  projectKey,
  projectLabels,
  projectOverrides,
  projectTarget,
  initials,
  linkOf,
  measured,
  MAX_CUSTOM_INITIALS,
  questionCount,
  railTaken,
  readingWave,
  repoLocked,
  repoSlug,
  repoVisibility,
  resolveProject,
  stateWord,
  questions,
  canStop,
  portOf,
  fresh,
  homeLabel,
  hostOrigin,
  lockPort,
  presence,
  startProgram,
  stemOf,
  splashLabel,
  sumLine,
  targetArgument,
  tileLetters,
  uniqueByRoot,
  userSettings,
  splashEnabled,
  withoutHidden,
  hasMeasurement,
  questionsTitle,
  tileTitle,
  WAVE_INTERVAL,
  ago,
  heldSince,
  outcomeLine,
  pullLine,
  pullOwed,
  afterRefusal,
  divergedOf,
  divergenceNotice,
  nightlyTone,
  safeLink,
  restartKey,
  restartLog,
  restartPlan,
  restartServed,
  restartsFile,
  RESTART_WINDOW,
  stampsAfter,
  updateTitle,
  clock,
  localDay,
  minutesOf,
  nightPlan,
  nightRecord,
  nightReport,
  nightlyAt,
  nightlyDays,
  nightlyFile,
  nightlyView,
  retryPlan,
  tookTurn,
  workingNames,
} from './projects.ts'
import type { Candidate, Target } from './projects.ts'
import type { Measurement, Project, PullResult, Section, UpdateReport } from './types.ts'

/** A row as the server sends it: up, with so many conversations working and so many questions. */
const running = (working: number | null, openQuestions: number | null = 0): Project => ({
  name: 'inventory-api',
  root: '/projects/inventory-api',
  current: false,
  running: { pid: 4242, url: 'http://127.0.0.1:4748' },
  working,
  openQuestions: openQuestions,
  ...(working === null ? { reason: 'no answer in 3s' } : {}),
})

/** The same row with the host stopped: no `running` and with the command to copy. */
const stopped: Project = {
  name: 'analytics',
  root: '/projects/analytics',
  current: false,
  command: 'ultimate /projects/analytics',
}

test('the state comes written: the colour is never the only signal', () => {
  assert.equal(stateWord(running(2)), 'running')
  assert.equal(stateWord(stopped), 'stopped')
  // Without `running` there is no process: a `working: 0` alone does not invent a host that is up.
  assert.equal(stateWord({ name: 'x', root: '/x', current: false, working: 0 }), 'stopped')
})

test('the port of the link comes from the URL the host publishes', () => {
  assert.equal(portOf('http://127.0.0.1:4748'), ':4748')
  assert.equal(portOf('http://ultimate.localhost:4747'), ':4747')
  // Without a port there is no link: the row stays without an address instead of pointing at the wrong
  // place.
  assert.equal(portOf('http://127.0.0.1'), undefined)
  assert.equal(portOf(undefined), undefined)
  assert.equal(portOf('not a url'), undefined)
})

test('the count is a measured number, and what was not measured does not become zero', () => {
  assert.equal(workingCount(0), '0 working')
  assert.equal(workingCount(1), '1 working')
  assert.equal(workingCount(7), '7 working')
  // `null` is the host that is up and did not answer; `undefined`, the one that is stopped.
  assert.equal(workingCount(null), 'count unavailable')
  assert.equal(workingCount(undefined), 'count unavailable')
  // A malformed number does not pass as a measurement.
  assert.equal(workingCount(Number.NaN), 'count unavailable')
  assert.equal(workingCount(-1), 'count unavailable')
  assert.equal(workingCount(Number.POSITIVE_INFINITY), 'count unavailable')
})

test('the question counter counts in words, and what was not measured is never zero', () => {
  assert.equal(questions(0), '0 questions')
  assert.equal(questions(1), '1 question')
  assert.equal(questions(2), '2 questions')
  // The silence of a stuck host is not "no questions": it is a missing measurement.
  assert.equal(questions(null), 'questions unavailable')
  assert.equal(questions(undefined), 'questions unavailable')
  assert.equal(questions(Number.NaN), 'questions unavailable')
  assert.equal(questions(-2), 'questions unavailable')

  assert.equal(questionsTitle(0), 'no unanswered questions')
  assert.equal(questionsTitle(1), '1 unanswered question')
  assert.equal(questionsTitle(2), '2 unanswered questions')
  assert.equal(questionsTitle(null, 'no answer in 3s'), 'questions unavailable — no answer in 3s')
  assert.equal(questionsTitle(undefined), 'questions unavailable')
})

test('measured accepts only a finite, non-negative whole number', () => {
  assert.equal(measured(0), 0)
  assert.equal(measured(3), 3)
  for (const crooked of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, null, undefined])
    assert.equal(measured(crooked), undefined)
})

test('a zero is a measurement: only the silence of the host and the stopped project are not', () => {
  // The bug this pins down: treating `0` as absence and writing `unavailable` for a host that answered.
  assert.equal(hasMeasurement(0, 0), true)
  assert.equal(hasMeasurement(0, null), true)
  assert.equal(hasMeasurement(null, 2), true)
  // `null` is the host that is up and did not answer; `undefined` is the stopped project, which nobody
  // asked.
  assert.equal(hasMeasurement(null, null), false)
  assert.equal(hasMeasurement(undefined, undefined), false)
  assert.equal(hasMeasurement(Number.NaN, -1), false)
})

test('only a running project that is not this window has something to stop', () => {
  assert.equal(canStop(running(1)), true)
  // A stopped project has no host to bring down: its click brings it up.
  assert.equal(canStop(stopped), false)
  // What serves the screen you are clicking in is not shut down from it.
  assert.equal(canStop({ ...running(0), current: true }), false)
})

test('the command copied is the command that runs, with quotes when the path asks for them', () => {
  assert.equal(command('/projects/analytics'), 'ultimate /projects/analytics')
  assert.equal(command('/projects/my project'), `ultimate '/projects/my project'`)
  assert.equal(command("/projects/it's"), `ultimate '/projects/it'\\''s'`)
  // A project without `project.json` has no path: the row says it does not know, it does not guess a
  // directory.
  assert.equal(command(undefined), undefined)
  assert.equal(command(''), undefined)
})

test('the row of a stopped project shows the command to copy, and no measurement', () => {
  assert.equal(stateWord(stopped), 'stopped')
  assert.equal(stopped.working, undefined)
  assert.equal(stopped.openQuestions, undefined)
  assert.equal(command(stopped.root), stopped.command)
})

test('the tile shows initials, in two letters', () => {
  assert.equal(initials('billing_app'), 'BA')
  assert.equal(initials('inventory-api'), 'IA')
  assert.equal(initials('analytics'), 'AN')
  // Space, full stop and hyphen separate alike: two words give the first letter of each one.
  assert.equal(initials('my project'), 'MP')
  assert.equal(initials('ultra.js'), 'UJ')
  // A single word gives its first two letters; a single letter is a single letter.
  assert.equal(initials('worktrees'), 'WO')
  assert.equal(initials('x'), 'X')
  // Empty words (separators only) become no letter at all.
  assert.equal(initials('--'), '')
})

test('the tile does not carry the port: the label is letters and the port lives in the href', () => {
  const project = running(1)
  // What is drawn in the block: no number, no address.
  assert.equal(initials(project.name), 'IA')
  assert.doesNotMatch(initials(project.name), /\d/)
  // What the click opens: the whole URL, with the port.
  assert.equal(linkOf(project), 'http://127.0.0.1:4748')
  assert.match(linkOf(project) ?? '', /:4748$/)
  // Stopped has no link: the click is another action (bring it up), not a trip to an address that does
  // not answer.
  assert.equal(linkOf(stopped), undefined)
})

test('the rail groups: running on top, stopped below, this window’s first', () => {
  const list = (projects: Project[]) => groups(projects)
  const { running: runningRows, stopped: stoppedRows } = list([
    { name: 'zulu', root: '/z', current: false, running: { pid: 1, url: 'http://127.0.0.1:4750' } },
    stopped,
    { name: 'alfa', root: '/a', current: false, running: { pid: 2, url: 'http://127.0.0.1:4749' } },
    { name: 'esta-janela', root: '/e', current: true, running: { pid: 3, url: 'http://127.0.0.1:4747' } },
    { name: 'beta', root: '/b', current: false },
  ])
  // This window's project opens the column; the rest of the running ones come by name.
  assert.deepEqual(
    runningRows.map((project) => project.name),
    ['esta-janela', 'alfa', 'zulu'],
  )
  assert.deepEqual(
    stoppedRows.map((project) => project.name),
    ['analytics', 'beta'],
  )
  // A project that only has a measurement is not up: without `running` it is stopped, and the click
  // brings the host up.
  const measuredOnly = list([{ name: 'medido', root: '/m', current: false, working: 0 }])
  assert.deepEqual(measuredOnly.running, [])
  assert.deepEqual(
    measuredOnly.stopped.map((project) => project.name),
    ['medido'],
  )
  // With no project at all the two groups are empty, and the rail still has the `+`.
  assert.deepEqual(list([]), { running: [], stopped: [] })
})

test('the rail is a stack: the rail shown most recently is the first tile', () => {
  const up = (name: string, shownAt?: number, openedAt?: number): Project => ({
    name,
    root: `/${name}`,
    current: false,
    running: { pid: 1, url: 'http://127.0.0.1:4748' },
    ...(shownAt === undefined ? {} : { shownAt }),
    ...(openedAt === undefined ? {} : { openedAt }),
  })
  // The stamps are of the machine: the last rail opened is the first tile, and the one before it is the
  // second — which is the whole point of the order (`shown` writes these).
  assert.deepEqual(
    ordered([up('alfa', 1_000), up('beta', 3_000), up('gama', 2_000)]).map((project) => project.name),
    ['beta', 'gama', 'alfa'],
  )
  // Two rails stamped at the same moment are decided by name: an order that owes nothing to the machine is
  // still the same on every open.
  assert.deepEqual(
    ordered([up('zulu', 5_000), up('beta', 5_000), up('alfa', 5_000)]).map((project) => project.name),
    ['alfa', 'beta', 'zulu'],
  )
  // A project this machine never stamped falls back to when it opened, and a stamp wins over that: the
  // stamp is what was seen, `openedAt` is only how old the home is.
  assert.deepEqual(
    ordered([up('old', undefined, 1_000), up('new', undefined, 9_000), up('seen', 500)]).map(
      (project) => project.name,
    ),
    ['new', 'old', 'seen'],
  )
  // Nothing at all — no stamp, no `openedAt` — is decided by name, and every stamped project is above it.
  assert.deepEqual(
    ordered([up('unstamped'), up('stamped', 1), up('other')]).map((project) => project.name),
    ['stamped', 'other', 'unstamped'],
  )
})

test('this window’s project is the first tile, however old its stamp', () => {
  const rows: Project[] = [
    { name: 'old-stamp', root: '/a', current: true, shownAt: 1, running: { pid: 1, url: 'http://127.0.0.1:4747' } },
    { name: 'recent', root: '/r', current: false, shownAt: 9_000, running: { pid: 2, url: 'http://127.0.0.1:4748' } },
  ]
  // What serves the screen is the first tile of the column, even with a stamp from long ago: that is what
  // makes the other one the second.
  assert.deepEqual(ordered(rows).map((project) => project.name), ['old-stamp', 'recent'])
})

test('the stack keeps its two groups: the stopped ones stay below the thin line', () => {
  const rows: Project[] = [
    { name: 'stopped-new', root: '/pn', current: false, shownAt: 9_000 },
    { name: 'up-old', root: '/pa', current: false, shownAt: 1_000, running: { pid: 1, url: 'http://127.0.0.1:4748' } },
    { name: 'stopped-old', root: '/pv', current: false, shownAt: 2_000 },
  ]
  // `list` returns one flat array in the order the rail draws it: the recency orders each group, it never
  // moves a stopped project above a running one.
  assert.deepEqual(
    ordered(rows).map((project) => project.name),
    ['up-old', 'stopped-new', 'stopped-old'],
  )
  const { running: up, stopped } = groups(rows)
  assert.deepEqual(up.map((project) => project.name), ['up-old'])
  assert.deepEqual(stopped.map((project) => project.name), ['stopped-new', 'stopped-old'])
})

test('the stamps live in their own file, and a crooked one is read as nothing', () => {
  assert.equal(shownFile('/home/juliano'), '/home/juliano/.ultimate/projects-shown.json')
  // A home mapped to a time is a stamp; anything else in the file is not, and it is ignored without a
  // word — this file is a hint about order, not a document anyone trusts.
  assert.deepEqual(shownStamps({ '/h/one': 1_000, '/h/two': 2_000 }), { '/h/one': 1_000, '/h/two': 2_000 })
  assert.deepEqual(
    shownStamps({ '/h/one': 1_000, '/h/text': 'yesterday', '/h/zero': 0, '/h/negative': -1, '/h/nan': Number.NaN, '/h/crooked': null }),
    { '/h/one': 1_000 },
  )
  // A missing file, a list, a string and a number are no stamp at all: the rail is then ordered as if
  // nothing had ever been shown.
  for (const crooked of [undefined, null, [], ['/h'], '/h', 42])
    assert.deepEqual(shownStamps(crooked), {})
})

test('a rail that was shown stamps its home, newest first, and the file is capped', () => {
  assert.deepEqual(stamped({}, '/h/one', 1_000), { '/h/one': 1_000 })
  // Stamping again moves the line, it does not add a second one: one line per project, whatever the number
  // of page loads.
  assert.deepEqual(stamped({ '/h/one': 1_000, '/h/two': 500 }, '/h/one', 2_000), {
    '/h/one': 2_000,
    '/h/two': 500,
  })
  // Newest first: the file is read in that order, and the cap drops from the tail — the oldest.
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, index) => [`/h/${index}`, 1_000 + index]))
  const kept = stamped(many, '/h/new', 10_000)
  assert.equal(Object.keys(kept).length, SHOWN_CAP)
  const lines = Object.entries(kept)
  assert.equal(lines[0][0], '/h/new')
  assert.equal(lines.at(-1)?.[0], `/h/${120 - SHOWN_CAP + 1}`)
  // The times come newest first, without a hole: nothing is kept twice and nothing is reordered.
  assert.deepEqual(
    lines.map(([, at]) => at),
    [...lines.map(([, at]) => at)].sort((a, b) => b - a),
  )
})

test('the dialog’s path expands ~ and refuses what is not absolute', () => {
  const home = '/home/juliano'
  assert.equal(absolutePath('~/src/fresh', home), '/home/juliano/src/fresh')
  assert.equal(absolutePath('/srv/app', home), '/srv/app')
  assert.equal(absolutePath('~', home), '/home/juliano')
  // Space around it is the user's, not the path's.
  assert.equal(absolutePath('  ~/src/fresh  ', home), '/home/juliano/src/fresh')
  // `.` and `..` resolve: the path that is brought up is the one the dialog shows.
  assert.equal(absolutePath('~/src/../other', home), '/home/juliano/other')
  // Empty and relative are not a path: the dialog asks for one instead of guessing a folder.
  assert.equal(absolutePath('', home), undefined)
  assert.equal(absolutePath('   ', home), undefined)
  assert.equal(absolutePath('src/fresh', home), undefined)
  assert.equal(absolutePath('./fresh', home), undefined)
  // `~other` is not the home of whoever is typing: never expand someone else's name.
  assert.equal(absolutePath('~other/src', home), undefined)
})

test('the home of a new project is <home>/.ultimate/projects/<name>-<8 hex>', () => {
  assert.equal(
    projectHome('/home/juliano/src/fresh', '/home/juliano'),
    '/home/juliano/.ultimate/projects/fresh-cebee617',
  )
  // Same folder, same home: it is the calculation that makes the tile appear on its own after coming
  // up.
  assert.equal(
    projectHome('/home/juliano/src/fresh', '/home/juliano'),
    projectHome('/home/juliano/src/fresh', '/home/juliano'),
  )
  // Different folders with the same name do not collide: the hash is of the root.
  assert.notEqual(
    projectHome('/a/fresh', '/home/juliano'),
    projectHome('/b/fresh', '/home/juliano'),
  )
  // The user's home goes in whole, including when it is a test home.
  assert.match(projectHome('/a/fresh', '/tmp/h'), /^\/tmp\/h\/\.ultimate\/projects\/fresh-[0-9a-f]{8}$/)
})

test('the host comes up in the project, without a window and without a port chosen here', () => {
  // No `--port`: the program takes the port itself (from 4747, retrying the next one when it is taken)
  // and publishes it in the lock. A port chosen from outside could not be reserved, so two starts at the
  // same instant would pick the same one.
  assert.deepEqual(startArgs('/projects/analytics'), ['/projects/analytics', '--no-open'])
  assert.equal(startProgram('/opt/ultimate'), '/opt/ultimate/bin/ultimate.ts')
})

test('a lock\u2019s port is a whole number from 1 to 65535, and nothing else is a port', () => {
  assert.equal(lockPort(1), 1)
  assert.equal(lockPort(4747), 4747)
  assert.equal(lockPort(65535), 65535)
  for (const crooked of [0, -1, 65536, 70000, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '4748', null, undefined, {}])
    assert.equal(lockPort(crooked), undefined)
})

test('a host\u2019s address is loopback, http, with a real port \u2014 and `user@host` is another host', () => {
  assert.equal(hostOrigin('http://127.0.0.1:4748'), 'http://127.0.0.1:4748')
  assert.equal(hostOrigin('http://localhost:4747'), 'http://localhost:4747')
  // The lock is third-party input: `127.0.0.1:4748@evil.com` is a URL for `evil.com`, and a `fetch` or an
  // `href` would go there.
  assert.equal(hostOrigin('http://127.0.0.1:4748@evil.com'), undefined)
  assert.equal(hostOrigin('http://user:pass@127.0.0.1:4748'), undefined)
  assert.equal(hostOrigin('http://evil.com:4748'), undefined)
  assert.equal(hostOrigin('https://127.0.0.1:4748'), undefined)
  // A URL without a port, with a path, or with a crooked number is no address of a host of this machine.
  assert.equal(hostOrigin('http://127.0.0.1'), undefined)
  assert.equal(hostOrigin('http://127.0.0.1:0'), undefined)
  assert.equal(hostOrigin('http://127.0.0.1:70000'), undefined)
  assert.equal(hostOrigin('http://127.0.0.1:4748/iframe'), undefined)
  assert.equal(hostOrigin('http://127.0.0.1:4748?x=1'), undefined)
  assert.equal(hostOrigin('not a url'), undefined)
  assert.equal(hostOrigin(undefined), undefined)
})

test('two homes of the same project are one row, and it is this window\u2019s', () => {
  const scratch = { name: 'app', root: '/src/app', home: '/tmp/scratch/app', current: false }
  const central = { name: 'app', root: '/src/app', home: '/home/j/.ultimate/projects/app-1a2b3c4d', current: false }
  const here = { name: 'app', root: '/src/app', home: '/tmp/another/app', current: true }
  // The tile is one; the row kept is the window's own, so the actions address the home that is on screen.
  assert.deepEqual(uniqueByRoot([scratch, central, here]), [here])
  // Without this window's row, the first home stays — the same order, the same address.
  assert.deepEqual(uniqueByRoot([scratch, central]), [scratch])
  // Different projects are all kept, in order, and a row without a path is not a duplicate of anything.
  assert.deepEqual(uniqueByRoot([scratch, { ...central, root: '/src/other', name: 'other' }]), [
    scratch,
    { ...central, root: '/src/other', name: 'other' },
  ])
  assert.deepEqual(uniqueByRoot([]), [])
})

test('a home is shown as the central one it is, or in full when it is somewhere else', () => {
  assert.equal(homeLabel('/home/j/.ultimate/projects/app-1a2b3c4d'), '~/.ultimate/projects/app-1a2b3c4d')
  // A home elsewhere (an instance with its own ULTIMATE_HOME) is shown as it is: the panel says which
  // home the action addresses, and two different homes are not the same.
  assert.equal(homeLabel('/tmp/scratch/app'), '/tmp/scratch/app')
})

test('the stop button kills only what it started; the rest asks for confirmation', () => {
  const target: Target = { pid: 48362, url: 'http://127.0.0.1:4748' }
  // The pid the extension recorded is the lock's: it is its own host, and it stops straight away.
  assert.deepEqual(stopDecision(target, 48362, false), { action: 'stop', pid: 48362 })
  // Another live pid (born in a terminal, in a supervisor, by someone else): it asks for confirmation,
  // and the next click, which has already read the question, is the one that orders the stop.
  assert.deepEqual(stopDecision(target, undefined, false), { action: 'confirm', pid: 48362 })
  assert.deepEqual(stopDecision(target, 111, false), { action: 'confirm', pid: 48362 })
  assert.deepEqual(stopDecision(target, undefined, true), { action: 'stop', pid: 48362 })
})

test('a dead-pid lock is not a host: there is nothing to stop, and the row says stopped', () => {
  // `host.projects()` only publishes `running` when the lock's pid is alive: a dead-pid lock arrives
  // here as `undefined`, and that is what lets the button bring the project up.
  assert.deepEqual(stopDecision(undefined, undefined, false), { action: 'none' })
  assert.deepEqual(stopDecision(undefined, 48362, true), { action: 'none' })
  // The dead lock stays on disk, but the row — and the button — read only the live pid.
  assert.equal(stateWord({ name: 'inventory-api', root: '/x', current: false }), 'stopped')
})

/** A measurement of the rail's wave, with the time it was made at. */
const measurement = (
  working: number | null,
  openQuestions: number | null,
  extra: { reason?: string; at?: string } = {},
): Measurement => ({
  working,
  openQuestions: openQuestions,
  ...(extra.reason ? { reason: extra.reason } : {}),
  at: extra.at ?? '2026-11-10T03:22:43.079Z',
})

test('the dot of the tile: pulses working, green idle, grey stopped, hollow without an answer', () => {
  // The reading's own time is the reference: an indicator that ages is acceptable, one that lies is not.
  const now = Date.parse('2026-11-10T03:22:43.079Z')
  // Working: it is the app's mark class (`animate-pulse-dot bg-brand`), not a colour invented here.
  assert.equal(presence(running(2), measurement(2, 0), now), 'working')
  // Zero is a measurement: nothing working is idle for real.
  assert.equal(presence(running(0), measurement(0, 0), now), 'idle')
  // Stopped has nothing to measure — and a leftover measurement does not invent a host that is up.
  assert.equal(presence(stopped, measurement(3, 1), now), 'stopped')
  assert.equal(presence(stopped, undefined, now), 'stopped')
  // Up and with no reading yet (the wave did not come back): nothing is asserted.
  assert.equal(presence(running(1), undefined, now), 'unavailable')
  // The host that is up and did not answer **is not idle**: it is `unavailable`, with the reason at
  // hand.
  assert.equal(
    presence(running(null), measurement(null, null, { reason: 'no answer in 3s' }), now),
    'unavailable',
  )
  // It works even with a question open: both fit in the tile (the pulse and the number in amber).
  assert.equal(presence(running(1), measurement(1, 2), now), 'working')
  // A malformed number does not become work.
  assert.equal(presence(running(Number.NaN), measurement(Number.NaN, 0), now), 'idle')
})

test('the pulse ages: working only while the reading is newer than the wave', () => {
  const at = '2026-11-10T03:22:43.079Z'
  const now = Date.parse(at)
  const reading = measurement(2, 0, { at })
  // Just read: it pulses, it is happening now.
  assert.equal(presence(running(2), reading, now), 'working')
  // One millisecond before the wave's ceiling: still now.
  assert.equal(presence(running(2), reading, now + WAVE_INTERVAL - 1), 'working')
  // **At** the ceiling and older than it: the dot keeps the working colour and stops pulsing — the
  // pixel no longer claims what it cannot know.
  assert.equal(presence(running(2), reading, now + WAVE_INTERVAL), 'stale')
  assert.equal(presence(running(2), reading, now + 60 * 60_000), 'stale')
  // Idle and stopped have nothing to age: a still dot is a still dot.
  assert.equal(presence(running(0), measurement(0, 0, { at }), now + 60 * 60_000), 'idle')
  // A reading whose time cannot be parsed is not "now".
  assert.equal(presence(running(2), measurement(2, 0, { at: 'yesterday' }), now), 'stale')
  // A clock that is behind (a reading from the future) is not fire-and-forget: it is a fresh reading.
  assert.equal(fresh(at, now - 5000), true)
  assert.equal(fresh(at, now + WAVE_INTERVAL), false)
  assert.equal(fresh(undefined, now), false)
  assert.equal(WAVE_INTERVAL, 15_000)
})

test('the question number fits in the corner of the tile: 1..9, 9+ above, and nothing at zero', () => {
  assert.equal(questionCount(1), '1')
  assert.equal(questionCount(9), '9')
  // Above nine it does not fit in the corner: the number becomes a warning, not an exact piece of data.
  assert.equal(questionCount(10), '9+')
  assert.equal(questionCount(42), '9+')
  // Zero draws no counter at all, and what was not measured does not become a number either.
  assert.equal(questionCount(0), undefined)
  assert.equal(questionCount(null), undefined)
  assert.equal(questionCount(undefined), undefined)
  assert.equal(questionCount(Number.NaN), undefined)
  assert.equal(questionCount(-1), undefined)
})

test('the tile’s sentence says state, counts and the time of the measurement', () => {
  // Stopped: the usual sentence, because there is no reading at all to quote.
  assert.equal(tileTitle(stopped, undefined, undefined), 'analytics — stopped, click to start it')
  // Up: the state, the counts as the panel writes them, and **when** the measurement is from.
  assert.equal(
    tileTitle(running(2), measurement(2, 1), '21:53'),
    'inventory-api — running · 2 working · 1 unanswered question · measured at 21:53 — open it in this tab',
  )
  assert.equal(
    tileTitle(running(0), measurement(0, 0), '21:53'),
    'inventory-api — running · 0 working · no unanswered questions · measured at 21:53 — open it in this tab',
  )
  // The wave has not come back yet: the tile says it did not measure, instead of faking an idle.
  assert.equal(
    tileTitle(running(0), undefined, undefined),
    'inventory-api — running · not measured yet — open it in this tab',
  )
  // No answer: `counts unavailable` with the reason, and never a zero.
  assert.equal(
    tileTitle(running(null), measurement(null, null, { reason: 'no answer in 3s' }), '21:53'),
    'inventory-api — running · counts unavailable — no answer in 3s · measured at 21:53 — open it in this tab',
  )
  // This window's project: the sentence ends by saying that it is this window.
  assert.equal(
    tileTitle({ ...running(0), current: true }, measurement(0, 0), '21:53'),
    'inventory-api — running · 0 working · no unanswered questions · measured at 21:53 — this window',
  )
})

test('the wave keeps one measurement per project that is up, with the time of the reading', () => {
  const section: Section = {
    at: '2026-11-10T03:22:43.079Z',
    splash: true,
    projects: [
      running(2, 1),
      {
        name: 'stuck',
        root: '/t',
        current: false,
        running: { pid: 7, url: 'http://127.0.0.1:4751' },
        working: null,
        openQuestions: null,
        reason: 'no answer in 3s',
      },
      stopped,
      // A project that is up and only has the question count measured does not lose its entry.
      {
        name: 'questions-only',
        root: '/s',
        current: false,
        running: { pid: 8, url: 'http://127.0.0.1:4752' },
        openQuestions: 3,
      },
    ],
  }
  const measurements = readingWave(section)
  assert.deepEqual(Object.keys(measurements).sort(), ['/projects/inventory-api', '/s', '/t'])
  // The time is the reading's, not now's: the tile shows when the indicator is from.
  assert.equal(measurements['/projects/inventory-api'].at, section.at)
  assert.equal(measurements['/projects/inventory-api'].working, 2)
  assert.equal(measurements['/projects/inventory-api'].openQuestions, 1)
  // The silence of a stuck host arrives as `null` with the reason, not as zero.
  assert.deepEqual(measurements['/t'], {
    working: null,
    openQuestions: null,
    reason: 'no answer in 3s',
    at: section.at,
  })
  // A measured zero stays zero (and not `null`): it is an answer, not an absence.
  assert.deepEqual(readingWave({ at: section.at, splash: true, projects: [running(0, 0)] }), {
    '/projects/inventory-api': { working: 0, openQuestions: 0, at: section.at },
  })
  // Each row keeps the time **its own** host answered: a slow host in the wave does not make the others
  // claim an older reading.
  assert.deepEqual(
    readingWave({
      at: section.at,
      splash: true,
      projects: [{ ...running(2, 1), measuredAt: '2026-11-10T03:22:40.000Z' }],
    }),
    {
      '/projects/inventory-api': {
        working: 2,
        openQuestions: 1,
        at: '2026-11-10T03:22:40.000Z',
      },
    },
  )
  // Two projects sharing a folder name keep separate measurements, keyed by their homes.
  const pair: Section = {
    at: section.at,
    splash: true,
    projects: [
      {
        ...running(2, 1),
        name: 'web',
        root: '/work/trees/wt-1/src/packages/web',
        home: '/u/.ultimate/projects/web-11111111',
      },
      {
        ...running(0, 0),
        name: 'web',
        root: '/work/trees/wt-2/src/packages/web',
        home: '/u/.ultimate/projects/web-22222222',
      },
    ],
  }
  assert.deepEqual(readingWave(pair), {
    '/u/.ultimate/projects/web-11111111': { working: 2, openQuestions: 1, at: section.at },
    '/u/.ultimate/projects/web-22222222': { working: 0, openQuestions: 0, at: section.at },
  })
  // No project up: no measurement, and no invented entry.
  assert.deepEqual(readingWave({ at: section.at, splash: true, projects: [stopped] }), {})
})

test('the splash is off when the disable list names it', () => {
  assert.equal(splashEnabled({ extensions: { disable: ['splash'] } }), false)
  assert.equal(splashEnabled({ extensions: { disable: ['splash', 'rate-limiter'] } }), false)
  // A missing file, without the key, or with something else in the list: nothing turned the splash off.
  assert.equal(splashEnabled(undefined), true)
  assert.equal(splashEnabled({}), true)
  assert.equal(splashEnabled({ extensions: {} }), true)
  assert.equal(splashEnabled({ extensions: { disable: ['rate-limiter'] } }), true)
  // What the core ignores whole (broken JSON, an `extensions` that is not an object) is read as on.
  assert.equal(splashEnabled([]), true)
  assert.equal(splashEnabled({ extensions: [] }), true)
  assert.equal(splashEnabled({ extensions: 'splash' }), true)
  assert.equal(splashEnabled({ extensions: { disable: 'splash' } }), true)
})

test('turning the splash off puts splash in disable once, and turning it on takes it out', () => {
  // Turning off a file that does not speak of the splash yet: the entry is born once only.
  assert.deepEqual(adjustSplash({}, false), { extensions: { disable: ['splash'] } })
  // Turning it on takes the name out of the list — and the other entries stay where they were.
  assert.deepEqual(adjustSplash({ extensions: { disable: ['rate-limiter', 'splash'] } }, true), {
    extensions: { disable: ['rate-limiter'] },
  })
  // No duplicating: turning off what is already off does not touch the object (nor the file).
  const disabled = { extensions: { disable: ['splash'] } }
  assert.equal(adjustSplash(disabled, false), disabled)
  // And turning on what is already on does not rewrite anything either.
  const enabled = { modelFamilies: { fast: { model: 'anthropic/x' } } }
  assert.equal(adjustSplash(enabled, true), enabled)
  // The other keys of the file are what the user wrote: they all stay, at any level.
  const full = {
    modelFamilies: { default: 'fast' },
    lander: { checks: [['node --test', { timeout: 120 }]] },
    extensions: { enable: ['parallel'], disable: ['rate-limiter'], orphans: 'not mine' },
  }
  assert.deepEqual(adjustSplash(full, false), {
    ...full,
    extensions: { ...full.extensions, disable: ['rate-limiter', 'splash'] },
  })
  // `extensions.enable` is never touched: `disable` wins over `enable` in the same layer, so turning it
  // off works even with the splash there — and turning it on takes nothing out of it.
  assert.deepEqual(adjustSplash({ extensions: { enable: ['splash'] } }, false), {
    extensions: { enable: ['splash'], disable: ['splash'] },
  })
  assert.deepEqual(adjustSplash({ extensions: { enable: ['splash'], disable: ['splash'] } }, true), {
    extensions: { enable: ['splash'], disable: [] },
  })
})

test('the splash refuses, without writing, what the core would refuse whole', () => {
  // An `extensions` that is not an object would make the core throw the whole file away — and the user
  // would lose the other keys. Refusing is the only honest way out.
  for (const crooked of [[], 'splash', null, 3]) {
    assert.throws(
      () => adjustSplash({ extensions: crooked }, false),
      /extensions must be a JSON object/,
    )
  }
  // A list that is not a list of names is not rewritten either.
  assert.throws(() => adjustSplash({ extensions: { disable: 'splash' } }, false), /array of names/)
  assert.throws(() => adjustSplash({ extensions: { disable: [1] } }, true), /array of names/)
  assert.throws(() => adjustSplash({ extensions: { disable: {} } }, true), /array of names/)
  // A file that is not an object is no settings at all.
  for (const crooked of [[], 'x', null, undefined, 7]) {
    assert.throws(() => adjustSplash(crooked, false), /settings must be a JSON object/)
  }
  assert.equal(userSettings('/home/juliano'), '/home/juliano/.ultimate/settings.json')
})

test('the splash button’s sentence says the state and what the click does', () => {
  assert.equal(splashLabel(true), 'Splash on project switch: on — turn it off')
  assert.equal(splashLabel(false), 'Splash on project switch: off — turn it on')
  // Before the first reading the button does not guess a state.
  assert.equal(splashLabel(undefined), 'Splash on project switch: unknown')
})

// The home is what is stored, not the project's name: a name can repeat, and the `list` returns `home`.
const home = '/home/j/.ultimate/projects/app-1a2b3c4d'
const other = '/home/j/.ultimate/projects/other-5e6f7a8b'
/** This machine's home: the `~` of the panel and of the settings file is expanded against it. */
const machine = '/home/j'

test('the homes the machine hides are read from projects.hidden, and a crooked file hides nobody', () => {
  assert.deepEqual(hiddenHomes({ projects: { hidden: [home] } }), [home])
  assert.deepEqual(hiddenHomes({ projects: { hidden: [home, other] } }), [home, other])
  // Nothing hidden: no file, no `projects`, no `hidden`, an empty list.
  assert.deepEqual(hiddenHomes(undefined), [])
  assert.deepEqual(hiddenHomes({}), [])
  assert.deepEqual(hiddenHomes({ projects: {} }), [])
  assert.deepEqual(hiddenHomes({ projects: { hidden: [] } }), [])
  // What the core would not read whole hides nobody either: a broken shape is not a list of homes.
  assert.deepEqual(hiddenHomes([]), [])
  assert.deepEqual(hiddenHomes({ projects: [] }), [])
  assert.deepEqual(hiddenHomes({ projects: 'app' }), [])
  assert.deepEqual(hiddenHomes({ projects: { hidden: home } }), [])
  assert.deepEqual(hiddenHomes({ projects: { hidden: {} } }), [])
  // A list with something else inside it: what is not a home is not a home to hide.
  assert.deepEqual(hiddenHomes({ projects: { hidden: [home, 3, null, {}, other] } }), [home, other])
})

test('hiding a home puts it in projects.hidden once, and showing it again takes it out', () => {
  // Hiding the first project has nothing to preserve but the other keys.
  assert.deepEqual(adjustHidden({}, home, true, machine), { projects: { hidden: [home] } })
  assert.deepEqual(adjustHidden({ projects: { hidden: [other] } }, home, true, machine), {
    projects: { hidden: [other, home] },
  })
  // No duplicating: hiding what is already hidden does not touch the object (nor the file).
  const listed = { projects: { hidden: [home] } }
  assert.equal(adjustHidden(listed, home, true, machine), listed)
  // Showing it again takes only its own home out — and leaves an empty list rather than a deleted key.
  assert.deepEqual(adjustHidden({ projects: { hidden: [other, home] } }, home, false, machine), {
    projects: { hidden: [other] },
  })
  assert.deepEqual(adjustHidden({ projects: { hidden: [home] } }, home, false, machine), {
    projects: { hidden: [] },
  })
  // Showing a home that is not hidden does not rewrite anything either.
  const notListed = { projects: { hidden: [other] } }
  assert.equal(adjustHidden(notListed, home, false, machine), notListed)
  // The other keys of the file are what the user wrote: they all stay, at any level — including the keys
  // of `projects` itself.
  const full = {
    modelFamilies: { default: 'fast' },
    lander: { checks: [['node --test', { timeout: 120 }]] },
    extensions: { disable: ['splash'] },
    projects: { hidden: [other], note: 'mine' },
  }
  assert.deepEqual(adjustHidden(full, home, true, machine), {
    ...full,
    projects: { hidden: [other, home], note: 'mine' },
  })
})

test('a home written with ~ or with a trailing slash is the same home', () => {
  assert.equal(homeKey(home, machine), home)
  assert.equal(homeKey('~/.ultimate/projects/app-1a2b3c4d', machine), home)
  assert.equal(homeKey('~/.ultimate/projects/app-1a2b3c4d/', machine), home)
  assert.equal(homeKey('/home/j/.ultimate/other/../projects/app-1a2b3c4d', machine), home)
  // A path of somewhere else, or something that is not an absolute path, matches no home of the machine.
  assert.equal(
    homeKey('/home/other/.ultimate/projects/app-1a2b3c4d', machine),
    '/home/other/.ultimate/projects/app-1a2b3c4d',
  )
  assert.equal(homeKey('app', machine), 'app')
  // A list written by hand with the `~` the panel shows hides the project — and asking for it again (or
  // taking it out of the list) knows it is the same home, written the other way.
  assert.deepEqual(withoutHidden([{ home }], ['~/.ultimate/projects/app-1a2b3c4d'], machine), [])
  assert.equal(isHidden(home, ['~/.ultimate/projects/app-1a2b3c4d'], machine), true)
  assert.equal(isHidden(home, [], machine), false)
  assert.deepEqual(
    adjustHidden({ projects: { hidden: ['~/.ultimate/projects/app-1a2b3c4d'] } }, home, false, machine),
    { projects: { hidden: [] } },
  )
  const tilde = { projects: { hidden: ['~/.ultimate/projects/app-1a2b3c4d'] } }
  assert.equal(adjustHidden(tilde, home, true, machine), tilde)
})

test('forgetting refuses, without writing, what it cannot rewrite whole', () => {
  // A file that is not an object is no settings at all.
  for (const crooked of [[], 'x', null, undefined, 7]) {
    assert.throws(() => adjustHidden(crooked, home, true, machine), /settings must be a JSON object/)
  }
  // A `projects` that is not an object, and a `hidden` that is not a list of homes: the core would throw
  // the whole file away, and the user would lose the other keys.
  for (const crooked of [[], 'app', null, 3]) {
    assert.throws(
      () => adjustHidden({ projects: crooked }, home, true, machine),
      /projects must be a JSON object/,
    )
  }
  assert.throws(
    () => adjustHidden({ projects: { hidden: home } }, home, true, machine),
    /must be an array of homes/,
  )
  assert.throws(
    () => adjustHidden({ projects: { hidden: [1] } }, home, false, machine),
    /must be an array of homes/,
  )
  assert.throws(
    () => adjustHidden({ projects: { hidden: {} } }, home, false, machine),
    /must be an array of homes/,
  )
})

test('the rail does not draw a hidden home, and draws the rest as they came', () => {
  const app = { name: 'app', root: '/src/app', home, current: false }
  const elsewhere = { name: 'other', root: '/src/other', home: other, current: false }
  assert.deepEqual(withoutHidden([app, elsewhere], [], machine), [app, elsewhere])
  assert.deepEqual(withoutHidden([app, elsewhere], [home], machine), [elsewhere])
  assert.deepEqual(withoutHidden([app, elsewhere], [other, home], machine), [])
  // The home that is not among the rows hides nobody, and the rows come back untouched and in order.
  assert.deepEqual(
    withoutHidden([app, elsewhere], ['/home/j/.ultimate/projects/gone-00000000'], machine),
    [app, elsewhere],
  )
  // A row without a home cannot be told apart: it stays.
  const nameless = { name: 'x' }
  assert.deepEqual(withoutHidden([nameless], [home], machine), [nameless])
})

/** A host the update button may restart, as the action found it: up, on loopback, running old code. */
const candidate = (over: Partial<Candidate> & { name: string; home: string }): Candidate => ({
  self: false,
  origin: 'http://127.0.0.1:4750',
  restart: true,
  build: 'build-1',
  generation: 1,
  ...over,
})

test('only the hosts that answered `restart` enter the list, this window’s own last', () => {
  const plan = restartPlan(
    [
      candidate({ name: 'app', home: '/h/app' }),
      // Up, but running the clone's own code: no restart is owed.
      candidate({ name: 'api', home: '/h/api', restart: false }),
      // Did not say (an older build of this extension): nothing to act on.
      candidate({ name: 'web', home: '/h/web', restart: undefined }),
      // Nowhere to ask: a lock that names no address of this machine is no candidate.
      candidate({ name: 'lost', home: '/h/lost', origin: undefined }),
      // This window's host: it is in the list, and it is the last line, because the process answering the
      // click is the one that must not be touched mid-way.
      candidate({ name: 'me', home: '/h/me', self: true, origin: undefined }),
    ],
    {},
    1_000,
  )
  assert.deepEqual(
    plan.map((target) => target.name),
    ['app', 'me'],
  )
  assert.deepEqual(
    plan.map((target) => target.key),
    ['/h/app@build-1', '/h/me@build-1'],
  )
  assert.equal(plan[1].self, true)
  // Nothing was tried yet: nothing is held.
  assert.deepEqual(
    plan.map((target) => target.held),
    [undefined, undefined],
  )
})

test('the anti-loop window holds the same home and build, and lets it go after it', () => {
  const now = 1_700_000_000_000
  const key = restartKey('/h/app', 'build-1')
  assert.equal(heldSince({}, key, now), undefined)
  assert.equal(heldSince({ [key]: now - 60_000 }, key, now), now - 60_000)
  // Just inside the window: still held; exactly at its edge: free again.
  assert.equal(heldSince({ [key]: now - RESTART_WINDOW + 1 }, key, now), now - RESTART_WINDOW + 1)
  assert.equal(heldSince({ [key]: now - RESTART_WINDOW }, key, now), undefined)
  // A stamp from the future (two windows with clocks apart) counts as inside it: the window is kept by
  // waiting, never by restarting sooner.
  assert.equal(heldSince({ [key]: now + 5_000 }, key, now), now + 5_000)
})

test('a host that restarted comes back on another build, so its stamp does not hold it', () => {
  const now = 1_700_000_000_000
  const attempts = { [restartKey('/h/app', 'old')]: now - 60_000 }
  const [plan] = restartPlan([candidate({ name: 'app', home: '/h/app', build: 'new' })], attempts, now)
  assert.equal(plan.key, '/h/app@new')
  assert.equal(plan.held, undefined)
  // The same host on the same build is the one the window holds — and the plan says since when.
  const [held] = restartPlan([candidate({ name: 'app', home: '/h/app', build: 'old' })], attempts, now)
  assert.equal(held.held, now - 60_000)
  // This window's own host is held like any other: a swap that was rolled back does not come back on another
  // build, and asking for it again inside the window would loop.
  const key = restartKey('/h/me', 'build-1')
  const [self] = restartPlan(
    [candidate({ name: 'me', home: '/h/me', self: true, origin: undefined })],
    { [key]: now - 120_000 },
    now,
  )
  assert.equal(self.self, true)
  assert.equal(self.held, now - 120_000)
})

test('the attempts file keeps what is inside the window and drops the rest', () => {
  const now = 1_700_000_000_000
  const inside = now - 60_000
  const outside = now - RESTART_WINDOW - 1
  assert.deepEqual(stampsAfter({ app: inside, api: outside }, ['web'], now), {
    app: inside,
    web: now,
  })
  // Stamping the same key again moves its line instead of adding a second one.
  assert.deepEqual(stampsAfter({ app: inside }, ['app'], now), { app: now })
})

test('a crooked attempts file is no attempt at all', () => {
  for (const crooked of [null, [], 'x', 7, undefined]) assert.deepEqual(restartLog(crooked), {})
  // A value that is not an epoch ms is not an attempt either: reading it as one would hold a restart nobody
  // tried.
  assert.deepEqual(restartLog({ ok: 5, text: 'yesterday', infinite: Infinity, negative: -1 }), { ok: 5 })
  assert.equal(restartsFile('/home/j'), '/home/j/.ultimate/projects-restarts.json')
})

test('the pull is owed only when the clone is behind or an install is owed', () => {
  assert.equal(pullOwed(undefined), false)
  assert.equal(pullOwed({ behind: 0, install: false }), false)
  assert.equal(pullOwed({ behind: 2, install: false }), true)
  assert.equal(pullOwed({ behind: 0, install: true }), true)
})

test('the button promises what it counts, and is not on the rail when there is nothing', () => {
  assert.equal(updateTitle({}), undefined)
  assert.equal(updateTitle({ behind: 0, restart: 0 }), undefined)
  assert.equal(
    updateTitle({ behind: 5, restart: 2 }),
    'Update and restart: update 5 commits · restart 2 projects',
  )
  assert.equal(
    updateTitle({ behind: 1, restart: 1 }),
    'Update and restart: update 1 commit · restart 1 project',
  )
  assert.equal(updateTitle({ restart: 3 }), 'Update and restart: restart 3 projects')
  assert.equal(updateTitle({ behind: 1 }), 'Update and restart: update 1 commit')
  // A diverged clone is the pull that will be refused: the button promises the restart it will do, and says
  // why the update is not part of it — it never promises an update the pull would refuse.
  assert.equal(
    updateTitle({ behind: 1, restart: 2, refused: 'main has diverged from origin/main' }),
    'Restart only: restart 2 projects · main has diverged from origin/main, so the update waits',
  )
  // With nothing to restart, the click would only be refused: no button at all.
  assert.equal(
    updateTitle({ behind: 1, restart: 0, refused: 'main has diverged from origin/main' }),
    undefined,
  )
  // Every other refusal is the clone in the middle of something, and the title stays what it was: the
  // refusal is what the click reports instead of doing.
  assert.equal(
    updateTitle({ behind: 1, restart: 1, refused: 'The checkout has uncommitted changes' }),
    'Update and restart: update 1 commit · restart 1 project',
  )
  // A refusal with nothing behind it does not make the pull part of the promise either.
  assert.equal(
    updateTitle({ restart: 1, refused: 'main has diverged from origin/main' }),
    'Update and restart: restart 1 project',
  )
})

test('only a diverged clone goes on after the refusal: everything else is the clone mid-way', () => {
  // The sentence the update's own check writes when the clone has commits upstream lacks and origin has more.
  assert.equal(afterRefusal('main has diverged from origin/main'), 'restart')
  assert.equal(afterRefusal('ultimate/98df0c-13368 has diverged from origin/ultimate/98df0c-13368'), 'restart')
  // Every other refusal leaves the clone half-way through something: uncommitted work, another branch, the
  // lander landing, another Ultimate holding the lock, an update that answered nothing.
  for (const refused of [
    undefined,
    '',
    'The checkout has uncommitted changes',
    'The checkout is on a detached HEAD, not main',
    'The lander is landing into this clone',
    'Another Ultimate is updating this clone',
    'the update extension answered nothing',
    // A sentence about a divergence that is not the update's own is not a promise either.
    'main has diverged from origin/dev',
    'has diverged from origin/main',
  ])
    assert.equal(afterRefusal(refused), 'stop', `should stop: ${String(refused)}`)
})

test('a restart is proved by the generation that serves, not by the port', () => {
  // The port keeps answering throughout the supervisor's swap, with the old process.
  assert.equal(restartServed({ generation: 4 }, 4), true)
  assert.equal(restartServed({ generation: 5 }, 4), true)
  assert.equal(restartServed({ generation: 3 }, 4), false)
  assert.equal(restartServed({}, 4), false)
  assert.equal(restartServed(undefined, 4), false)
})

test('the summary says what came of each host, and the pull says what moved', () => {
  assert.equal(outcomeLine({ name: 'app', result: 'restarted', seconds: 4 }), 'app — restarted in 4s')
  assert.equal(
    outcomeLine({ name: 'api', result: 'failed', reason: 'no answer in 20s' }),
    'api — no answer in 20s',
  )
  assert.equal(
    outcomeLine({ name: 'web', result: 'held', reason: 'tried 3 min ago' }),
    'web — held, tried 3 min ago',
  )
  assert.equal(outcomeLine({ name: 'me', result: 'self' }), 'me — this window restarts itself')
  // A failure with no reason still says it did not come back.
  assert.equal(outcomeLine({ name: 'x', result: 'failed' }), 'x — did not come back')
  const pull = (over: Partial<Extract<PullResult, { ok: true }>>): PullResult => ({
    ok: true,
    from: 'aaaaaaa',
    to: 'bbbbbbb',
    commits: 2,
    install: 'skipped',
    ...over,
  })
  assert.equal(pullLine(pull({})), 'updated 2 commits (aaaaaaa → bbbbbbb)')
  assert.equal(
    pullLine(pull({ commits: 1, install: 'done' })),
    'updated 1 commit (aaaaaaa → bbbbbbb) · packages installed',
  )
  assert.equal(pullLine(pull({ install: 'failed' })), 'updated 2 commits (aaaaaaa → bbbbbbb) · install failed')
  // A failed install carries the line that says why — the last thing pnpm wrote, not a made-up summary.
  assert.equal(
    pullLine(pull({ install: 'failed', installError: 'progress\nERR_PNPM_LOCKFILE_BREAKING_CHANGE\n' })),
    'updated 2 commits (aaaaaaa → bbbbbbb) · install failed: ERR_PNPM_LOCKFILE_BREAKING_CHANGE',
  )
  // A restart whose seconds did not come says it restarted, never "in 0s": an invented zero is the one thing
  // this extension must not print.
  assert.equal(outcomeLine({ name: 'app', result: 'restarted' }), 'app — restarted')
  // A refusal is reported whole: it is what stopped the rest of the click.
  assert.equal(
    pullLine({ ok: false, refused: 'The clone has uncommitted changes' }),
    'pull refused: The clone has uncommitted changes',
  )
  // The one the click survives says so: the hosts come back onto the code already on disk.
  assert.equal(
    pullLine({ ok: false, refused: 'main has diverged from origin/main' }, true),
    'pull refused: main has diverged from origin/main — restarting what is already here',
  )
})

test('how long ago a restart was tried, in the words of a line', () => {
  const now = 1_700_000_000_000
  assert.equal(ago(now - 1_000, now), 'just now')
  assert.equal(ago(now - 42_000, now), '42s ago')
  assert.equal(ago(now - 3 * 60_000, now), '3 min ago')
  assert.equal(ago(now - 2 * 3_600_000, now), '2h ago')
  // A stamp from the future never reads as a negative time.
  assert.equal(ago(now + 5_000, now), 'just now')
})

/* ------------------------------------------------------------------------------------------------
 * The nightly update: `projects.update.at` of this machine's settings, the hour, the election, the line
 * the morning reads and the retry after a busy machine. Nothing here touches a disk or a clock: every
 * case is a fixture.
 * ------------------------------------------------------------------------------------------------ */

test('the nightly update is off until the settings name an hour, and a crooked hour is not midnight', () => {
  // Absent, an empty `projects`, or one without `update`: off. The factory state of every machine.
  assert.deepEqual(nightlyAt({}), {})
  assert.deepEqual(nightlyAt({ projects: { hidden: ['~/x'] } }), {})
  assert.deepEqual(nightlyAt({ projects: { update: {} } }), {})
  assert.deepEqual(nightlyAt(undefined), {})
  // A local time, `HH:MM`, becomes minutes after midnight.
  assert.deepEqual(nightlyAt({ projects: { update: { at: '03:00' } } }), { at: 180 })
  assert.deepEqual(nightlyAt({ projects: { update: { at: '00:00' } } }), { at: 0 })
  assert.deepEqual(nightlyAt({ projects: { update: { at: '23:59' } } }), { at: 1439 })
  // What is not `HH:MM` is ignored with the reason said out loud — never "midnight by accident".
  for (const at of ['3:00', '24:00', '03:60', '03:00:00', '', 'three']) {
    const parsed = nightlyAt({ projects: { update: { at } } })
    assert.equal(parsed.at, undefined, `${JSON.stringify(at)} is not a local time`)
    assert.match(parsed.problem ?? '', /HH:MM/, `${JSON.stringify(at)} says why it is refused`)
  }
  assert.match(nightlyAt({ projects: { update: { at: 3 } } }).problem ?? '', /HH:MM/)
  assert.match(nightlyAt({ projects: { update: '03:00' } }).problem ?? '', /projects\.update/)
  // A day is a local calendar day and an hour goes both ways.
  assert.equal(localDay(new Date(2026, 4, 12, 23, 30)), '2026-05-12')
  assert.equal(localDay(new Date(2026, 0, 2, 0, 5)), '2026-01-02')
  assert.equal(clock(180), '03:00')
  assert.equal(clock(0), '00:00')
  assert.equal(clock(1439), '23:59')
  assert.equal(minutesOf('03:00'), 180)
  assert.equal(minutesOf('3:00'), undefined)
})

test('the night runs when its hour comes, catches up a machine that slept, and never twice a day', () => {
  // Before the hour, with no record for today: one timer for the rest of the wait.
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 2, 0), 180, undefined), {
    kind: 'wait',
    delayMs: 60 * 60_000,
  })
  // The hour itself: run.
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 3, 0), 180, '2026-05-11'), { kind: 'run' })
  // The hour came and the machine was asleep, the window closed, or the host was down at 03:00: the day
  // has no record, so the run comes now, the first time the host is up again.
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 9, 15), 180, '2026-05-11'), { kind: 'run' })
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 9, 15), 180, undefined), { kind: 'run' })
  // Today already ran: the next one is tomorrow's hour, however late today is.
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 9, 15), 180, '2026-05-12'), {
    kind: 'wait',
    delayMs: 17 * 60 * 60_000 + 45 * 60_000,
  })
  // The hour was moved later after the night already ran: today is done, so it waits for tomorrow's hour
  // — never a second run in the same day.
  assert.deepEqual(nightPlan(new Date(2026, 4, 12, 12, 0), 22 * 60, '2026-05-12'), {
    kind: 'wait',
    delayMs: 34 * 60 * 60_000,
  })
  // The day turned over: yesterday's run does not count for today, and the hour is still ahead.
  assert.deepEqual(nightPlan(new Date(2026, 4, 13, 0, 30), 180, '2026-05-12'), {
    kind: 'wait',
    delayMs: 2.5 * 60 * 60_000,
  })
  // Midnight as the hour, at midnight: due.
  assert.deepEqual(nightPlan(new Date(2026, 4, 13, 0, 0), 0, '2026-05-12'), { kind: 'run' })
})

test('the night is a file named by its day, and the newest one is the one to read', () => {
  assert.equal(
    nightlyFile('/home/u', '2026-05-12'),
    '/home/u/.ultimate/projects-update-2026-05-12.json',
  )
  assert.deepEqual(
    nightlyDays([
      'projects-update-2026-05-11.json',
      'projects-update-2026-05-12.json',
      'projects-shown.json',
      'projects-update.json',
      'projects-restarts.json',
      'projects-update-not-a-day.json',
    ]),
    ['2026-05-12', '2026-05-11'],
  )
  assert.deepEqual(nightlyDays([]), [])
})

test('the election is the exclusive creation of the night: one host wins, the rest do nothing', () => {
  // No error from the exclusive create: this host took the turn.
  assert.equal(tookTurn(undefined), true)
  assert.equal(tookTurn(null), true)
  // The file already exists: another host of the machine took it, and this one does nothing at all.
  assert.equal(tookTurn(Object.assign(new Error('EEXIST'), { code: 'EEXIST' })), false)
  // Anything else is a real failure and is not swallowed as "somebody else has it".
  assert.throws(() => tookTurn(Object.assign(new Error('no space'), { code: 'ENOSPC' })), /no space/)
})

test('a night’s record is read whole or not at all, and a crooked part does not lose the turn', () => {
  const record = {
    day: '2026-05-12',
    at: '03:00',
    by: '/home/u/.ultimate/projects/app-1a2b3c4d',
    claimedAt: '2026-05-12T06:00:00.000Z',
    attempts: 1,
    retryAt: '2026-05-12T06:45:00.000Z',
    result: {
      outcome: 'ran',
      at: '2026-05-12T06:00:20.000Z',
      line: 'Nightly update: 120 commits, 3b2f1a0 → 9c1d2e4',
      lines: ['updated 120 commits (3b2f1a0 → 9c1d2e4)'],
      supervisor: true,
    },
    seenAt: '2026-05-12T09:00:00.000Z',
  }
  assert.deepEqual(nightRecord(record), record)
  // A file that is not a record is no record: nothing is repaired, nothing is half-read.
  assert.equal(nightRecord('nope'), undefined)
  assert.equal(nightRecord({ ...record, day: 'May 12' }), undefined)
  assert.equal(nightRecord({ ...record, at: '3am' }), undefined)
  assert.equal(nightRecord({ ...record, by: '' }), undefined)
  assert.equal(nightRecord({ ...record, claimedAt: undefined }), undefined)
  // A result nobody understands is dropped; the turn it names — and its retry — stay.
  const crooked = nightRecord({ ...record, result: { outcome: 'maybe', at: 3 } })
  assert.equal(crooked?.day, '2026-05-12')
  assert.equal(crooked?.result, undefined)
  assert.equal(crooked?.retryAt, '2026-05-12T06:45:00.000Z')
  // A retry whose time does not parse is no retry at all.
  assert.equal(nightRecord({ ...record, retryAt: 'later' })?.retryAt, undefined)
})

test('the morning reads one line: what moved, what restarted, what failed, what it stepped aside for', () => {
  const restarted = (name: string, seconds: number) =>
    ({ name, result: 'restarted', seconds }) as const
  const moved = {
    pull: { ok: true, from: '3b2f1a0', to: '9c1d2e4', commits: 120, install: 'skipped' },
    projects: [restarted('api', 1), restarted('web', 2), restarted('billing-app', 1)],
    restartSelf: false,
  } as const
  const ran = nightReport({ kind: 'ran', report: { ...moved, projects: [...moved.projects] } }, 'now')
  assert.equal(ran.outcome, 'ran')
  assert.equal(ran.line, 'Nightly update: 120 commits, 3b2f1a0 → 9c1d2e4 · restarted 3 projects in 4s')
  assert.deepEqual(ran.lines, [
    'updated 120 commits (3b2f1a0 → 9c1d2e4)',
    'api — restarted in 1s',
    'web — restarted in 2s',
    'billing-app — restarted in 1s',
  ])
  // A quiet night has no line at all: the rail then shows no item.
  const quiet = nightReport({ kind: 'ran', report: { projects: [], restartSelf: false } }, 'now')
  assert.equal(quiet.line, undefined)
  assert.equal(quiet.outcome, 'ran')
  // The clone refusing the pull stops everything, and the line says what stopped it.
  const refused = nightReport(
    { kind: 'ran', report: { pull: { ok: false, refused: 'The clone has uncommitted changes' }, projects: [], restartSelf: false } },
    'now',
  )
  assert.equal(refused.outcome, 'failed')
  assert.equal(
    refused.line,
    'Nightly update: pull refused: The clone has uncommitted changes — nothing restarted',
  )
  // The one refusal the button survives: the hosts come back onto what is already on disk, and the night is
  // its own outcome — not `failed`, and the line says what the merge waits for.
  const diverged = nightReport(
    {
      kind: 'ran',
      report: {
        pull: { ok: false, refused: 'main has diverged from origin/main' },
        projects: [restarted('api', 2)],
        restartSelf: false,
      },
    },
    'now',
  )
  assert.equal(diverged.outcome, 'diverged')
  assert.equal(
    diverged.line,
    'Nightly update: the clone has commits of its own that origin/main does not, so the pull waits for a merge · restarted 1 project in 2s',
  )
  // A host that did not come back is in the line, and the night is red for it.
  const broken = nightReport(
    {
      kind: 'ran',
      report: {
        projects: [
          restarted('api', 2),
          { name: 'web', result: 'failed', reason: 'no answer in 20s' },
          { name: 'cli', result: 'held', reason: 'tried 3 min ago' },
        ],
        restartSelf: false,
      },
    },
    'now',
  )
  assert.equal(broken.outcome, 'failed')
  assert.equal(broken.line, 'Nightly update: restarted 1 project in 2s · 1 failed (web) · 1 held back')
  // A failed install is said, and it is not a success.
  const install = nightReport(
    {
      kind: 'ran',
      report: {
        pull: { ok: true, from: 'aaaaaaa', to: 'bbbbbbb', commits: 2, install: 'failed' },
        projects: [],
        restartSelf: false,
      },
    },
    'now',
  )
  assert.equal(install.outcome, 'failed')
  assert.equal(install.line, 'Nightly update: 2 commits, aaaaaaa → bbbbbbb · install failed')
  // `bin/` changed: a restart swaps the core, never the supervisor, and the line says what to do instead
  // of pretending the machine is fully updated.
  const supervisor = nightReport(
    {
      kind: 'ran',
      report: {
        pull: {
          ok: true,
          from: 'aaaaaaa',
          to: 'bbbbbbb',
          commits: 3,
          install: 'skipped',
          layers: { bin: true },
        },
        projects: [restarted('api', 2)],
        restartSelf: false,
      },
    },
    'now',
  )
  assert.equal(supervisor.supervisor, true)
  assert.equal(
    supervisor.line,
    'Nightly update: 3 commits, aaaaaaa → bbbbbbb · restarted 1 project in 2s · bin/ changed: the new supervisor needs a manual stop and start',
  )
  // A machine that was working is not a failure: it stepped aside, and says for how long.
  const busy = nightReport({ kind: 'busy', working: ['api', 'web'], retry: true }, 'now')
  assert.equal(busy.outcome, 'busy')
  assert.equal(
    busy.line,
    'Nightly update skipped: 2 projects were working (api, web) — trying again in 45 min',
  )
  const busyOnce = nightReport({ kind: 'busy', working: ['api'], retry: false }, 'now')
  assert.equal(
    busyOnce.line,
    'Nightly update skipped: 1 project was working (api) — the next run is tomorrow',
  )
  // A machine with more working projects than it names says there are more.
  const busyMany = nightReport(
    { kind: 'busy', working: ['api', 'web', 'cli', 'billing-app'], retry: true },
    'now',
  )
  assert.equal(
    busyMany.line,
    'Nightly update skipped: 4 projects were working (api, web, cli, …) — trying again in 45 min',
  )
  // The host that took the night swapped its own core: the record is read on every rail of the machine, so it
  // never says "this window".
  const itself = nightReport(
    {
      kind: 'ran',
      report: { projects: [{ name: 'app-one', result: 'self' }], restartSelf: true },
    },
    'now',
  )
  assert.deepEqual(itself.lines, ['app-one — restarted itself'])
  assert.equal(itself.line, 'Nightly update: restarted 1 project')
  // What worked is not what is out of the question.
  const failed = nightReport({ kind: 'failed', reason: 'the update extension is not enabled' }, 'now')
  assert.equal(failed.outcome, 'failed')
  assert.equal(failed.line, 'Nightly update failed: the update extension is not enabled')
})

test('a diverged night is its own outcome: amber, with the number of your commits and the merge it waits for', () => {
  const restarted = (name: string, seconds: number) => ({ name, result: 'restarted', seconds }) as const
  const night = (ahead: number | undefined, projects: UpdateReport['projects'], compare?: string) =>
    nightReport(
      {
        kind: 'ran',
        report: {
          pull: { ok: false, refused: 'main has diverged from origin/main' },
          projects,
          restartSelf: false,
          diverged: { branch: 'main', ...(ahead ? { ahead } : {}), ...(compare ? { compare } : {}) },
        },
      },
      'now',
    )
  // The night of the report: six of your commits are not on origin, the pull cannot fast-forward, and every
  // host that ran old code came back — a full night that is neither `ran` nor `failed`.
  const six = night(6, [restarted('api', 4), restarted('web', 21)])
  assert.equal(six.outcome, 'diverged')
  assert.equal(
    six.line,
    'Nightly update: 6 commits of yours are not on origin/main, so the pull waits for a merge · restarted 2 projects in 25s',
  )
  // The detail behind it is the hosts: the panel already shows the notice as the line, and does not say it
  // twice.
  assert.deepEqual(six.lines, ['api — restarted in 4s', 'web — restarted in 21s'])
  assert.deepEqual(six.diverged, { branch: 'main', ahead: 6 })
  // Nothing to restart: the line stays. The merge is the information, not "nothing to do".
  const waiting = night(1, [])
  assert.equal(waiting.outcome, 'diverged')
  assert.equal(
    waiting.line,
    'Nightly update: 1 commit of yours is not on origin/main, so the pull waits for a merge',
  )
  // A reading with no `ahead` says the same thing without a number — never an invented zero.
  const unknownAhead = night(undefined, [])
  assert.equal(unknownAhead.outcome, 'diverged')
  assert.equal(
    unknownAhead.line,
    'Nightly update: the clone has commits of its own that origin/main does not, so the pull waits for a merge',
  )
  // The branch is the one the refusal names, and the comparison is carried for the panel.
  const compare = 'https://diffshub.com/julianojulio/ultimate-extensions/compare/aaaaaaa...bbbbbbb'
  assert.deepEqual(night(2, [], compare).diverged, { branch: 'main', ahead: 2, compare })
  // The rule is not changed by any of it: a refusal the click stops on is `failed`, and so is a host that did
  // not come back — the divergence is said alongside, never instead.
  const dirty = nightReport(
    { kind: 'ran', report: { pull: { ok: false, refused: 'The clone has uncommitted changes' }, projects: [], restartSelf: false } },
    'now',
  )
  assert.equal(dirty.outcome, 'failed')
  assert.equal(dirty.diverged, undefined)
  const broken = night(6, [{ name: 'web', result: 'failed', reason: 'no answer in 20s' }])
  assert.equal(broken.outcome, 'failed')
  assert.match(broken.line ?? '', /6 commits of yours are not on origin\/main/)
  assert.match(broken.line ?? '', /1 failed \(web\)/)
  assert.deepEqual(broken.diverged, { branch: 'main', ahead: 6 })
  // The rail's colour, in one place: amber for the night that stepped aside and for the one that waited on a
  // merge, red only for the one that could not do the work, quiet grey for the one that did it.
  assert.equal(nightlyTone('ran'), 'calm')
  assert.equal(nightlyTone('busy'), 'warning')
  assert.equal(nightlyTone('diverged'), 'warning')
  assert.equal(nightlyTone('failed'), 'error')
  // A sentence with the branch of the refusal, and never with a branch it did not read.
  assert.equal(
    divergenceNotice({ branch: 'main', ahead: 3 }),
    '3 commits of yours are not on origin/main, so the pull waits for a merge',
  )
  assert.equal(
    divergenceNotice(undefined),
    'the clone has commits of its own that origin/main does not, so the pull waits for a merge',
  )
})

test('the diverged reading comes from the clone and the refusal, and a link only when it is https', () => {
  const clone = {
    ahead: 6,
    compare: 'https://diffshub.com/juliano/ultimate-extensions/compare/aaaaaaa...bbbbbbb',
  }
  assert.deepEqual(divergedOf(clone, 'main has diverged from origin/main'), {
    branch: 'main',
    ahead: 6,
    compare: clone.compare,
  })
  // Nothing is invented: no `ahead` gives no number, and a refusal that is not divergence gives nothing at
  // all — that is the same predicate the restarts obey (`afterRefusal`).
  assert.deepEqual(divergedOf({ compare: clone.compare }, 'main has diverged from origin/main'), {
    branch: 'main',
    compare: clone.compare,
  })
  assert.equal(divergedOf(clone, 'The clone has uncommitted changes'), undefined)
  assert.equal(divergedOf(clone, undefined), undefined)
  // A link is https with a host, or it is dropped: a `javascript:` address from a clone's own reading never
  // becomes an href, and plain http is not upgraded on its own.
  assert.equal(safeLink(clone.compare), clone.compare)
  assert.equal(safeLink('javascript:alert(1)'), undefined)
  assert.equal(safeLink('http://diffshub.com/x'), undefined)
  assert.equal(safeLink('not a url'), undefined)
  assert.equal(safeLink(42), undefined)
  assert.equal(divergedOf({ ...clone, compare: 'javascript:alert(1)' }, 'main has diverged from origin/main')?.compare, undefined)
  // A record of a diverged night is read whole, and a crooked part does not lose the night that ran.
  const record = {
    day: '2026-05-12',
    at: '03:00',
    by: '/home/u/.ultimate/projects/app-1a2b3c4d',
    claimedAt: '2026-05-12T06:00:00.000Z',
    result: {
      outcome: 'diverged' as const,
      at: '2026-05-12T06:00:25.000Z',
      line: 'Nightly update: 6 commits of yours are not on origin/main, so the pull waits for a merge',
      diverged: { branch: 'main', ahead: 6, compare: clone.compare },
    },
  }
  assert.deepEqual(nightRecord(record)?.result?.diverged, { branch: 'main', ahead: 6, compare: clone.compare })
  // A zero, a crooked branch and a bad link are dropped one by one; the outcome itself is kept.
  const crooked = nightRecord({
    ...record,
    result: { ...record.result, diverged: { branch: 'ma in', ahead: 0, compare: 'javascript:x' } },
  })
  assert.equal(crooked?.result?.outcome, 'diverged')
  assert.equal(crooked?.result?.diverged, undefined)
  assert.deepEqual(
    nightRecord({ ...record, result: { ...record.result, diverged: { branch: 'main', ahead: 0 } } })?.result
      ?.diverged,
    { branch: 'main' },
  )
  // The rail draws it: the outcome and the range travel to the panel, and the view does not invent either.
  assert.deepEqual(nightlyView(nightRecord(record), '2026-05-12')?.diverged, {
    branch: 'main',
    ahead: 6,
    compare: clone.compare,
  })
  assert.equal(nightlyView(nightRecord(record), '2026-05-12')?.outcome, 'diverged')
})

test('the rail draws the record it was given, and nothing when there is nothing to say', () => {
  const record = {
    day: '2026-05-12',
    at: '03:00',
    by: '/home/u/.ultimate/projects/app-1a2b3c4d',
    claimedAt: '2026-05-12T06:00:00.000Z',
    result: {
      outcome: 'ran' as const,
      at: '2026-05-12T06:00:20.000Z',
      line: 'Nightly update: 120 commits, 3b2f1a0 → 9c1d2e4',
      lines: ['updated 120 commits (3b2f1a0 → 9c1d2e4)'],
      supervisor: true as const,
    },
  }
  assert.deepEqual(nightlyView(record, '2026-05-12'), {
    day: '2026-05-12',
    at: '03:00',
    today: true,
    outcome: 'ran',
    line: 'Nightly update: 120 commits, 3b2f1a0 → 9c1d2e4',
    lines: ['updated 120 commits (3b2f1a0 → 9c1d2e4)'],
    supervisor: true,
  })
  // An older record is not "last night" any more: the view says which night it is.
  assert.equal(nightlyView(record, '2026-05-14')?.today, false)
  // Put away, never run, nothing to say: no item on the rail.
  assert.equal(nightlyView({ ...record, seenAt: '2026-05-12T09:00:00.000Z' }, '2026-05-12'), undefined)
  assert.equal(nightlyView({ ...record, result: undefined }, '2026-05-12'), undefined)
  assert.equal(
    nightlyView({ ...record, result: { ...record.result, line: undefined } }, '2026-05-12'),
    undefined,
  )
  assert.equal(nightlyView(undefined, '2026-05-12'), undefined)
})

test('the retry after a busy machine is one, and only by the host that took the turn', () => {
  const by = '/home/u/.ultimate/projects/app-1a2b3c4d'
  const night = {
    day: '2026-05-12',
    at: '03:00',
    by,
    claimedAt: '2026-05-12T06:00:00.000Z',
    attempts: 1,
    retryAt: '2026-05-12T06:45:00.000Z',
    result: { outcome: 'busy' as const, at: '2026-05-12T06:00:05.000Z', line: 'skipped' },
  }
  const due = Date.parse('2026-05-12T06:45:00.000Z')
  // Half an hour later: a timer for the rest of the wait.
  assert.deepEqual(retryPlan(night, by, due - 15 * 60_000), {
    kind: 'wait',
    delayMs: 15 * 60_000,
  })
  // The retry came due while the host was restarting, or the machine slept: it runs at once.
  assert.deepEqual(retryPlan(night, by, due + 60_000), { kind: 'run' })
  assert.deepEqual(retryPlan(night, by, due), { kind: 'run' })
  // Another host of the machine does not retry the night that was not its turn.
  assert.deepEqual(retryPlan(night, '/home/u/.ultimate/projects/other-99', due), { kind: 'none' })
  // Once is once.
  assert.deepEqual(retryPlan({ ...night, attempts: 2 }, by, due), { kind: 'none' })
  // Only a night that stepped aside is retried.
  assert.deepEqual(
    retryPlan({ ...night, result: { outcome: 'ran', at: 'now' } }, by, due),
    { kind: 'none' },
  )
  // No retry stamp, a stamp that does not parse, and no record at all: nothing to retry.
  assert.deepEqual(retryPlan({ ...night, retryAt: undefined }, by, due), { kind: 'none' })
  assert.deepEqual(retryPlan({ ...night, retryAt: 'later' }, by, due), { kind: 'none' })
  assert.deepEqual(retryPlan(undefined, by, due), { kind: 'none' })
})

test('the machine is idle only when every host that answered says nothing is working', () => {
  const answers = [
    { name: 'api', working: 2 },
    { name: 'web', working: 0 },
    { name: 'cli', working: null },
  ]
  assert.deepEqual(workingNames(answers), ['api'])
  assert.deepEqual(workingNames([{ name: 'web', working: 0 }, { name: 'cli', working: null }]), [])
  // A host that did not answer is not a working one: its silence is not a reason to skip the night.
  assert.deepEqual(workingNames([{ name: 'cli', working: null }]), [])
})

test('the tone of a tile comes from the folder name alone, and stays cool', () => {
  // Same folder, same tone — on this machine, in another window, on another machine: nothing else enters it.
  assert.deepEqual(colourOf('billing-app'), colourOf('billing-app'))
  // The case of a name is not a second project.
  assert.deepEqual(colourOf('Billing-App'), colourOf('billing-app'))
  assert.equal(stemOf('billing-app'), 'billing')
  assert.equal(stemOf('ultimate_fixes'), 'ultimate')
  // Two names, two tones: the hue belongs to the name, it is not dealt out in turn.
  assert.notEqual(colourOf('servidor').hue, colourOf('assistente').hue)
  // Cool only: no warm hue (amber counts questions, red is an error) and no violet, which stays Ultimate's.
  for (const name of [
    'servidor',
    'assistente',
    'billing-app',
    'neon-api',
    'notes',
    'website',
    'analytics',
    'discord-llm-bot',
    'inventory-api',
  ]) {
    const { hue, chroma } = colourOf(name)
    assert.ok(hue >= 130 && hue <= 265, `${name} is cool (${hue})`)
    assert.equal(chroma, 0.06, `${name} is muted (${chroma})`)
  }
})

test('a family takes neighbouring shades of one hue, and Ultimate’s own family is brand', () => {
  const family = ['ultimate', 'ultimate-extensions', 'ultimate-fixes']
  const brand = family.map((name) => colourOf(name, family))
  // Brand violet, quieter siblings around it, each its own shade.
  assert.deepEqual(
    brand.map((tone) => tone.chroma),
    [0.11, 0.11, 0.11],
  )
  assert.deepEqual(
    brand.map((tone) => tone.hue).toSorted((a, b) => a - b),
    [292, 300, 308],
  )
  assert.equal(new Set(brand.map((tone) => tone.lightness)).size, 3)
  // Outside a family, a name of Ultimate's is still brand; a project with no siblings keeps the stem's base.
  assert.equal(colourOf('ultimate').hue, 300)
  assert.equal(colourOf('ultimate-fixes').chroma, 0.11)
  // Another family: the stem's own hue, taken apart by the shade — not a second hue.
  const web = ['neon-api', 'neon-web']
  const [api, site] = web.map((name) => colourOf(name, web))
  const base = colourOf('neon')
  assert.ok(Math.abs(api.hue - base.hue) <= 14, `${api.hue} is a neighbour of ${base.hue}`)
  assert.ok(Math.abs(site.hue - base.hue) <= 14, `${site.hue} is a neighbour of ${base.hue}`)
  assert.notDeepEqual(api, site)
  // A name's shade depends on the family it is seen in: on its own, `neon-api` takes the shade its suffix
  // hashes to, which is what the family replaces with a place among its siblings.
  assert.notDeepEqual(colourOf('neon-api'), api)
})

test('two projects whose initials collide still get their own tone', () => {
  // `api-core` and `app-config` are both `AC` on the rail: the tile's letters cannot tell them apart, the
  // tone can.
  assert.equal(initials('api-core'), initials('app-config'))
  assert.equal(initials('api-core'), 'AC')
  assert.notEqual(colourOf('api-core').hue, colourOf('app-config').hue)
})

test('the foot of the rail sums the tiles in one line, and only what is not zero', () => {
  // Nothing to sum is no line at all.
  assert.equal(sumLine(0, 0), undefined)
  // One half alone says only itself, with the right singular and plural.
  assert.equal(sumLine(1, 0), '1 for you')
  assert.equal(sumLine(3, 0), '3 for you')
  assert.equal(sumLine(0, 2), '2 working')
  // Both: questions first, because on every tile they outrank the work.
  assert.equal(sumLine(1, 2), '1 for you · 2 working')
  assert.equal(sumLine(9, 4), '9 for you · 4 working')
  // What was not measured is not a zero: it adds nothing and hides nothing.
  assert.equal(sumLine(null, 3), '3 working')
  assert.equal(sumLine(2, null), '2 for you')
  assert.equal(sumLine(undefined, undefined), undefined)
})

test('another extension in the rail wins, and this extension’s own contribution is not another one', () => {
  assert.equal(railTaken([]), false)
  // The rail of this extension alone is not a reason to step aside.
  assert.equal(railTaken([{ name: 'projects', rail: true }]), false)
  assert.equal(railTaken([{ name: 'projects', rail: true }, { name: 'sounds', rail: false }]), false)
  // Any other extension with a component in `shell.rail` takes it.
  assert.equal(railTaken([{ name: 'fleet', rail: true }]), true)
  assert.equal(railTaken([{ name: 'projects', rail: true }, { name: 'fleet', rail: true }]), true)
  // Another extension that only fills the sidebar is not a rail.
  assert.equal(railTaken([{ name: 'fleet', rail: false }]), false)
})

test('the repo of a project is read from its origin, and only GitHub is one', () => {
  assert.equal(repoSlug('git@github.com:julianojulio/ultimate-extensions.git'), 'julianojulio/ultimate-extensions')
  assert.equal(repoSlug('https://github.com/owner/repo.git'), 'owner/repo')
  assert.equal(repoSlug('https://github.com/owner/repo/'), 'owner/repo')
  assert.equal(repoSlug('ssh://git@github.com/owner/repo.git'), 'owner/repo')
  // GitHub keeps the case of a name; the host is the host.
  assert.equal(repoSlug('https://github.com/Owner/Repo.git'), 'Owner/Repo')
  // A token in the remote is parsed past: the chip is `owner/repo`, and nothing of the credential is kept.
  assert.equal(repoSlug('https://x-access-token:ghp_secret@github.com/owner/repo'), 'owner/repo')
  // Another forge, a folder, a sub-page and an empty remote are no chip at all.
  for (const remote of [
    'https://gitlab.com/owner/repo',
    'https://github.com/owner',
    'https://github.com/owner/repo/tree/main',
    'git@example.com:owner/repo.git',
    '/home/u/src/repo',
    '',
    undefined,
  ])
    assert.equal(repoSlug(remote), undefined, `${remote} is no GitHub repo`)
})

test('the chip is drawn only with a visibility that was really read, and locks what is not public', () => {
  assert.equal(repoVisibility('{"visibility":"PRIVATE"}'), 'private')
  assert.equal(repoVisibility('{"visibility":"public"}'), 'public')
  assert.equal(repoVisibility('{"visibility":"INTERNAL"}'), 'internal')
  // No answer is no chip: the lock is half of what the chip says, and a guessed one claims a public repo.
  for (const answer of ['{}', 'nope', '', '{"visibility":"secret"}', undefined, 4])
    assert.equal(repoVisibility(answer), undefined, `${String(answer)} is no visibility`)
  assert.equal(repoLocked({ name: 'owner/repo', visibility: 'private' }), true)
  assert.equal(repoLocked({ name: 'owner/repo', visibility: 'internal' }), true)
  assert.equal(repoLocked({ name: 'owner/repo', visibility: 'public' }), false)
})

test('actions address a project by home, keeping unique names working and refusing ambiguous ones', () => {
  const userHome = '/Users/alice'
  const projects = [
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-1/src/packages/web',
      home: '/Users/alice/.ultimate/projects/web-11111111',
    },
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-2/src/packages/web',
      home: '/Users/alice/.ultimate/projects/web-22222222',
    },
    {
      name: 'analytics',
      root: '/Users/alice/src/analytics',
      home: '/Users/alice/.ultimate/projects/analytics-33333333',
    },
  ]

  assert.deepEqual(targetArgument({ home: ' ~/.ultimate/projects/web-22222222 ' }), {
    home: '~/.ultimate/projects/web-22222222',
  })
  assert.deepEqual(targetArgument({ name: 'analytics' }), { name: 'analytics' })
  assert.deepEqual(projectTarget(projects[0]), { home: projects[0].home })
  assert.deepEqual(projectTarget({ name: 'analytics' }), { name: 'analytics' })
  for (const bad of [null, undefined, 'web', [], {}, { home: '  ', name: '' }])
    assert.throws(() => targetArgument(bad), /home or name/)

  // Home matches across `~` and trailing slashes, even when names collide.
  assert.equal(
    resolveProject(projects, { home: '~/.ultimate/projects/web-22222222/' }, userHome),
    projects[1],
  )
  // Unique name keeps working for callers that do not pass `home`.
  assert.equal(resolveProject(projects, { name: 'analytics' }, userHome), projects[2])
  // Colliding name refuses instead of picking the first match blindly, and lists the homes.
  assert.throws(
    () => resolveProject(projects, { name: 'web' }, userHome),
    /Multiple projects are called "web".*web-11111111.*web-22222222/,
  )
  assert.throws(
    () => resolveProject(projects, { home: '~/.ultimate/projects/missing-00000000' }, userHome),
    /Unknown project home/,
  )
  assert.throws(() => resolveProject(projects, { name: 'missing' }, userHome), /Unknown project/)
})

test('projects sharing a folder name are disambiguated by their nearest differing ancestor', () => {
  const rows = [
    {
      name: 'analytics',
      root: '/Users/alice/src/analytics',
      home: '/Users/alice/.ultimate/projects/analytics-00000000',
    },
    {
      name: 'web',
      root: '/Users/alice/src/monorepo/packages/web',
      home: '/Users/alice/.ultimate/projects/web-aaaaaaaa',
    },
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-1/src/packages/web',
      home: '/Users/alice/.ultimate/projects/web-11111111',
    },
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-2/src/packages/web',
      home: '/Users/alice/.ultimate/projects/web-22222222',
    },
  ]

  const labels = projectLabels(rows)
  // Unique names stay completely untouched.
  assert.deepEqual(labels.get(projectKey(rows[0])), {
    display: 'analytics',
    initialsSource: 'analytics',
    toneSource: 'analytics',
  })
  // Colliding worktree folders pick the nearest differing ancestor (`monorepo`, `wt-1`, `wt-2`).
  assert.deepEqual(labels.get(projectKey(rows[1])), {
    display: 'web (monorepo)',
    qualifier: 'monorepo',
    initialsSource: 'monorepo',
    toneSource: 'web-monorepo',
  })
  assert.deepEqual(labels.get(projectKey(rows[2])), {
    display: 'web (wt-1)',
    qualifier: 'wt-1',
    initialsSource: 'wt-1',
    toneSource: 'web-wt-1',
  })
  assert.deepEqual(labels.get(projectKey(rows[3])), {
    display: 'web (wt-2)',
    qualifier: 'wt-2',
    initialsSource: 'wt-2',
    toneSource: 'web-wt-2',
  })

  // Initials tell the colliding tiles apart (`W1`, `W2`, `MO`) and tones stay in one family with distinct shades.
  assert.equal(initials(labels.get(projectKey(rows[2]))!.initialsSource), 'W1')
  assert.equal(initials(labels.get(projectKey(rows[3]))!.initialsSource), 'W2')
  const family = rows.map((row) => labels.get(projectKey(row))!.toneSource)
  assert.notDeepEqual(
    colourOf(labels.get(projectKey(rows[2]))!.toneSource, family),
    colourOf(labels.get(projectKey(rows[3]))!.toneSource, family),
  )

  // `tileTitle` uses the disambiguated label when supplied.
  assert.equal(
    tileTitle(stopped, undefined, undefined, 'web (wt-1)'),
    'web (wt-1) — stopped, click to start it',
  )

  // Different-depth branches that land on the same segment name qualify with their parent segment.
  const nested = [
    { name: 'app', root: '/work/wt-1/src/packages/app', home: '/u/.ultimate/projects/app-11111111' },
    { name: 'app', root: '/work/wt-2/src/packages/app', home: '/u/.ultimate/projects/app-22222222' },
    { name: 'app', root: '/other/wt-1/packages/app', home: '/u/.ultimate/projects/app-33333333' },
  ]
  const nestedLabels = projectLabels(nested)
  assert.equal(nestedLabels.get(projectKey(nested[0]))?.qualifier, 'work/wt-1')
  assert.equal(nestedLabels.get(projectKey(nested[1]))?.qualifier, 'wt-2')
  assert.equal(nestedLabels.get(projectKey(nested[2]))?.qualifier, 'other/wt-1')

  // Unstamped projects with the same name break ties deterministically by home.
  const tied = ordered([
    { name: 'web', home: '/u/.ultimate/projects/web-22222222', current: false },
    { name: 'web', home: '/u/.ultimate/projects/web-11111111', current: false },
  ])
  assert.deepEqual(
    tied.map((item) => item.home),
    ['/u/.ultimate/projects/web-11111111', '/u/.ultimate/projects/web-22222222'],
  )
})

test('restart summaries keep name as the folder name and render display when colliding', () => {
  const plan = restartPlan(
    [
      {
        name: 'web',
        display: 'web (wt-1)',
        home: '/u/.ultimate/projects/web-11111111',
        self: false,
        origin: 'http://127.0.0.1:4748',
        restart: true,
        build: 'b1',
      },
      {
        name: 'web',
        display: 'web (wt-2)',
        home: '/u/.ultimate/projects/web-22222222',
        self: true,
        restart: true,
        build: 'b1',
      },
    ],
    {},
    10_000,
  )
  assert.equal(plan[0].name, 'web')
  assert.equal(plan[0].display, 'web (wt-1)')
  assert.equal(plan[1].name, 'web')
  assert.equal(plan[1].display, 'web (wt-2)')

  assert.equal(
    outcomeLine({ name: 'web', display: 'web (wt-1)', result: 'restarted', seconds: 3 }),
    'web (wt-1) — restarted in 3s',
  )
  assert.equal(
    outcomeLine({ name: 'web', display: 'web (wt-1)', result: 'held', reason: 'tried 2 min ago' }),
    'web (wt-1) — held, tried 2 min ago',
  )
  assert.equal(
    outcomeLine({ name: 'web', display: 'web (wt-2)', result: 'self' }),
    'web (wt-2) — this window restarts itself',
  )

  const report = nightReport(
    {
      kind: 'ran',
      report: {
        projects: [
          { name: 'web', display: 'web (wt-1)', result: 'failed', reason: 'no answer in 20s' },
          { name: 'web', display: 'web (wt-2)', result: 'self' },
        ],
        restartSelf: true,
      },
    },
    '2026-11-11T03:00:10.000Z',
  )
  assert.match(report.line ?? '', /1 failed \(web \(wt-1\)\)/)
  assert.deepEqual(report.lines, [
    'web (wt-1) — no answer in 20s',
    'web (wt-2) — restarted itself',
  ])
})

test('custom labels and initials are read from projects.labels, validated, and written cleanly', () => {
  const userHome = '/Users/alice'
  const home1 = '/Users/alice/.ultimate/projects/web-11111111'
  const home2 = '/Users/alice/.ultimate/projects/web-22222222'

  // Reading tolerates missing or malformed settings, normalises `~` and string shorthand.
  assert.deepEqual(projectOverrides(undefined, userHome), {})
  assert.deepEqual(projectOverrides({ projects: { labels: 'bad' } }, userHome), {})
  const parsed = projectOverrides(
    {
      projects: {
        labels: {
          '~/.ultimate/projects/web-11111111/': { name: ' auth-fix ', initials: 'a1' },
          [home2]: 'billing-wt',
          '/Users/alice/.ultimate/projects/empty-00000000': { name: '   ', initials: '' },
        },
      },
    },
    userHome,
  )
  assert.deepEqual(overrideFor(home1, parsed, userHome), { name: 'auth-fix', initials: 'A1' })
  assert.deepEqual(overrideFor(home2, parsed, userHome), { name: 'billing-wt' })
  assert.equal(overrideFor('/Users/alice/.ultimate/projects/empty-00000000', parsed, userHome), undefined)

  // Validation trims, uppercases initials, enforces MAX_CUSTOM_INITIALS, and returns undefined on blank.
  assert.deepEqual(parseOverrideInput({ name: '  wt-1 ', initials: ' w1 ' }), {
    name: 'wt-1',
    initials: 'W1',
  })
  assert.deepEqual(parseOverrideInput({ initials: 'abc' }), { initials: 'ABC' })
  assert.equal(parseOverrideInput({ name: '  ', initials: '' }), undefined)
  assert.throws(
    () => parseOverrideInput({ initials: 'x'.repeat(MAX_CUSTOM_INITIALS + 1) }),
    /at most 3 characters/,
  )
  assert.throws(() => parseOverrideInput({ name: 123 }), /name must be a string/)
  assert.throws(() => parseOverrideInput({ initials: 123 }), /initials must be a string/)

  // Writing preserves unrelated keys, matches `~` keys, and returns the identical object on no-op.
  const base = { modelFamilies: { default: 'x' }, projects: { hidden: ['/other'] } }
  const added = adjustLabels(base, home1, { name: 'auth-fix', initials: 'A1' }, userHome)
  assert.deepEqual(added, {
    modelFamilies: { default: 'x' },
    projects: {
      hidden: ['/other'],
      labels: { [home1]: { name: 'auth-fix', initials: 'A1' } },
    },
  })
  assert.equal(adjustLabels(added, home1, { name: 'auth-fix', initials: 'A1' }, userHome), added)
  // Clearing removes the entry; clearing an absent entry is a no-op.
  const cleared = adjustLabels(added, home1, undefined, userHome)
  assert.deepEqual(cleared, {
    modelFamilies: { default: 'x' },
    projects: { hidden: ['/other'], labels: {} },
  })
  assert.equal(adjustLabels(cleared, home1, undefined, userHome), cleared)
  // Updating a hand-edited `~` key replaces it without creating a duplicate entry.
  const tilde = { projects: { labels: { '~/.ultimate/projects/web-11111111': 'old' } } }
  const updated = adjustLabels(tilde, home1, { name: 'new', initials: 'NW' }, userHome)
  assert.deepEqual(updated, {
    projects: { labels: { '~/.ultimate/projects/web-11111111': { name: 'new', initials: 'NW' } } },
  })
  // Malformed settings are refused without writing.
  assert.throws(() => adjustLabels('nope', home1, { name: 'a' }, userHome), /settings/)
  assert.throws(() => adjustLabels({ projects: [] }, home1, { name: 'a' }, userHome), /projects/)
  assert.throws(
    () => adjustLabels({ projects: { labels: [] } }, home1, { name: 'a' }, userHome),
    /projects\.labels/,
  )

  // Overrides feed into projectLabels: renaming one colliding project makes it unique, custom initials win.
  const rows = [
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-1/src/packages/web',
      home: home1,
      override: { name: 'auth-fix', initials: 'AX' },
    },
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-2/src/packages/web',
      home: home2,
      override: { initials: 'B2' },
    },
    {
      name: 'web',
      root: '/Users/alice/worktrees/wt-3/src/packages/web',
      home: '/Users/alice/.ultimate/projects/web-33333333',
    },
  ]
  const labels = projectLabels(rows)
  const l1 = labels.get(projectKey(rows[0]))!
  const l2 = labels.get(projectKey(rows[1]))!
  const l3 = labels.get(projectKey(rows[2]))!
  assert.equal(l1.display, 'auth-fix')
  assert.equal(tileLetters(l1), 'AX')
  assert.equal(l2.display, 'web (wt-2)')
  assert.equal(tileLetters(l2), 'B2')
  assert.equal(l3.display, 'web (wt-3)')
  assert.equal(tileLetters(l3), 'W3')
})

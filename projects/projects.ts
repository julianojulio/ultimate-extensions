/**
 * The pure calculations of the Projects rail: the initials of the tile, the two groups (running and
 * stopped) and the order of the stack inside them, the path typed into the `+` dialog, the central home a
 * new project will occupy, the port that only the panel shows, what the stop button decides, what the
 * splash button, the `forget` button and a rail that was just shown write to this machine — the settings and
 * the stamps file —, and what the update button at the foot of the rail promises and does: who enters the
 * restart list, which of them the anti-loop window holds back, which refusal the click survives (a clone
 * that has diverged) and the sentence of each result. Nothing here reads the machine, opens a process or
 * makes a request — `projects.test.ts` covers all of it with fixtures.
 *
 * The state is never the colour alone: the rail writes `running`/`stopped` in each tile's panel, the
 * group is the position (running above the line, stopped below) and what was measured comes as a
 * number, with the time. The tone of a tile is one more way of telling projects apart, and it comes from
 * the folder name alone (copied from the app's own sidebar, with attribution where it lives); the foot of
 * the rail sums the tiles' two numbers in one line, and another extension in `shell.rail` outranks this
 * one entirely.
 *
 * The order is the machine's, not the window's: a page load stamps its project, and every rail of this
 * machine puts the most recently shown one on top — the project you came from is the second tile.
 */
import { createHash } from 'node:crypto'
import { basename, isAbsolute, join, resolve } from 'node:path'
import type {
  Clone,
  Diverged,
  LabelOverride,
  Measurement,
  NightlyRecord,
  NightlyResult,
  NightlyView,
  Project,
  PullResult,
  Repo,
  RestartOutcome,
  Section,
  UpdateReport,
} from './types.ts'

/**
 * How old a reading may be and still move the rail: the wave's ceiling, and the age at which the pulse
 * stops. A pulse is the app's word for "happening now" (`animate-pulse-dot`); a reading older than
 * this is a fact about the past, and its dot is a still brand dot.
 */
export const WAVE_INTERVAL = 15_000

/**
 * The state of the host, in a word: the panel says `running` or `stopped`, because it does not fit in a
 * 32px tile.
 */
export function stateWord(project: Project): 'running' | 'stopped' {
  return project.running ? 'running' : 'stopped'
}

/**
 * The port, as the panel shows it for diagnostics: `:4747`, taken from the URL the host publishes. A
 * URL without a port returns nothing — the panel stays without a number instead of inventing an
 * address.
 */
export function portOf(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const { port } = new URL(url)
    return port ? `:${port}` : undefined
  } catch {
    return undefined
  }
}

/**
 * A port, when it is one: a whole number from 1 to 65535. A lock is written by another process, so what
 * it says is third-party input — `"4748@evil.com"` inside the URL template becomes a host of someone
 * else's choosing, and a `fetch` or an `href` goes there.
 */
export function lockPort(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535)
    return undefined
  return value
}

/**
 * The address of a host, when it is a host of this machine: `http` (not `https`, not a scheme that
 * redirects), loopback, with a real port and nothing else in the URL. A lock is third-party input, and
 * `http://127.0.0.1:4748@evil.com` is a URL for `evil.com` — it must not reach a `fetch` or an `href`.
 * What does not pass is refused, and the row says the lock names no address of this machine.
 */
export function hostOrigin(url: string | undefined): string | undefined {
  if (!url) return undefined
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'http:') return undefined
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return undefined
  // `user@host` and `user:pass@host` are another destination with the loopback in the user name.
  if (parsed.username || parsed.password) return undefined
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) return undefined
  const port = lockPort(Number(parsed.port))
  return port === undefined ? undefined : parsed.origin
}

/** A number that can be shown: whole, finite and not negative. The rest is not a measurement. */
export function measured(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

/**
 * Whether there is a measurement to show. **A zero is a measurement** — the bug this pins down is
 * treating `0` as absence: `0 working · 0 questions` is an answer; `null` (the host is up and did not
 * answer) and `undefined` (the project is stopped, nobody asked) are not.
 */
export function hasMeasurement(
  working: number | null | undefined,
  openQuestions: number | null | undefined,
): boolean {
  return measured(working) !== undefined || measured(openQuestions) !== undefined
}

/**
 * Whether the project has a host to stop: running, and not this window's (what serves the screen is not
 * shut down from it).
 */
export function canStop(project: Project): boolean {
  return project.running !== undefined && !project.current
}

/**
 * How many conversations are working now: `0 working`, `2 working`. A number that was not measured does
 * not become zero — it becomes `count unavailable`.
 */
export function workingCount(working: number | null | undefined): string {
  const n = measured(working)
  return n === undefined ? 'count unavailable' : `${n} working`
}

/**
 * The panel's questions without an answer, with the number in front: `0 questions`, `1 question`. Not
 * measured, `questions unavailable` — never an invented zero, which is what would make one ignore the
 * stuck project.
 */
export function questions(openQuestions: number | null | undefined): string {
  const n = measured(openQuestions)
  if (n === undefined) return 'questions unavailable'
  return `${n} ${n === 1 ? 'question' : 'questions'}`
}

/**
 * The whole sentence of the counter, which sits in the row's `title`: `2 unanswered questions`. Not
 * measured, the sentence says that nothing was measured and why.
 */
export function questionsTitle(openQuestions: number | null | undefined, reason?: string): string {
  const n = measured(openQuestions)
  if (n === undefined) return reason ? `questions unavailable — ${reason}` : 'questions unavailable'
  return n === 0 ? 'no unanswered questions' : `${n} unanswered question${n === 1 ? '' : 's'}`
}

/**
 * The foot of the rail in one line, when there is something to sum: `1 for you · 2 working`. Questions come
 * first, because on every tile they outrank the work; only the half that is not zero is written, and both at
 * zero is no line at all — the foot disappears rather than saying `0 for you · 0 working`. What was not
 * measured is not a zero either: an absent count adds nothing and does not hide the other one.
 */
export function sumLine(
  openQuestions: number | null | undefined,
  working: number | null | undefined,
): string | undefined {
  const asking = measured(openQuestions) ?? 0
  const busy = measured(working) ?? 0
  const parts = [
    asking > 0 ? `${asking} for you` : undefined,
    busy > 0 ? `${busy} working` : undefined,
  ].filter((part): part is string => part !== undefined)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

/**
 * The GitHub repo a `remote get-url` names, as `owner/repo` and as GitHub spells it — or nothing, when the
 * remote is not GitHub's. The three shapes git writes are read: `https://github.com/owner/repo(.git)`,
 * `ssh://git@github.com/owner/repo(.git)` and the scp-like `git@github.com:owner/repo(.git)`. A remote that
 * carries a token in its user name (`https://x-access-token:…@github.com/owner/repo`) yields the same
 * `owner/repo`: the credential is parsed past, and never kept, logged or handed to the screen.
 */
export function repoSlug(remote: string | undefined): string | undefined {
  if (!remote) return undefined
  const text = remote.trim()
  const scp = /^[^@/\s]+@github\.com:(.+)$/i.exec(text)
  let path: string
  if (scp) path = scp[1]
  else {
    let parsed: URL
    try {
      parsed = new URL(text)
    } catch {
      return undefined
    }
    if (parsed.hostname.toLowerCase() !== 'github.com') return undefined
    path = parsed.pathname
  }
  const parts = path
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .split('/')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return undefined
  return `${parts[0]}/${parts[1]}`
}

/**
 * What `gh repo view --json visibility` answered (`{"visibility":"PRIVATE"}`), in any case — or nothing,
 * which is the case that matters: the chip is drawn only with a visibility that was really read, because the
 * lock is half of what it says, and a chip without one would claim a public repo nobody checked.
 */
export function repoVisibility(value: unknown): Repo['visibility'] | undefined {
  if (typeof value !== 'string') return undefined
  let parsed: { visibility?: unknown }
  try {
    parsed = JSON.parse(value) as { visibility?: unknown }
  } catch {
    return undefined
  }
  const visibility =
    typeof parsed.visibility === 'string' ? parsed.visibility.toLowerCase() : undefined
  return visibility === 'public' || visibility === 'private' || visibility === 'internal'
    ? visibility
    : undefined
}

/** Whether the chip carries a lock: a private repo, and an internal one, private to its enterprise. */
export function repoLocked(repo: Repo): boolean {
  return repo.visibility !== 'public'
}

/**
 * The click target of a tile: the host's URL, with the port, where the browser goes. The number enters
 * no label (`initials` has letters only): it is an address, not on-screen information.
 */
export function linkOf(project: Project): string | undefined {
  return project.running?.url
}

/**
 * The initials of the tile, in up to two letters: `billing-app` → `BA`, `inventory-api` → `IA`,
 * `analytics` → `AN`. Two words give the first letter of each one; a single word gives its first two
 * letters. Two projects can coincide in their initials — the panel gives the name and the path.
 */
export function initials(name: string): string {
  const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const letters =
    parts.length > 1
      ? parts.slice(0, 2).map((part) => Array.from(part)[0])
      : Array.from(parts.join('')).slice(0, 2)
  return letters.join('').toUpperCase()
}

/**
 * The three numbers that make a project's tone, in the OKLCH the app draws in: the hue in degrees, the
 * chroma (0 is grey) and a lightness offset the shades of one family take on top of the tile's own.
 */
export interface Tone {
  hue: number
  chroma: number
  lightness: number
}

const UNRESERVED_COOL_HUES = [145, 162, 179, 196, 213, 230, 247]
const ULTIMATE_BRAND_COLOUR = { hue: 300, chroma: 0.11 }
const PROJECT_CHROMA = 0.06
const SIBLING_LIGHTNESS_AND_HUE_OFFSETS = [
  { lightnessOffset: 0, hueOffset: 0 },
  { lightnessOffset: -0.1, hueOffset: 8 },
  { lightnessOffset: 0.09, hueOffset: -8 },
  { lightnessOffset: -0.17, hueOffset: 14 },
  { lightnessOffset: 0.15, hueOffset: -14 },
]

const hash = (text: string) => {
  let value = 0
  for (const char of text) value = (value * 31 + char.codePointAt(0)!) >>> 0
  return value
}

/** The part of a folder name that families share: `ultimate-fixes` and `ultimate_eval` → `ultimate`. */
export const stemOf = (name: string) => name.toLowerCase().split(/[-_.\s]+/)[0] ?? ''

/**
 * The tone of a tile, from the folder name alone — and, given the family, the shades that keep one family
 * apart.
 *
 * **Copied from `extensions/sidebar/tile.tsx` in the Ultimate clone**, because a machine extension may import
 * `@/sdk` and another extension's `ui.tsx` and nothing else, and `tile.tsx` is neither: the app's own rule is
 * restated here rather than imported. The rule, kept word for word: the hue comes from the name's **stem**, so
 * `ultimate`, `ultimate-fixes` and a branch checkout of one project are neighbours of one hue, and the same
 * folder has the same tone on every machine; the family of Ultimate itself is brand; every other project takes
 * a muted, cool hue — no warm hue, because amber is the question counter and red is an error, and no violet,
 * which stays Ultimate's. Siblings of one stem take neighbouring shades, sorted by name, so three tiles of one
 * family agree in every window.
 *
 * The right fix is the SDK exporting this one function — a small change in the clone; until then the copy is
 * deliberate and attributed, and the two have to change together.
 */
export function colourOf(name: string, family: readonly string[] = []): Tone {
  const key = name.toLowerCase()
  const stem = stemOf(key)
  const siblings = [...new Set(family.map((item) => item.toLowerCase()))]
    .filter((item) => item !== stem && stemOf(item) === stem)
    .toSorted()
  const place = siblings.indexOf(key)
  const shade =
    SIBLING_LIGHTNESS_AND_HUE_OFFSETS[
      key === stem
        ? 0
        : 1 +
          ((place >= 0 ? place : hash(key.slice(stem.length))) %
            (SIBLING_LIGHTNESS_AND_HUE_OFFSETS.length - 1))
    ]
  const brand = stem === 'ultimate'
  return {
    hue:
      (brand
        ? ULTIMATE_BRAND_COLOUR.hue
        : UNRESERVED_COOL_HUES[hash(stem) % UNRESERVED_COOL_HUES.length]) + shade.hueOffset,
    chroma: brand ? ULTIMATE_BRAND_COLOUR.chroma : PROJECT_CHROMA,
    lightness: shade.lightnessOffset,
  }
}

/**
 * One installed web extension, as far as the question of who fills the rail needs it: its name, and whether it
 * contributes a component to `shell.rail`.
 */
export interface RailFiller {
  name: string
  rail: boolean
}

/**
 * Whether another extension fills `shell.rail`: then this one draws nothing at all and asks nothing — a window
 * with two rails is one too many, and the one somebody installed on purpose wins. The name of this extension
 * (`self`) is not a second rail.
 */
export function railTaken(fillers: readonly RailFiller[], self = 'projects'): boolean {
  return fillers.some((filler) => filler.name !== self && filler.rail)
}

/** The rail split by what it shows: the running hosts on top, the stopped ones below. */
export interface Groups<T> {
  running: T[]
  stopped: T[]
}

/**
 * The fields the order reads — nothing else of a row matters to it — so a caller that has its own row shape
 * (the action that plans the restarts) is ordered by the same code the rail is, instead of a second copy.
 */
export interface Stacked {
  name: string
  home?: string
  root?: string
  current: boolean
  shownAt?: number
  openedAt?: number
  running?: unknown
}

/**
 * When a project was last seen, for the order: this machine's stamp of the last time its rail was opened
 * (`shownAt`), and — for a project this machine has no stamp for — when it opened (`openedAt`). With
 * neither, the name decides.
 */
function recency(project: Stacked): number | undefined {
  return project.shownAt ?? project.openedAt
}

/**
 * The stack, inside a group: the most recent rail on top, the older ones below, and this window's project
 * fixed at the top whatever its stamp says — the project you came from is the second tile, which is the
 * whole point of the order. Two projects with no stamp at all are decided by name, then by home/root, so
 * an order that owes nothing to the machine is still the same on every open.
 */
function stack(a: Stacked, b: Stacked): number {
  if (a.current !== b.current) return Number(b.current) - Number(a.current)
  const left = recency(a)
  const right = recency(b)
  if (left !== right) {
    if (left === undefined) return 1
    if (right === undefined) return -1
    return right - left
  }
  const byName = a.name.localeCompare(b.name)
  if (byName !== 0) return byName
  return (a.home ?? a.root ?? '').localeCompare(b.home ?? b.root ?? '')
}

/**
 * The two groups of the rail, each as the stack: this window's project first, then the project shown most
 * recently, and so on down to the ones that were never shown — the oldest `openedAt` last. The stamps are
 * of the machine, not of a window, so every rail of this machine agrees on which project came before.
 */
export function groups<T extends Stacked>(projects: readonly T[]): Groups<T> {
  return {
    running: projects.filter((project) => project.running !== undefined).sort(stack),
    stopped: projects.filter((project) => project.running === undefined).sort(stack),
  }
}

/**
 * The same order, flat: `list` returns the rows in the order the rail draws them — this window's first, the
 * project you came from second, stopped ones below — so the rail, the panel and the phone's compact list
 * all read one array and none of them orders it again.
 */
export function ordered<T extends Stacked>(projects: readonly T[]): T[] {
  const { running, stopped } = groups(projects)
  return [...running, ...stopped]
}

/**
 * The path typed into the `+` dialog, made absolute: `~` becomes the home of whoever is using it, `~/x`
 * becomes `<home>/x`, and the rest is resolved against the current directory. Empty or accidentally
 * relative returns `undefined` — the dialog asks for a path instead of guessing a folder.
 */
export function absolutePath(value: string, home: string): string | undefined {
  const text = value.trim()
  if (!text) return undefined
  const expanded =
    text === '~' ? home : text.startsWith('~/') ? join(home, text.slice(2)) : text
  return isAbsolute(expanded) ? resolve(expanded) : undefined
}

/**
 * A home as the tile's panel shows it: `~/.ultimate/projects/app-1a2b3c4d` for the central homes, and
 * the whole path for a home somewhere else (an instance with its own `ULTIMATE_HOME`) — the panel
 * says which home an action addresses, so it must not pretend two different homes are the same.
 */
export function homeLabel(home: string): string {
  const central = /(?:^|\/)\.ultimate\/projects\/([^/]+)$/.exec(home)
  return central ? `~/.ultimate/projects/${central[1]}` : home
}

/**
 * The central home of a new project, `<home>/.ultimate/projects/<name>-<8 hex of the path's sha256>`.
 * It is the same calculation as `server/project.ts:projectHome`; a new project does not register itself
 * by hand — the host running in that folder is born with this home, and that is why the tile appears
 * on its own.
 */
export function projectHome(root: string, home: string): string {
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 8)
  return join(home, '.ultimate', 'projects', `${basename(root)}-${hash}`)
}

/** The command that brings the project up by hand, in any project's panel: `ultimate <path>`. */
export function command(root: string | undefined): string | undefined {
  if (!root) return undefined
  return `ultimate ${shellWord(root)}`
}

/** A path the shell would not split stays as it is; any other goes between single quotes. */
function shellWord(value: string): string {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`
}

/**
 * The `argv` with which this extension brings a host up: the project, and no window. The port is **not**
 * passed: `bin/ultimate.ts` chooses it (from 4747) and, with no `--port`, retries the next one when the
 * port is taken (`EADDRINUSE`) — a port chosen from outside cannot be reserved, so two starts at the
 * same instant would pick the same one. The port actually taken is read from the lock once the host
 * publishes it.
 */
export function startArgs(root: string): string[] {
  return [root, '--no-open']
}

/** The program that is run: the `bin/ultimate.ts` of the clone that serves this window. */
export function startProgram(ultimateRoot: string): string {
  return join(ultimateRoot, 'bin', 'ultimate.ts')
}

/**
 * One row per project. A home outside `~/.ultimate/projects` — a second instance of the same project
 * with its own `ULTIMATE_HOME` — is the same project: two tiles with the same `root`, and every action
 * addressing whichever home came first. The row kept is this window's; among the others, the first.
 * Order is preserved, with the kept row where the project first appeared: the list and the actions that
 * resolve a project must agree on which home they mean.
 */
export function uniqueByRoot<T extends { root?: string; current: boolean }>(
  projects: readonly T[],
): T[] {
  const kept = new Map<string, T>()
  for (const project of projects) {
    if (!project.root) continue
    const seen = kept.get(project.root)
    if (!seen || (project.current && !seen.current)) kept.set(project.root, project)
  }
  const emitted = new Set<string>()
  const rows: T[] = []
  for (const project of projects) {
    if (!project.root) {
      rows.push(project)
      continue
    }
    if (emitted.has(project.root)) continue
    emitted.add(project.root)
    rows.push(kept.get(project.root)!)
  }
  return rows
}

/**
 * A project's host as the lock describes it: `pid` is the supervisor's, since the supervisor is the one
 * that writes the lock.
 */
export type Target = { pid: number; url?: string }

/** What the stop button decides to do. */
export type StopDecision =
  | { action: 'none' }
  | { action: 'confirm'; pid: number }
  | { action: 'stop'; pid: number }

/**
 * What the stop button does, from the **re-read** lock: a project without a live host has nothing to
 * stop; a host this extension started (the pid it recorded) stops straight away; anyone else's asks for
 * confirmation — killing someone else's process on a blind click is not what this button promises.
 */
export function stopDecision(
  target: Target | undefined,
  recorded: number | undefined,
  confirm: boolean,
): StopDecision {
  if (!target) return { action: 'none' }
  if (recorded === target.pid) return { action: 'stop', pid: target.pid }
  return confirm ? { action: 'stop', pid: target.pid } : { action: 'confirm', pid: target.pid }
}

/**
 * The presence dot of the tile, in the same scheme as the app's mark (`AgentMark`): working (brand,
 * pulsing), up and idle (green), stopped (grey). A host that is up and **did not answer** is not idle:
 * it stays without a pulse and the tile says `unavailable` — the silence of a stuck host is not calm.
 */
export type Presence = 'working' | 'stale' | 'idle' | 'stopped' | 'unavailable'

/**
 * Is this reading new enough to move? A pulse says "now", so a reading older than the wave's ceiling is
 * not: `presence` turns it into `stale` and the dot keeps the working colour without the animation. A
 * reading whose time does not parse is not fresh either — an unknowable age is not "now".
 */
export function fresh(at: string | undefined, now: number): boolean {
  if (!at) return false
  const time = Date.parse(at)
  return Number.isFinite(time) && now - time < WAVE_INTERVAL
}

/**
 * The dot of a tile, from the project and its last measurement: stopped has nothing to measure, and a
 * measurement that did not come (`null` on both, with a reason) is `unavailable`, never `idle`. A
 * measurement with zero is a measurement: `0 working` is idle for real. Working **and** measured within
 * the wave is `working` (pulsing); working and older than that is `stale` (brand, still): the pixel does
 * not claim what it cannot know, and the `title` says when the reading is from.
 */
export function presence(
  project: Project,
  measurement: Measurement | undefined,
  now = Date.now(),
): Presence {
  if (project.running === undefined) return 'stopped'
  // Up and with no reading yet (the wave did not come back, or the host has just come up): there is
  // nothing to assert.
  if (!measurement || !hasMeasurement(measurement.working, measurement.openQuestions)) return 'unavailable'
  if ((measured(measurement.working) ?? 0) === 0) return 'idle'
  return fresh(measurement.at, now) ? 'working' : 'stale'
}

/**
 * The number of the question counter, as it fits in the corner of the tile: `1`..`9`, `9+` from ten up,
 * and `undefined` at zero — a counter of zero is noise. What was not measured does not become a number
 * either.
 */
export function questionCount(openQuestions: number | null | undefined): string | undefined {
  const n = measured(openQuestions)
  if (!n) return undefined
  return n > 9 ? '9+' : String(n)
}

/**
 * The stable key of a project row: its `home` (unique per project on this machine, unlike a folder name,
 * which repeats across worktrees and monorepo packages), falling back to `root` and then `name`.
 */
export function projectKey(project: { home?: string; root?: string; name: string }): string {
  return project.home || project.root || project.name
}

/**
 * What an action addresses: a project's `home` (unique on this machine, what the rail sends) or its
 * `name` (for callers that know a unique name). When both are passed, `home` wins.
 */
export type ProjectTarget = { home?: string; name?: string }

/** Extracts `{ home?, name? }` from an action's arguments, refusing an empty or non-object call. */
export function targetArgument(args: unknown): ProjectTarget {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw new Error('home or name must be a project identifier')
  const rawHome = (args as { home?: unknown }).home
  const rawName = (args as { name?: unknown }).name
  const home = typeof rawHome === 'string' && rawHome.trim() ? rawHome.trim() : undefined
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : undefined
  if (!home && !name) throw new Error('home or name must be a project identifier')
  return { ...(home ? { home } : {}), ...(name ? { name } : {}) }
}

/**
 * The target argument the UI sends for a project row: `{ home }` when the row carries a home, and
 * `{ name }` otherwise.
 */
export function projectTarget(project: { home?: string; name: string }): ProjectTarget {
  return project.home ? { home: project.home } : { name: project.name }
}

/**
 * Resolves one project from the machine's list: by `home` (normalised with `homeKey`, so `~` and a
 * trailing slash match the same home), or by `name` when only one project carries it. Two projects
 * with the same name refuse a name-only lookup and name their homes instead of acting on the wrong one.
 */
export function resolveProject<T extends { name: string; home: string; root?: string }>(
  projects: readonly T[],
  target: ProjectTarget,
  userHome: string,
): T {
  if (target.home) {
    const key = homeKey(target.home, userHome)
    const match = projects.find((project) => homeKey(project.home, userHome) === key)
    if (!match) throw new Error(`Unknown project home ${JSON.stringify(target.home)}`)
    return match
  }
  const matches = projects.filter((project) => project.name === target.name)
  if (matches.length === 0) throw new Error(`Unknown project ${JSON.stringify(target.name)}`)
  if (matches.length > 1) {
    const homes = matches.map((project) => homeLabel(project.home)).join(', ')
    throw new Error(
      `Multiple projects are called ${JSON.stringify(target.name)} (${homes}) — pass home instead`,
    )
  }
  return matches[0]
}

/** Maximum length of custom tile initials so they stay readable inside a 32px tile. */
export const MAX_CUSTOM_INITIALS = 3

/**
 * How a project is labelled on screen: unique names keep `name` untouched, colliding names gain a
 * `qualifier` from the nearest differing ancestor directory, and a user override in `projects.labels`
 * takes precedence for the display name and/or tile initials.
 */
export interface ProjectLabel {
  /** Effective display name: `name` (or custom name) when unique, or `<name> (<qualifier>)` when colliding. */
  display: string
  /** The distinguishing ancestor segment (or home suffix), present only when the effective name collides. */
  qualifier?: string
  /** What `initials()` reads when no custom `initials` override is set. */
  initialsSource: string
  /** Explicit custom initials from `projects.labels`, when set. */
  initials?: string
  /** What `colourOf()` reads: `<name>-<qualifier>` when colliding (same stem, neighbouring shades). */
  toneSource: string
}

/** The letters drawn inside a 32px tile: custom override when set, otherwise `initials(initialsSource)`. */
export function tileLetters(label: ProjectLabel): string {
  return label.initials ?? initials(label.initialsSource)
}

/** Ancestor directory segments of `root`, from immediate parent upwards. */
function ancestorSegments(root: string | undefined): string[] {
  if (!root) return []
  const cleaned = root.replace(/\/+$/, '')
  const slash = cleaned.lastIndexOf('/')
  if (slash <= 0) return []
  return cleaned.slice(0, slash).split('/').filter(Boolean).reverse()
}

/** Short suffix from a project home (`app-1a2b3c4d` → `1a2b3c4d`), used when paths cannot disambiguate. */
function homeSuffix(home: string | undefined): string {
  if (!home) return ''
  const base = basename(home)
  const hash = /-([0-9a-f]{6,})$/i.exec(base)
  return hash ? hash[1] : base
}

/**
 * Picks the nearest distinguishing ancestor segment for each project in a group that shares `name`.
 * Walks upwards from the immediate parent, splitting colliding subgroups until every project is unique.
 */
function qualifyGroup<T extends { name: string; root?: string; home?: string }>(
  group: readonly T[],
): Map<string, string> {
  const result = new Map<string, string>()
  const ancestors = new Map<string, string[]>()
  for (const item of group) ancestors.set(projectKey(item), ancestorSegments(item.root))

  const split = (items: readonly T[], depth: number) => {
    const maxDepth = Math.max(...items.map((item) => ancestors.get(projectKey(item))?.length ?? 0))
    if (depth >= maxDepth) {
      for (const item of items) {
        const key = projectKey(item)
        result.set(key, homeSuffix(item.home) || key)
      }
      return
    }
    const buckets = new Map<string, T[]>()
    for (const item of items) {
      const seg = ancestors.get(projectKey(item))?.[depth] ?? ''
      const list = buckets.get(seg)
      if (list) list.push(item)
      else buckets.set(seg, [item])
    }
    if (buckets.size === 1) {
      split(items, depth + 1)
      return
    }
    for (const [seg, bucket] of buckets) {
      if (bucket.length === 1) {
        const item = bucket[0]
        const key = projectKey(item)
        result.set(key, seg || homeSuffix(item.home) || '/')
      } else {
        split(bucket, depth + 1)
      }
    }
  }

  split(group, 0)

  // Two branches at different depths can land on the same segment name: qualify those with their parent.
  const byQualifier = new Map<string, T[]>()
  for (const item of group) {
    const q = result.get(projectKey(item)) ?? ''
    const list = byQualifier.get(q)
    if (list) list.push(item)
    else byQualifier.set(q, [item])
  }
  for (const [q, dupes] of byQualifier) {
    if (dupes.length <= 1) continue
    for (const item of dupes) {
      const key = projectKey(item)
      const segs = ancestors.get(key) ?? []
      const idx = segs.indexOf(q)
      const parent = idx >= 0 ? segs[idx + 1] : undefined
      result.set(key, parent ? `${parent}/${q}` : homeSuffix(item.home) || q)
    }
  }
  return result
}

/**
 * Computes the screen label, tile initials source and tone source for every row, keyed by `projectKey`.
 * A project's `override.name` replaces `name` before collision grouping, so renaming one colliding project
 * makes it unique while the remaining ones stay disambiguated. `override.initials` overrides tile letters
 * directly.
 */
export function projectLabels<
  T extends { name: string; root?: string; home?: string; override?: LabelOverride },
>(projects: readonly T[]): Map<string, ProjectLabel> {
  const byName = new Map<string, T[]>()
  for (const project of projects) {
    const effective = project.override?.name || project.name
    const group = byName.get(effective)
    if (group) group.push(project)
    else byName.set(effective, [project])
  }
  const labels = new Map<string, ProjectLabel>()
  for (const [name, group] of byName) {
    if (group.length === 1) {
      const item = group[0]
      const key = projectKey(item)
      const customInitials = item.override?.initials
      labels.set(key, {
        display: name,
        initialsSource: name,
        ...(customInitials ? { initials: customInitials } : {}),
        toneSource: name,
      })
      continue
    }
    const qualifiers = qualifyGroup(group)
    for (const item of group) {
      const key = projectKey(item)
      const qualifier = qualifiers.get(key) ?? homeSuffix(item.home) ?? key
      const customInitials = item.override?.initials
      labels.set(key, {
        display: `${name} (${qualifier})`,
        qualifier,
        initialsSource: qualifier,
        ...(customInitials ? { initials: customInitials } : {}),
        toneSource: `${name}-${qualifier}`,
      })
    }
  }
  return labels
}

/**
 * The whole sentence of the tile, in the `title` and the `aria-label`: the state written out, the counts
 * of the reading **with the time they are from** (the indicator ages, but does not lie: it says when it
 * is from) and what the click does. `time` arrives already formatted — the calculation does not format
 * dates.
 */
export function tileTitle(
  project: Project,
  measurement: Measurement | undefined,
  time: string | undefined,
  label = project.name,
): string {
  const click = project.current
    ? 'this window'
    : project.running
      ? 'open it in this tab'
      : 'stopped, click to start it'
  // Stopped has no reading at all: the sentence is the usual one, and the grey dot already says the rest.
  if (project.running === undefined) return `${label} — ${click}`
  const counts = !measurement
    ? 'not measured yet'
    : hasMeasurement(measurement.working, measurement.openQuestions)
      ? `${workingCount(measurement.working)} · ${questionsTitle(measurement.openQuestions)}`
      : `counts unavailable${measurement.reason ? ` — ${measurement.reason}` : ''}`
  const when = measurement && time ? ` · measured at ${time}` : ''
  return `${label} — running · ${counts}${when} — ${click}`
}

/**
 * The whole reading of the column, the way each tile keeps it: one measurement per project **that is
 * up**, keyed by `projectKey`, each with the time it was measured at. A stopped project gets no entry —
 * there is nobody to ask.
 */
export function readingWave(section: Section): Record<string, Measurement> {
  const measurements: Record<string, Measurement> = {}
  for (const project of section.projects) {
    if (project.working === undefined && project.openQuestions === undefined) continue
    measurements[projectKey(project)] = {
      working: measured(project.working) ?? null,
      openQuestions: measured(project.openQuestions) ?? null,
      ...(project.reason ? { reason: project.reason } : {}),
      // Each row carries the time **its own** host answered: a wave with a host that took 3 s must not
      // make the other tiles claim a reading 3 s older than it is.
      at: project.measuredAt ?? section.at,
    }
  }
  return measurements
}

/**
 * **This machine's** settings file, `<user home>/.ultimate/settings.json` — the layer of whoever is using
 * it, which applies to every project. The `<project>/.ultimate/settings.json` is another file, and this
 * extension never touches it: a project can turn the splash off or on on top of it, and that is its
 * decision.
 */
export function userSettings(userHome: string): string {
  return join(userHome, '.ultimate', 'settings.json')
}

/**
 * **This machine's** stamps of the rails that were opened, `<user home>/.ultimate/projects-shown.json`: `{
 * "<home>": <epoch ms> }`. It is a hint about order, not a document — nothing breaks when it is missing or
 * crooked, which is why it is not a key of the settings file and why the wrong one is read as empty rather
 * than refused.
 */
export function shownFile(userHome: string): string {
  return join(userHome, '.ultimate', 'projects-shown.json')
}

/**
 * How many stamps the file keeps: the newest ones. A home that was deleted keeps its line until a hundred
 * newer projects push it out — the file does not grow for ever, and no read of the disk is needed to know
 * which homes still exist.
 */
export const SHOWN_CAP = 100

/**
 * The stamps read from the file, keeping only what is one: a home that maps to a finite, positive epoch ms.
 * A value that is not a JSON object is no stamp at all: a crooked file orders the rail as if nothing had
 * ever been shown, without a word and without rewriting anything.
 */
export function shownStamps(value: unknown): Record<string, number> {
  if (!isObject(value)) return {}
  const stamps: Record<string, number> = {}
  for (const [home, at] of Object.entries(value))
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) stamps[home] = at
  return stamps
}

/**
 * The stamps after a rail was opened: this home gets `at`, newest first, capped at `SHOWN_CAP`. Stamping a
 * home again moves its line instead of adding a second one, so the file has one line per project.
 */
export function stamped(
  stamps: Record<string, number>,
  home: string,
  at: number,
): Record<string, number> {
  const entries = Object.entries({ ...stamps, [home]: at }).sort(([, a], [, b]) => b - a)
  return Object.fromEntries(entries.slice(0, SHOWN_CAP))
}

/**
 * Is the splash on in these settings? `splash` in `extensions.disable` turns it off; a missing file, a
 * `disable` that is not a list or broken JSON count as **on**, because that is what the core does with
 * them (a file that is not read whole does not turn any extension off). It is the user's layer that is
 * read here.
 */
export function splashEnabled(settings: unknown): boolean {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return true
  const extensions = (settings as Record<string, unknown>).extensions
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) return true
  const disable = (extensions as Record<string, unknown>).disable
  return !(Array.isArray(disable) && disable.includes('splash'))
}

/**
 * The same settings with the splash on or off: `splash` leaves `extensions.disable` (turning on) or
 * enters **once** (turning off), and all the rest of the file stays as it is — the keys this extension
 * does not know included (`modelFamilies`, `lander`, whatever there is). `extensions.enable` is not
 * touched: `disable` wins over `enable` in the same layer, so turning it off works even with `splash`
 * there.
 *
 * Nothing the core would refuse whole gets past here: a value that is not an object, an `extensions`
 * that is not an object and a `disable` that is not a list of names throw, and whoever called writes
 * nothing. The object returned is **the same** one that came in when there is nothing to change —
 * whoever writes compares and does not write again.
 */
export function adjustSplash(settings: unknown, enabled: boolean): Record<string, unknown> {
  const object = asObject(settings, 'settings')
  const extensions =
    object.extensions === undefined ? undefined : asObject(object.extensions, 'extensions')
  const disable = extensions?.disable === undefined ? [] : asNames(extensions.disable)
  // It is already as asked: no key is rewritten for nothing.
  if (enabled === !disable.includes('splash')) return object
  const withoutSplash = disable.filter((name) => name !== 'splash')
  const next = enabled ? withoutSplash : [...withoutSplash, 'splash']
  return { ...object, extensions: { ...extensions, disable: next } }
}

/**
 * The sentence of the button at the bottom of the rail, which goes in the `title` and the `aria-label`:
 * the state now and what the click does with it. Before the first reading the state is not known, and
 * the button says so.
 */
export function splashLabel(enabled: boolean | undefined): string {
  if (enabled === undefined) return 'Splash on project switch: unknown'
  return `Splash on project switch: ${enabled ? 'on — turn it off' : 'off — turn it on'}`
}

/**
 * The homes this machine's settings hide from the rail: `projects.hidden` in
 * `<user home>/.ultimate/settings.json`. What is stored is the **home** (`~/.ultimate/projects/app-<8>`),
 * not the project's name: a name can repeat, and the home is what the `list` returns.
 *
 * A missing file, a `projects` that is not an object or a `hidden` that is not a list are read as
 * nothing hidden — the same tolerance `splashEnabled` has, since a file the core does not read whole
 * does not hide anyone either. What is not a string is not a home, and is ignored.
 */
export function hiddenHomes(settings: unknown): string[] {
  if (!isObject(settings)) return []
  const projects = settings.projects
  if (!isObject(projects)) return []
  const hidden = projects.hidden
  if (!Array.isArray(hidden)) return []
  return hidden.filter((home): home is string => typeof home === 'string')
}

/**
 * A home the way a person writes it in `projects.hidden`: the machine's own home may be abbreviated with
 * `~` — which is how the tile's panel shows it — and `~/x`, a trailing slash or `..` do not make another
 * home. Two writings of the same home are the same home, so a hand-edited list does not silently hide
 * nobody. What is not an absolute path stays as it is: it matches no home of the machine.
 */
export function homeKey(home: string, userHome: string): string {
  return absolutePath(home, userHome) ?? home
}

/**
 * Is that home in the list? A home written the other way — with `~`, with a trailing slash — is the
 * same home, and `forget` and `create` must agree with the `list` about which entries hide it.
 */
export function isHidden(home: string, hidden: readonly string[], userHome: string): boolean {
  const key = homeKey(home, userHome)
  return hidden.some((item) => homeKey(item, userHome) === key)
}

/**
 * The rows the rail draws: a home in that list is not among them — the rest stays as it came, in the
 * same order. The row itself is untouched: the window of a hidden project keeps working, it only stops
 * having a tile here. A row without a home cannot be told apart, and stays.
 */
export function withoutHidden<T extends object>(
  projects: readonly T[],
  hidden: readonly string[],
  userHome: string,
): T[] {
  if (!hidden.length) return [...projects]
  return projects.filter((project) => {
    const home = (project as { home?: unknown }).home
    return typeof home !== 'string' || !isHidden(home, hidden, userHome)
  })
}

/**
 * The same settings with one home hidden from the rail (`hidden: true`) or shown again: the home enters
 * `projects.hidden` **once**, or leaves it, and every other key of the file stays as it is — the keys
 * this extension does not know included. Which entries are the same home is decided by `homeKey`, so a
 * list written by hand with the `~` form the panel shows works as well. Showing the last hidden home
 * leaves an empty list rather than deleting the key: what this extension did not write is not erased.
 *
 * What this extension cannot rewrite whole is refused, as `adjustSplash` does: a value that is not an
 * object, a `projects` that is not an object, a `hidden` that is not a list of homes throw, and whoever
 * called writes nothing. The object returned is **the same** one that came in when there is nothing to
 * change — whoever writes compares and does not write again.
 */
export function adjustHidden(
  settings: unknown,
  home: string,
  hidden: boolean,
  userHome: string,
): Record<string, unknown> {
  const object = asObject(settings, 'settings')
  const projects = object.projects === undefined ? undefined : asObject(object.projects, 'projects')
  const homes = projects?.hidden === undefined ? [] : asHomes(projects.hidden)
  const key = homeKey(home, userHome)
  if (hidden === isHidden(home, homes, userHome)) return object
  const next = hidden
    ? [...homes, home]
    : homes.filter((item) => homeKey(item, userHome) !== key)
  return { ...object, projects: { ...projects, hidden: next } }
}

/** A JSON object — what can be rewritten preserving the keys; anything else is refused. */
function asObject(value: unknown, field: string): Record<string, unknown> {
  if (!isObject(value)) throw new Error(`${field} must be a JSON object`)
  return value
}

/** A JSON object of a settings file: what the keys of the file can be read from. */
function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** A list of extension names: a list with something else inside it is not a list of names. */
function asNames(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((name) => typeof name !== 'string'))
    throw new Error('extensions.disable must be an array of names')
  return value as string[]
}

/** A list of homes: a list with something else inside it is not a list of homes. */
function asHomes(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((home) => typeof home !== 'string'))
    throw new Error('projects.hidden must be an array of homes')
  return value as string[]
}

/** Lenient normalisation of one `projects.labels` entry on read (accepts string shorthand or object). */
function normalizeOverride(value: unknown): LabelOverride | undefined {
  if (typeof value === 'string') {
    const name = value.trim()
    return name ? { name } : undefined
  }
  if (!isObject(value)) return undefined
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const rawInitials = typeof value.initials === 'string' ? value.initials.trim() : ''
  const customInitials = rawInitials
    ? Array.from(rawInitials).slice(0, MAX_CUSTOM_INITIALS).join('').toUpperCase()
    : ''
  if (!name && !customInitials) return undefined
  return {
    ...(name ? { name } : {}),
    ...(customInitials ? { initials: customInitials } : {}),
  }
}

/**
 * Per-home display overrides from `projects.labels` in `<user home>/.ultimate/settings.json`, keyed by
 * `homeKey` so `~` and trailing slashes match the same home. Tolerates missing or malformed entries on
 * read, matching `hiddenHomes`.
 */
export function projectOverrides(
  settings: unknown,
  userHome: string,
): Record<string, LabelOverride> {
  if (!isObject(settings)) return {}
  const projects = settings.projects
  if (!isObject(projects)) return {}
  const labels = projects.labels
  if (!isObject(labels)) return {}
  const result: Record<string, LabelOverride> = {}
  for (const [home, raw] of Object.entries(labels)) {
    const override = normalizeOverride(raw)
    if (override) result[homeKey(home, userHome)] = override
  }
  return result
}

/** Looks up a project's display override by its `home`. */
export function overrideFor(
  home: string | undefined,
  overrides: Record<string, LabelOverride>,
  userHome: string,
): LabelOverride | undefined {
  if (!home) return undefined
  return overrides[homeKey(home, userHome)]
}

/**
 * Validates the `{ name?, initials? }` arguments of the `rename` action. Trims both fields, uppercases
 * `initials`, enforces `MAX_CUSTOM_INITIALS`, and returns `undefined` when both are blank (clearing the
 * override).
 */
export function parseOverrideInput(args: unknown): LabelOverride | undefined {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw new Error('rename expects an object')
  const rawName = (args as { name?: unknown }).name
  const rawInitials = (args as { initials?: unknown }).initials
  if (rawName !== undefined && rawName !== null && typeof rawName !== 'string')
    throw new Error('name must be a string')
  if (rawInitials !== undefined && rawInitials !== null && typeof rawInitials !== 'string')
    throw new Error('initials must be a string')
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  const trimmedInitials = typeof rawInitials === 'string' ? rawInitials.trim() : ''
  if (Array.from(trimmedInitials).length > MAX_CUSTOM_INITIALS)
    throw new Error(`initials must be at most ${MAX_CUSTOM_INITIALS} characters`)
  const customInitials = trimmedInitials.toUpperCase()
  if (!name && !customInitials) return undefined
  return {
    ...(name ? { name } : {}),
    ...(customInitials ? { initials: customInitials } : {}),
  }
}

/**
 * Rewrites `projects.labels` in `<user home>/.ultimate/settings.json` for one `home`, preserving every
 * other key. Passing `undefined` removes the entry. Refuses malformed `settings`, `projects`, or
 * `projects.labels` without writing, and returns the identical object when nothing changes.
 */
export function adjustLabels(
  settings: unknown,
  home: string,
  override: LabelOverride | undefined,
  userHome: string,
): Record<string, unknown> {
  const object = asObject(settings, 'settings')
  const projects = object.projects === undefined ? undefined : asObject(object.projects, 'projects')
  const labels =
    projects?.labels === undefined ? {} : asObject(projects.labels, 'projects.labels')
  const key = homeKey(home, userHome)
  const matchingKeys = Object.keys(labels).filter((item) => homeKey(item, userHome) === key)
  if (!override) {
    if (matchingKeys.length === 0) return object
    const next: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(labels)) {
      if (homeKey(k, userHome) !== key) next[k] = v
    }
    return { ...object, projects: { ...projects, labels: next } }
  }
  if (matchingKeys.length === 1) {
    const existing = normalizeOverride(labels[matchingKeys[0]])
    if (existing?.name === override.name && existing?.initials === override.initials) return object
  }
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(labels)) {
    if (homeKey(k, userHome) !== key) next[k] = v
  }
  next[matchingKeys[0] ?? home] = override
  return { ...object, projects: { ...projects, labels: next } }
}

/**
 * **This machine's** record of the restarts the update button attempted,
 * `<user home>/.ultimate/projects-restarts.json`: `{ "<home>@<build>": <epoch ms> }`. It is what keeps a
 * restart from looping — a host that came back still old for another reason is not restarted again and
 * again, only after the window — and like the stamps file it is a hint, not a document: a missing or
 * crooked one is read as no attempt at all.
 */
export function restartsFile(userHome: string): string {
  return join(userHome, '.ultimate', 'projects-restarts.json')
}

/**
 * How long the same host on the same build is left alone after an attempt: ten minutes, which is long
 * enough for a slow boot to finish and for a person to see what happened, and short enough that a host
 * that is still old after a while turns up again.
 */
export const RESTART_WINDOW = 10 * 60_000

/**
 * The stamp of one attempt: the host's **home** (unique per project, unlike a name) and the build its
 * process runs. A host that restarted comes back on another build — a new line —, while one that did not
 * keeps its own and is held back.
 */
export function restartKey(home: string, build: string | undefined): string {
  return `${home}@${build ?? ''}`
}

/**
 * The attempts read from the file: a home+build that maps to a finite epoch ms. A file that is not a JSON
 * object, or a value that is not a number, is no attempt — reading it as one would hold a restart nobody
 * tried.
 */
export function restartLog(value: unknown): Record<string, number> {
  if (!isObject(value)) return {}
  const attempts: Record<string, number> = {}
  for (const [key, at] of Object.entries(value))
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) attempts[key] = at
  return attempts
}

/**
 * When this home+build was last attempted, while that is inside the window — `undefined` when it is old
 * enough to try again, and for a host that was never tried. An attempt stamped in the future (two windows
 * of this machine with clocks apart) counts as inside it: the window is a promise not to loop, and it is
 * kept by waiting.
 */
export function heldSince(
  attempts: Record<string, number>,
  key: string,
  now: number,
): number | undefined {
  const at = attempts[key]
  if (at === undefined) return undefined
  return now - at < RESTART_WINDOW ? at : undefined
}

/**
 * The attempts after this click: the ones inside the window kept, the rest dropped — so the file does not
 * grow —, and `keys` stamped with `now`. The stamp is written **before** the restarts start: a process that
 * dies in the middle of them does not loop on the next click either.
 */
export function stampsAfter(
  attempts: Record<string, number>,
  keys: readonly string[],
  now: number,
): Record<string, number> {
  const kept = Object.fromEntries(
    Object.entries(attempts).filter(([, at]) => now - at < RESTART_WINDOW),
  )
  for (const key of keys) kept[key] = now
  return kept
}

/**
 * How long ago that is, in the words a line of the summary uses: `just now`, `40s ago`, `3 min ago`,
 * `2h ago`. It never says a negative time: a stamp from the future is `just now`.
 */
export function ago(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  return `${Math.round(minutes / 60)}h ago`
}

/**
 * Whether the click owes a pull: the clone is behind origin, or the lockfile names packages that are not
 * installed. With neither the button only restarts hosts, and the clone is left alone — an update with
 * nothing to bring in would fast-forward nowhere and could refuse the dirty clone for nothing, which would
 * hold back the very restarts the click asked for.
 */
export function pullOwed(clone: Clone | undefined): boolean {
  return !!clone && (clone.behind > 0 || clone.install)
}

/**
 * The sentence the update's own check writes when the clone has commits of its own and origin has more
 * (`<branch> has diverged from origin/<branch>`, from `lib/fast-forward.ts` of the Ultimate clone): the one
 * refusal that says nothing is half-done.
 */
const DIVERGED = /^(\S+) has diverged from origin\/\1$/

/**
 * What the click does after the pull refused: `restart` for a diverged clone and `stop` for every other
 * refusal. A diverged clone is clean and committed — the only thing it lacks is the fast-forward, which the
 * restart does not need, and what is already on disk is what the machine should be running. Every other
 * refusal is the clone in the middle of something (uncommitted changes, another branch, the lander landing,
 * another Ultimate holding its lock), and a host coming back onto half of it is worse than the click stopping.
 */
export function afterRefusal(refused: string | undefined): 'restart' | 'stop' {
  return refused !== undefined && DIVERGED.test(refused) ? 'restart' : 'stop'
}

/**
 * An address a panel may link to: absolute, `https`, and with a host. Nothing else passes — a `javascript:`
 * address from a clone's own reading is not a link, and plain `http` is a downgrade nobody asked for. A value
 * that does not pass is dropped, never repaired.
 */
export function safeLink(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname ? url.toString() : undefined
  } catch {
    return undefined
  }
}

/**
 * The diverged clone of a refused pull, from what `update` said about it: the branch is the one the refusal
 * names (`main has diverged from origin/main`), the number is its `ahead`, and the comparison is the address
 * it offers — kept only when it is an `https` one. Nothing is invented: a reading without a number gives a
 * `Diverged` without one.
 */
export function divergedOf(
  clone: { ahead?: number; compare?: string } | undefined,
  refused: string | undefined,
): Diverged | undefined {
  const match = refused === undefined ? null : DIVERGED.exec(refused)
  if (!match) return undefined
  const ahead = measured(clone?.ahead)
  const compare = safeLink(clone?.compare)
  return {
    branch: match[1],
    ...(ahead ? { ahead } : {}),
    ...(compare ? { compare } : {}),
  }
}

/**
 * The sentence of a diverged night: **what the user has to do** for the next pull to work. The number of
 * commits of theirs that `origin/<branch>` does not have, and the merge that lets the clone fast-forward
 * again. Without a number the sentence says the same thing without one — it never prints an invented zero.
 */
export function divergenceNotice(diverged: Diverged | undefined): string {
  const remote = `origin/${diverged?.branch ?? 'main'}`
  const ahead = measured(diverged?.ahead)
  if (ahead)
    return `${ahead} ${ahead === 1 ? 'commit' : 'commits'} of yours ${ahead === 1 ? 'is' : 'are'} not on ${remote}, so the pull waits for a merge`
  return `the clone has commits of its own that ${remote} does not, so the pull waits for a merge`
}

/**
 * What the button promises, in its `title` and `aria-label`: what the click updates and how many projects
 * it restarts — `Update and restart: update 5 commits · restart 2 projects`. Nothing to do is `undefined`:
 * the button is not on the rail at all.
 *
 * A clone that has diverged is the one case where the click does not update: the pull is refused and the
 * restarts go on, so the button promises what it will do and why the update is not part of it — `Restart
 * only: restart 2 projects · main has diverged from origin/main, so the update waits`. With no host to
 * restart in that state the click can do nothing, and there is no button.
 */
export function updateTitle({
  behind = 0,
  restart = 0,
  refused,
}: {
  behind?: number
  restart?: number
  /** What the `update` extension last said the clone refuses, from the same reading as `behind`. */
  refused?: string
}): string | undefined {
  const restarts =
    restart > 0 ? `restart ${restart} ${restart === 1 ? 'project' : 'projects'}` : undefined
  if (behind > 0 && afterRefusal(refused) === 'restart')
    return restarts && refused
      ? `Restart only: ${restarts} · ${refused}, so the update waits`
      : undefined
  const parts: string[] = []
  if (behind > 0) parts.push(`update ${behind} ${behind === 1 ? 'commit' : 'commits'}`)
  if (restarts) parts.push(restarts)
  return parts.length ? `Update and restart: ${parts.join(' · ')}` : undefined
}

/**
 * A host the update button may restart, as the action found it: what it answered about itself, and whether
 * it is this window's own host. The rows come in the rail's order, so the plan does too.
 */
export interface Candidate {
  name: string
  /** The disambiguated label when another project shares `name`, used only in summary lines. */
  display?: string
  home: string
  /** This window's host: an action cannot restart the process answering it, so the window does. */
  self: boolean
  /** The host's address on loopback, which is where the restart is asked; absent for this window's host. */
  origin?: string
  /** The clone moved past this process: the host asks to be restarted. Anything else does not enter. */
  restart?: boolean
  /** The build its process runs: the other half of the anti-loop stamp. */
  build?: string
  /** The generation its process would replace: what the restart is known to have taken, see `restartServed`. */
  generation?: number
}

/** One host the click acts on, and whether the anti-loop window lets it. */
export interface Planned {
  name: string
  /** The disambiguated label when another project shares `name`, carried onto `RestartOutcome`. */
  display?: string
  home: string
  self: boolean
  origin?: string
  generation?: number
  /** The home+build stamp this attempt is recorded under. */
  key: string
  /** When the same host on the same build was last attempted, while that is inside the window. */
  held?: number
}

/**
 * Who the click restarts, in the order it restarts them: only the hosts that said `restart`, this window's
 * own **last** — the hosts are restarted one at a time, and the process that answers the click is the one
 * that must not be touched mid-way. A host that cannot be addressed on loopback is left out (there is
 * nowhere to ask), and each one carries whether the anti-loop window holds it back and how long ago that
 * attempt was.
 */
export function restartPlan(
  hosts: readonly Candidate[],
  attempts: Record<string, number>,
  now: number,
): Planned[] {
  return hosts
    .filter((host) => host.restart === true && (host.self || host.origin))
    .sort((left, right) => Number(left.self) - Number(right.self))
    .map((host) => {
      const key = restartKey(host.home, host.build)
      const held = heldSince(attempts, key, now)
      return {
        name: host.name,
        ...(host.display ? { display: host.display } : {}),
        home: host.home,
        self: host.self,
        ...(host.origin ? { origin: host.origin } : {}),
        ...(host.generation === undefined ? {} : { generation: host.generation }),
        key,
        ...(held === undefined ? {} : { held }),
      }
    })
}

/**
 * Did the restart take? The supervisor answers `/api/restart` with the generation it will bring up, and the
 * port keeps answering throughout the swap — with the **old** generation until the new process serves. So
 * the proof is that generation, not the answer on the port.
 */
export function restartServed(state: { generation?: number } | undefined, target: number): boolean {
  return state?.generation !== undefined && state.generation >= target
}

/** The line of a pull, as the summary shows it: what moved, and whether an install came with it. A refusal
 * is reported whole, with nothing cut, and a failed install carries the line that says why. `wentOn` is the
 * one refusal the click survives — a diverged clone — and the line then says what happened instead. */
export function pullLine(pull: PullResult, wentOn = false): string {
  if (!pull.ok)
    return `pull refused: ${pull.refused}${wentOn ? ' — restarting what is already here' : ''}`
  const commits = `${pull.commits} ${pull.commits === 1 ? 'commit' : 'commits'}`
  const failure = pull.install === 'failed' ? lastLine(pull.installError) : undefined
  const install =
    pull.install === 'done'
      ? ' · packages installed'
      : pull.install === 'failed'
        ? ` · install failed${failure ? `: ${failure}` : ''}`
        : ''
  return `updated ${commits} (${pull.from} → ${pull.to})${install}`
}

/** The last line that says anything of an output, which is where a package manager puts its reason. */
function lastLine(output: string | undefined): string | undefined {
  return output
    ?.split('\n')
    .filter((line) => line.trim())
    .pop()
    ?.slice(0, 200)
}

/**
 * The line of one host in the summary: `billing-app — restarted in 4s`, `api — no answer in 20s`,
 * `web — held, tried 3 min ago` (with the reason the action put there), `this window — restarting itself`.
 * Nothing here decides a colour: the caller has the outcome for that.
 */
export function outcomeLine(outcome: RestartOutcome): string {
  const label = outcome.display ?? outcome.name
  if (outcome.result === 'restarted')
    return outcome.seconds === undefined
      ? `${label} — restarted`
      : `${label} — restarted in ${outcome.seconds}s`
  if (outcome.result === 'held') return `${label} — held, ${outcome.reason ?? 'tried recently'}`
  if (outcome.result === 'self') return `${label} — this window restarts itself`
  return `${label} — ${outcome.reason ?? 'did not come back'}`
}

/* ------------------------------------------------------------------------------------------------
 * The nightly update — `projects.update.at` in this machine's settings
 *
 * One host of the machine, once a night, at the local hour the settings name, pulls the shared clone and
 * restarts the hosts that run old code — but only when **no conversation of the machine is working**.
 * Everything that decides anything is here, as a function of the settings, the clock and the record; the
 * server only reads the disk, asks the hosts and runs the same flow as the button.
 *
 * The record is one file of this machine's `~/.ultimate/`, named by the local day
 * (`projects-update-<YYYY-MM-DD>.json`). Its **creation** is the election: `O_EXCL` succeeds for exactly
 * one host, so seven windows arming the same timer still produce one run. The winner rewrites it through a
 * temporary and a `rename` with what came of the night, and that record is what the rail shows in the
 * morning. A day's file that cannot be read is read as no record at all — never repaired, never rewritten.
 * ------------------------------------------------------------------------------------------------ */

/** The file of one night, in this machine's `~/.ultimate/`: `projects-update-<day>.json`. */
export const NIGHTLY_PREFIX = 'projects-update-'

/** How late the one retry after a busy machine comes: long enough for a turn to end, short enough to be
 * the same night. After it, only the next night runs. */
export const NIGHTLY_RETRY = 45 * 60_000

/** `YYYY-MM-DD`, the local day the machine writes down. */
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A local time of day, `HH:MM`, on the 24-hour clock and with two digits on each side. */
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Minutes after midnight, when `text` is `HH:MM`; `undefined` for anything else. */
export function minutesOf(text: string): number | undefined {
  const parsed = CLOCK.exec(text)
  if (!parsed) return undefined
  return Number(parsed[1]) * 60 + Number(parsed[2])
}

/** The other way round, as the record and the panel write it: `180` → `03:00`. */
export function clock(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** The local day of a moment, `YYYY-MM-DD` — the machine's day, not UTC's: at 23:30 in a zone three
 * hours behind UTC it is still today there, whatever the UTC date says. */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * What this machine's settings say about the nightly update: `projects.update.at` in
 * `<user home>/.ultimate/settings.json`, the same file `projects.hidden` lives in. Absent (or absent `at`)
 * is **off**, which is the factory state. A value that is not `HH:MM` is not guessed into midnight: it is
 * ignored, with the reason the caller says out loud.
 */
export function nightlyAt(settings: unknown): { at?: number; problem?: string } {
  if (!isObject(settings)) return {}
  const projects = settings.projects
  if (!isObject(projects)) return {}
  const update = projects.update
  if (update === undefined) return {}
  if (!isObject(update))
    return { problem: 'projects.update must be an object such as { "at": "03:00" }' }
  const at = update.at
  if (at === undefined) return {}
  const minutes = typeof at === 'string' ? minutesOf(at) : undefined
  if (minutes === undefined)
    return {
      problem: `projects.update.at must be a local time "HH:MM" such as "03:00", not ${JSON.stringify(at)}`,
    }
  return { at: minutes }
}

/** What the timer is to do next, from the clock and the day the machine already ran. */
export type NightPlan = { kind: 'wait'; delayMs: number } | { kind: 'run' }

/** The hour `at` of the day `days` after `now`, in local time (the calendar's, so a DST change does not
 * shift the hour of the wall). */
function occurrence(now: Date, at: number, days: number): Date {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + days,
    Math.floor(at / 60),
    at % 60,
    0,
    0,
  )
}

/**
 * When the next run is: **one** decision, no poll. A day whose hour has come and that the machine has not
 * run yet runs **now** — that is the machine that was asleep at 03:00, or whose window was closed, and it
 * catches up the first time it is up again. A day that already ran waits for tomorrow's hour, even if the
 * hour was moved earlier meanwhile. `ranDay` is the day of the record of today (or nothing at all).
 */
export function nightPlan(now: Date, at: number, ranDay: string | undefined): NightPlan {
  const today = localDay(now)
  const due = occurrence(now, at, 0)
  if (ranDay !== today && now.getTime() >= due.getTime()) return { kind: 'run' }
  const next = ranDay === today ? occurrence(now, at, 1) : due
  return { kind: 'wait', delayMs: Math.max(1000, next.getTime() - now.getTime()) }
}

/** The record of that night, in this machine's `~/.ultimate/`. */
export function nightlyFile(userHome: string, day: string): string {
  return join(userHome, '.ultimate', `${NIGHTLY_PREFIX}${day}.json`)
}

/** The days among a directory's entries that are nightly records, newest first. The name carries the day,
 * so the newest is the first: nothing else of the file has to be read to know which night is the last. */
export function nightlyDays(names: readonly string[]): string[] {
  return names
    .filter((name) => name.startsWith(NIGHTLY_PREFIX) && name.endsWith('.json'))
    .map((name) => name.slice(NIGHTLY_PREFIX.length, -'.json'.length))
    .filter((day) => DAY.test(day))
    .sort()
    .reverse()
}

/**
 * Did this host take the night's turn? `claim` is the **exclusive** creation of that day's file, and its
 * one answer that means "another host took it" is `EEXIST`: whoever created the file is the winner, and
 * everyone else does nothing — the whole point of the election. Anything else is a real failure and goes on
 * to the caller.
 */
export function tookTurn(claim: unknown): boolean {
  if (claim === undefined || claim === null) return true
  if ((claim as { code?: unknown }).code === 'EEXIST') return false
  throw claim
}

/**
 * The record of a night, when it is one: the day, the hour, the home that took the turn and when. A file
 * that is not that is **no record at all** — never repaired, never half-read — and a crooked `result` is
 * dropped while the turn it names is kept.
 */
export function nightRecord(value: unknown): NightlyRecord | undefined {
  if (!isObject(value)) return undefined
  const { day, at, by, claimedAt } = value
  if (typeof day !== 'string' || !DAY.test(day)) return undefined
  if (typeof at !== 'string' || minutesOf(at) === undefined) return undefined
  if (typeof by !== 'string' || !by) return undefined
  if (typeof claimedAt !== 'string') return undefined
  const record: NightlyRecord = { day, at, by, claimedAt }
  const result = nightResult(value.result)
  if (result) record.result = result
  if (typeof value.retryAt === 'string' && Number.isFinite(Date.parse(value.retryAt)))
    record.retryAt = value.retryAt
  if (typeof value.attempts === 'number' && Number.isInteger(value.attempts) && value.attempts > 0)
    record.attempts = value.attempts
  if (typeof value.seenAt === 'string') record.seenAt = value.seenAt
  return record
}

function nightResult(value: unknown): NightlyResult | undefined {
  if (!isObject(value)) return undefined
  const outcome = value.outcome
  if (outcome !== 'ran' && outcome !== 'busy' && outcome !== 'failed' && outcome !== 'diverged')
    return undefined
  if (typeof value.at !== 'string') return undefined
  const result: NightlyResult = { outcome, at: value.at }
  if (typeof value.line === 'string' && value.line) result.line = value.line
  if (Array.isArray(value.lines) && value.lines.every((line) => typeof line === 'string'))
    result.lines = value.lines as string[]
  const diverged = divergedReading(value.diverged)
  if (diverged) result.diverged = diverged
  if (value.supervisor === true) result.supervisor = true
  return result
}

/**
 * The diverged clone as a record carries it, when it is one: a branch with no space in it, a positive number
 * of commits (a zero is not something a merge would wait for) and an `https` comparison. A crooked part is
 * dropped on its own — the rest of the night is still the night that ran.
 */
function divergedReading(value: unknown): Diverged | undefined {
  if (!isObject(value)) return undefined
  const branch = typeof value.branch === 'string' ? value.branch : undefined
  if (!branch || !/^\S+$/.test(branch)) return undefined
  const ahead = measured(typeof value.ahead === 'number' ? value.ahead : undefined)
  const compare = safeLink(value.compare)
  return { branch, ...(ahead ? { ahead } : {}), ...(compare ? { compare } : {}) }
}

/** What the run found, in the words of the record: what the flow reported, the working projects that made
 * it step aside, or why it could not do the work. */
export type NightlyInput =
  | { kind: 'ran'; report: UpdateReport }
  | { kind: 'busy'; working: readonly string[]; retry: boolean }
  | { kind: 'failed'; reason: string }

/**
 * The night written down: **one line** for the morning and the detail behind it. The line names what
 * moved (`120 commits, 3b2f1a → 9c1d2e`), what restarted and in how long, what failed, what it stepped
 * aside for — and, when the pull touched `bin/`, that the supervisor keeps running the old one until a
 * person stops and starts the host: a restart swaps the core, never the supervisor.
 *
 * A diverged clone is its own outcome: the night restarted everything it could and the pull waits for a
 * merge, so the item is amber and the line says how many commits of yours are not on `origin/<branch>` —
 * never red, which would read as "the night did not work". Only a refusal the click stops on, a host that
 * did not come back or a failed install is `failed`.
 *
 * A night with nothing to do has no line at all: the rail then shows no item, which is the quiet the
 * morning deserves. A diverged night always has its line: the merge is the information.
 */
export function nightReport(input: NightlyInput, at: string): NightlyResult {
  if (input.kind === 'failed') {
    const line = `Nightly update failed: ${input.reason}`
    return { outcome: 'failed', at, line, lines: [line] }
  }
  if (input.kind === 'busy') {
    const count = input.working.length
    const names = input.working.slice(0, 3).join(', ') + (count > 3 ? ', …' : '')
    const when = input.retry
      ? `trying again in ${Math.round(NIGHTLY_RETRY / 60_000)} min`
      : 'the next run is tomorrow'
    const line = `Nightly update skipped: ${count} ${count === 1 ? 'project was' : 'projects were'} working (${names}) — ${when}`
    return { outcome: 'busy', at, line, lines: [line] }
  }
  const { report } = input
  const pull = report.pull
  // A diverged clone is the one refusal the flow goes on from: the night did all it could and only the pull
  // waits, which is neither `ran` nor `failed` (`afterRefusal` is the rule, and it is not touched here).
  const diverged = pull !== undefined && !pull.ok ? divergedOf(report.diverged, pull.refused) : undefined
  const supervisor = pull?.ok === true && pull.layers?.bin === true
  const restarted = report.projects.filter(
    (outcome) => outcome.result === 'restarted' || outcome.result === 'self',
  )
  const failed = report.projects.filter((outcome) => outcome.result === 'failed')
  const held = report.projects.filter((outcome) => outcome.result === 'held')
  const seconds = restarted.reduce((total, outcome) => total + (outcome.seconds ?? 0), 0)
  const parts: string[] = []
  const lines: string[] = []
  if (pull?.ok) {
    const commits = `${pull.commits} ${pull.commits === 1 ? 'commit' : 'commits'}, ${shortSha(pull.from)} → ${shortSha(pull.to)}`
    parts.push(commits)
    if (pull.install === 'done') parts.push('packages installed')
    if (pull.install === 'failed') parts.push('install failed')
    lines.push(pullLine(pull))
  } else if (pull) {
    if (diverged) {
      // The morning's line is the notice itself: without it a night that did everything it could reads as a
      // failure. It stays even when there is nothing to restart — the merge is the information — and the
      // panel does not repeat it in the detail, which is the hosts.
      parts.push(divergenceNotice(diverged))
    } else {
      parts.push(`pull refused: ${pull.refused} — nothing restarted`)
      lines.push(pullLine(pull))
    }
  }
  if (restarted.length)
    parts.push(
      `restarted ${restarted.length} ${restarted.length === 1 ? 'project' : 'projects'}${seconds ? ` in ${seconds}s` : ''}`,
    )
  if (failed.length)
    parts.push(
      `${failed.length} failed (${failed.map((outcome) => outcome.display ?? outcome.name).join(', ')})`,
    )
  if (held.length) parts.push(`${held.length} held back`)
  // The one layer a swap cannot load. The machine keeps running the old supervisor until a person stops and
  // starts a host: said plainly, never counted as an update that took.
  if (supervisor) parts.push('bin/ changed: the new supervisor needs a manual stop and start')
  for (const outcome of report.projects)
    // `self` is the host that took the night: it swapped its own core, and the record is read on the rails of
    // every window of the machine, where "this window" would name the wrong one.
    lines.push(
      outcome.result === 'self'
        ? `${outcome.display ?? outcome.name} — restarted itself`
        : outcomeLine(outcome),
    )
  const line = parts.length ? `Nightly update: ${parts.join(' · ')}` : undefined
  const installFailed = pull?.ok === true && pull.install === 'failed'
  const wrong = (pull !== undefined && !pull.ok && !diverged) || failed.length > 0 || installFailed
  return {
    outcome: wrong ? 'failed' : diverged ? 'diverged' : 'ran',
    at,
    ...(line ? { line } : {}),
    ...(lines.length ? { lines } : {}),
    ...(diverged ? { diverged } : {}),
    ...(supervisor ? { supervisor: true } : {}),
  }
}

/** A commit as the one line says it: seven characters, the way git prints it in a log. */
function shortSha(sha: string): string {
  return sha.slice(0, 7)
}

/** The tick of the night's item: `error` is red, `warning` amber (it stepped aside, or it restarted and left
 * the pull waiting for a merge), `calm` the quiet grey of a night that did its work. Pure, so the rail's
 * colour is decided in one place instead of in the drawing. */
export type NightTone = 'error' | 'warning' | 'calm'

export function nightlyTone(outcome: NightlyResult['outcome']): NightTone {
  if (outcome === 'failed') return 'error'
  if (outcome === 'busy' || outcome === 'diverged') return 'warning'
  return 'calm'
}

/**
 * The report as the rail draws it, or nothing: nothing when the machine did not run, when the night had
 * nothing to say, and when the reader already put it away (`seenAt`). `today` is the machine's local day
 * now: a record of an older day is not "last night" any more, and the item says which night it is.
 */
export function nightlyView(
  record: NightlyRecord | undefined,
  today: string,
): NightlyView | undefined {
  if (!record || record.seenAt) return undefined
  const result = record.result
  if (!result?.line) return undefined
  return {
    day: record.day,
    at: record.at,
    today: record.day === today,
    outcome: result.outcome,
    line: result.line,
    lines: result.lines ?? [],
    ...(result.diverged ? { diverged: result.diverged } : {}),
    ...(result.supervisor ? { supervisor: true } : {}),
  }
}

/** When the one retry after a busy machine is due, for the host that took the turn. */
export type Retry = { kind: 'none' } | { kind: 'wait'; delayMs: number } | { kind: 'run' }

/**
 * The retry after a busy machine, read from the record: only **the host that took the turn** tries again
 * (there is exactly one such host, so no second election is needed), only once (`attempts`), and only when
 * there was something to step aside for. A retry that came due while the host was restarting runs at once —
 * the same catch-up as the night's own.
 */
export function retryPlan(
  record: NightlyRecord | undefined,
  by: string,
  now: number,
): Retry {
  if (!record || record.by !== by) return { kind: 'none' }
  if (record.result?.outcome !== 'busy') return { kind: 'none' }
  if ((record.attempts ?? 1) >= 2) return { kind: 'none' }
  if (!record.retryAt) return { kind: 'none' }
  const due = Date.parse(record.retryAt)
  if (!Number.isFinite(due)) return { kind: 'none' }
  return now >= due ? { kind: 'run' } : { kind: 'wait', delayMs: Math.max(1000, due - now) }
}

/**
 * The projects that keep the machine from being idle: those that answered that a conversation of theirs is
 * working. A host that did not answer (`null`) is **not** counted — its silence is not a reason to skip a
 * night, and it is not restarted either; an invented zero is not one.
 */
export function workingNames(
  answers: readonly { name: string; working: number | null }[],
): string[] {
  return answers
    .filter((answer) => (measured(answer.working) ?? 0) > 0)
    .map((answer) => answer.name)
}

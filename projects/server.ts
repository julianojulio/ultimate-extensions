/**
 * The server of the "Projects" rail: it reads the machine, asks the other hosts what only they know,
 * and brings a host up, brings one down or creates one when someone clicks a tile, in the tile's panel
 * or on the `+`.
 *
 * The code lives in this repository, `~/src/ultimate-extensions/projects`; what
 * Ultimate loads is the symlink `~/.ultimate/extensions/projects`, made by its `install.sh`. Editing is
 * in the repository, and the hot reload follows the link.
 *
 * `list` shows this machine's projects (`host.projects()`: the central homes of
 * `~/.ultimate/projects`, with the URL of those that are up), **in the order the rail draws them**: this
 * window's project first, then the one whose rail was shown most recently, and so on — the stack, which is
 * what the `shown` action keeps (`projects-shown.json`). The rail opens with
 * `list({ measure: false })` — no trip to another host, the cheap read that paints the tiles — and then
 * makes a wave of full `list()` reads for the presence dot and the question count: on opening, on
 * entering the rail with the pointer and when the window regains the focus (at most once every 15 s for
 * each of those), on the refresh button and after each action. The panel's `measure` asks **that** host
 * when the panel opens. Neither the `busy` nor another
 * project's questions are anywhere on disk — the
 * conversation list each host publishes keeps neither the task graph nor the question box —, so the
 * question goes by HTTP to that project's own host, on loopback, and it answers about itself
 * (`state`). Loopback with the target's `Origin` is the same path `lib/remote.ts` uses to talk to
 * another instance. `list()` with no argument keeps measuring everyone: it is what the phone's list
 * shows and what any other host that calls the action receives.
 *
 * The three actions that touch the machine (`start`, `stop`, `create`) follow four rules, and all of
 * them are mandatory:
 *
 * 1. **The guard is the live pid, never the file.** A dead pid's lock is a stopped project and the click
 *    brings it up; a live pid's lock is "already running on :N" and the click does nothing.
 * 2. **The host is born detached** (`spawn` with `detached`, no tty): a child of the host that started
 *    it would die on its restart.
 * 3. **The port belongs to the host that took it.** The extension does not choose it and does not pass
 *    `--port`: `bin/ultimate.ts` picks it (from 4747), retries the next one when it is taken and
 *    publishes the one it got in the lock. Success is declared only when the lock names the pid this
 *    extension spawned, that pid is alive and the port answered — a port that answers without our lock
 *    is somebody else's host, and is reported as a failure with the reason in the tile's panel. What
 *    does not come up in the deadline is terminated.
 * 4. **Stopping kills only the pid of that project's lock** and checks that the lock is gone: no
 *    `pkill`, no killing by port. A host this extension did not bring up asks for confirmation in the
 *    tile's panel.
 *
 * The true state is always the re-read lock, never a list in memory: the extension may reload between
 * one action and the other. There is no poll — the screen reads on opening and again on the refresh
 * button. `stop`, `create`, `splash`, `forget` and `update` are **user actions**: an agent calling the
 * extension cannot stop a host, create one, hide one from the rail, flip this machine's splash behind the
 * screen or restart every window of the machine on it (`list`, `measure`, `state` and `start` remain
 * callable).
 *
 * The `update` action is the button at the foot of the rail: it pulls the shared clone once through the
 * `update` extension's own action — this extension never runs git, pnpm or the clone's lock for anything that
 * *changes* the machine — and then
 * restarts, one at a time, every host of the machine that answered that the clone has moved past it. A
 * refused pull stops the click, except when the clone has **diverged**: that one is clean and committed and
 * only lacks the fast-forward, so the restarts go on onto the code already on disk. The current process is
 * never restarted from here (it is answering the click): the answer carries `restartSelf` and the window
 * asks the SDK's `restart()`. Each host is proved back by the **generation** the supervisor announced,
 * because the port keeps answering throughout the swap with the old process; an attempt is stamped per
 * home+build so the same pair is not tried twice inside ten minutes.
 *
 * The `update` action is also the whole of the **nightly update**: `projects.update.at` of this machine's
 * settings (`{"projects": {"update": {"at": "03:00"}}}`) arms one timer per host, and whichever host takes
 * the night's turn runs the very same flow — this extension never has a second implementation of it. The
 * turn is an exclusive file creation, and the night only runs when no conversation of any host of the
 * machine is working. See "The night" below.
 *
 * Outside the homes of the projects it brought up, this extension writes **four** files, all in this
 * machine's `~/.ultimate/`:
 *
 * - `settings.json` — the splash animation on or off (the `splash` action), the homes the rail hides
 *   (the `forget` action, and `create` bringing one of them back), and per-home display overrides (the
 *   `rename` action). Nothing comes from memory: each action reads the file, touches only its own key
 *   (`extensions.disable`'s `splash` entry, `projects.hidden`, `projects.labels`) and refuses, without
 *   writing, what the core would refuse whole — invalid JSON, an `extensions` that is not an object, a
 *   `projects` that is not an object (see README).
 * - `projects-shown.json` — when each project's rail was last opened (`shown`), which is the order of the
 *   tiles, and the only thing `shown` writes: the newest 100 homes, through a temporary and a `rename`, and
 *   a file that cannot be read is treated as empty rather than repaired.
 * - `projects-restarts.json` — when the `update` action last tried to restart a host, by home+build
 *   (`update`): the anti-loop window. Written before the first restart, through a temporary and a `rename`,
 *   with the entries older than the window dropped, and unreadable as no attempt at all.
 * - `projects-update-<YYYY-MM-DD>.json` — the night of the automatic update: the turn (its **creation** is
 *   the election, so exactly one host of the machine can take it), where it stands, and what came of it.
 *   Written through a temporary and a `rename` after the claim, and a file that cannot be read is no
 *   record at all — never repaired, never half-read. The next night drops the older ones.
 *
 * **Nothing is deleted**, except those records of past nights: forgetting a project only adds its home to a
 * list.
 *
 * The one thing this extension asks a program is where a project came from: one `git remote get-url origin`
 * and one `gh repo view --json visibility` per root, when the root is first listed, so the tile's panel can
 * name the repo and say whether it is private (`readRepo`). Both are read-only, bounded, kept for the process
 * and silent when they fail; neither carries a credential to the screen or to a log.
 *
 * ## The night
 *
 * `projects.update.at` (`HH:MM`, local time) is read on the spot, never kept: absent, nothing is armed; a
 * value that is not a time is ignored with a notice that names it, because guessing midnight would update
 * the machine at an hour nobody asked for. The settings' own watcher reinstalls this extension
 * (`reloadOnSettings`), so turning the key on or off applies at once.
 *
 * One timer per host, armed when the harness opens (and again after every run) — no poll: the delay comes
 * from `nightPlan`, which is also what makes a host that opens after the hour, on a day that has no run,
 * run **at once** (the machine slept, or its window was closed). The turn is taken by creating the day's
 * record with `O_EXCL`: seven windows arming the same hour produce one run, and the others write nothing.
 *
 * Before doing anything the winner asks **every** host of the machine that is up what only it knows
 * (`state`, in parallel — the wave's own question) and steps aside when any of them reports a conversation
 * working: it records `skipped`, and one retry follows 45 minutes later (read from the record, so a reload
 * in between does not lose it). A host that does not answer is not working, and is not restarted either.
 *
 * The run is `updateAndRestart`, the click's own flow: the pull through the `update` extension's action, the
 * restarts one at a time, this window's own host last — here, instead of the window's `restartSelf`, this
 * host asks the harness for the core swap itself, after the record is written. A pull that touched `bin/`
 * cannot be applied by a swap at all, and the report says so rather than pretending.
 */
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context'
import type { JsonValue } from '@earendil-works/chord/json'
import { defineExtension } from '@earendil-works/pi-durable'
import {
  adjustHidden,
  adjustLabels,
  adjustSplash,
  afterRefusal,
  ago,
  clock,
  divergedOf,
  localDay,
  nightPlan,
  nightRecord,
  nightReport,
  nightlyAt,
  nightlyDays,
  nightlyFile,
  nightlyView,
  overrideFor,
  parseOverrideInput,
  retryPlan,
  tookTurn,
  workingNames,
  NIGHTLY_RETRY,
  startArgs,
  absolutePath,
  command,
  hiddenHomes,
  isHidden,
  ordered,
  pullOwed,
  restartLog,
  restartPlan,
  restartServed,
  restartsFile,
  shownFile,
  shownStamps,
  stampsAfter,
  stamped,
  stopDecision,
  hostOrigin,
  lockPort,
  projectHome,
  projectKey,
  projectLabels,
  projectOverrides,
  repoSlug,
  repoVisibility,
  resolveProject,
  startProgram,
  targetArgument,
  uniqueByRoot,
  userSettings,
  splashEnabled,
  withoutHidden,
} from './projects.ts'
import type { Candidate, Planned, ProjectTarget } from './projects.ts'
import type {
  Clone,
  Diverged,
  LabelOverride,
  State,
  Measurement,
  NightlyRecord,
  Project,
  CreateResult,
  ForgetResult,
  PullResult,
  RenameResult,
  Repo,
  RestartOutcome,
  Shown,
  Seen,
  StopResult,
  Section,
  Splash,
  UpdateReport,
} from './types.ts'

/**
 * This extension's facets: the actions' context (`ctx`), and the host the install-time work of the nightly
 * update holds. The type of the default export's argument is the `host` half of the same shape, which is
 * what the server passes to it.
 */
type Host = Context['host']

export default function projects(host: Host) {
  // The nightly update lives here, in the install: one timer per host process, armed from the settings as
  // they are now, and again after every run. It is armed when the **harness opens**, not when the module
  // loads: the night asks the other hosts and pulls the clone, and both reach an open harness (and a reload
  // while it is open arms it at once — the previous timer is cleared first).
  const ctx: Context = { signal: new AbortController().signal, host }
  const state: NightlyState = {}
  host.onOpen(async () => {
    await armNightly(ctx, state).catch((error: unknown) =>
      host.notice(`Nightly update: ${reason(error)}`),
    )
  })
  host.onClose(async () => {
    if (state.timer) clearTimeout(state.timer)
    state.timer = undefined
  })
  return defineExtension({ name: 'projects' })
}

/**
 * Reinstall on a live settings change: `projects.update.at` being written (or taken out) has to arm — or
 * disarm — the timer there and then, without a restart. The writes of the `splash` and `forget` actions go
 * through the same watcher, and cost only a reload of this extension.
 */
export const reloadOnSettings = true

/** How long another project's host is given to answer before it is said not to have answered. */
const WAIT = 3000

/** The deadline of the whole bring-up: the lock, then the answer on that port. */
const START_WAIT = 20000

/** How long a host is given to look at the clone again (`update`'s `check`), which may fetch origin. */
const CHECK_WAIT = 30000

/**
 * How long a host is given to **accept** a restart. The supervisor type-checks and boots the next core before it
 * answers, so this is the swap's own deadline (the same two minutes the SDK's `restart()` waits), not a health
 * check: the answer arrives when the new core is prepared, and serving it is then a second or two.
 */
const SWAP_WAIT = 120000

/** How long the SIGTERM is given before escalating to SIGKILL. */
const STOP_WAIT = 8000

/** What was written in the project's home when it was this extension that brought that pid up. */
const RECORD = 'projects-started.json'

/** The output of the host that was brought up, so that the row can say why it did not come up. */
const LOG = 'projects-start.log'

interface HostProject {
  name: string
  root?: string
  home: string
  current: boolean
  /** When this project's host last started, from its `project.json`: the order of one with no stamp. */
  openedAt?: number
  running?: { pid: number; url: string }
}

/** The `messages` service (core, always on), from which only what waits for the user is asked. */
interface MessagesService {
  openQuestions(ctx: unknown): Promise<{ message: number; conversation: number; at: number; text: string }[]>
}
const Messages = { name: 'messages' } as const

/**
 * The `update` service, which this extension **wants** and never provides: it says how far the clone is
 * behind and whether this process runs code the clone has moved past. The pull itself is that extension's own
 * `update` action, called through `host.invoke` — this extension never touches git, pnpm or the clone's lock.
 *
 * The names are the contract, and they are mirrored here because the `update` extension lives in the Ultimate
 * clone and this one lives outside it (the same way the `messages` service above is mirrored): the service
 * `update.state()`, the actions `update/update` and `update/check`, and the pull's answer as `PullResult` in
 * `types.ts`. A rename in `extensions/update/{api,refs}.ts` of the clone breaks these three silently.
 */
interface UpdateService {
  state(): Promise<{
    behind: number
    ahead?: number
    install: boolean
    restart: boolean
    refused?: string
    compare?: string
    preview?: true
  }>
}
const Update = { name: 'update' } as const

interface Context {
  signal: AbortSignal
  host: {
    ultimateRoot: string
    /** This host's project home: what `shown` stamps, and the row the rail pins at the top. */
    home: string
    projects(): Promise<HostProject[]>
    /** This host's conversations, with the `busy` of the live task graph. */
    conversations(): readonly { busy: boolean }[]
    need<S>(api: { name: string }): S
    /** The current provider of a service, or `undefined` while none is enabled: `update` is optional here. */
    want<S>(api: { name: string }): S | undefined
    /** This process's build and generation, read from the system snapshot it already keeps. */
    system(): { build: { id: string }; process: { generation: number } }
    /** Call an installed extension's action on behalf of this host: how the pull reaches `update`'s own. */
    invoke(name: string, action: string, args: JsonValue, signal: AbortSignal): Promise<unknown>
    /** A value shared with the next load of this extension (the semaphore model, the write queue). */
    resource<T>(key: string, create: () => T): T
    /** A warning the user reads now: the nightly update says what it did, and why it did nothing. */
    notice(message: string): void
    /** Ask the harness for the verified core swap; the message says why it did not happen. */
    restart(approved: (generation: number) => Promise<void>): Promise<string>
    /** Work that runs each time the harness opens — where the night's one timer is armed. */
    onOpen(callback: () => Promise<void>): void
    /** Cleanup that runs when this facet closes, reloads or is disabled — the night's one timer. */
    onClose(cleanup: () => Promise<void>): void
  }
}

/** The measurements of a host that is up: `null` is what it did not answer. */
interface Measurements {
  working: number | null
  openQuestions: number | null
  reason?: string
  /** When this row was measured: each host answers in its own time. */
  at?: string
}

/**
 * What a host answered about itself, plus the reason when it did not: the two counts the rail shows, and
 * what the update button needs to know about that host alone (`build`, `generation`, `restart`).
 */
interface Answer {
  working: number | null
  openQuestions: number | null
  at?: string
  build?: string
  generation?: number
  restart?: boolean
}

/** How many conversations of this host are working now. */
const workingNow = (ctx: Context) => ctx.host.conversations().filter((item) => item.busy).length

/**
 * How many questions wait for an answer in this host. The `messages` service is the one that knows (it is
 * the same count as the questions panel); when it does not answer, the count does not become zero — it
 * becomes `null`.
 */
async function countOpenQuestions(ctx: Context): Promise<number | null> {
  try {
    const service = ctx.host.need<MessagesService>(Messages)
    return (await service.openQuestions(context)).length
  } catch {
    return null
  }
}

/** The reason in one short line, the way it fits in the `title` of a row of the rail. */
function reason(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return `no answer in ${WAIT / 1000}s`
    return error.message
  }
  return String(error)
}

/**
 * Asks another host of this machine how many of its conversations are working and how many questions wait
 * for an answer — and, since the answer comes from that process itself, the two things only it can say:
 * which build it runs and whether the clone has moved past it (the update button's share). `origin` is an
 * address that already passed `hostOrigin`: this extension refuses to make a request to anything a lock
 * could talk it into. The target's `Origin` is what its `admit` accepts on loopback; a host that does not
 * answer (or does not have this extension) returns an error, and whoever called shows `unavailable`.
 */
async function ask(origin: string, signal: AbortSignal): Promise<Answer> {
  const response = await fetch(`${origin}/api/extensions/projects/actions/state`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.any([AbortSignal.timeout(WAIT), signal]),
  })
  const body = (await response.json().catch(() => ({}))) as {
    result?: {
      working?: unknown
      openQuestions?: unknown
      build?: unknown
      generation?: unknown
      restart?: unknown
    }
    error?: unknown
  }
  if (!response.ok)
    throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${response.status}`)
  const working = asCount(body.result?.working)
  const openQuestions = asCount(body.result?.openQuestions)
  // An answer with neither of the two numbers is no measurement at all: it is as if it had not answered.
  if (working === null && openQuestions === null) throw new Error('the answer carried no count')
  const build = body.result?.build
  const generation = body.result?.generation
  const restart = body.result?.restart
  return {
    working,
    openQuestions,
    ...(typeof build === 'string' && build ? { build } : {}),
    ...(typeof generation === 'number' && Number.isSafeInteger(generation) && generation >= 0
      ? { generation }
      : {}),
    ...(typeof restart === 'boolean' ? { restart } : {}),
  }
}

/** A measurement number, or `null` for a crooked value; the same criterion as `projects.ts`. */
function asCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * The clone as the `update` extension last checked it: absent when that extension is not enabled, or when it
 * did not answer — a rail that cannot read it shows no button, rather than one that does nothing. `restart`
 * is that extension's answer about **this** process, which is why the same field is asked of every host. What
 * it refuses travels with the rest: the button says, before the click, that a diverged clone is not updated.
 */
async function cloneState(ctx: Context): Promise<(Clone & { restart: boolean }) | undefined> {
  const update = ctx.host.want<UpdateService>(Update)
  if (!update) return undefined
  try {
    const state = await update.state()
    const ahead = asCount(state.ahead)
    return {
      behind: asCount(state.behind) ?? 0,
      ...(ahead ? { ahead } : {}),
      install: state.install === true,
      restart: state.restart === true,
      ...(typeof state.refused === 'string' ? { refused: state.refused } : {}),
      ...(typeof state.compare === 'string' && state.compare ? { compare: state.compare } : {}),
    }
  } catch {
    return undefined
  }
}

/**
 * What this host says about itself without asking anyone: its counts, the build and generation of its
 * process, and whether the clone has moved past it. It is what `state` answers — so another host's wave
 * carries it — and what `measure` of this window's own row uses.
 */
async function localState(ctx: Context): Promise<State> {
  const state: State = {
    working: workingNow(ctx),
    openQuestions: await countOpenQuestions(ctx),
    at: new Date().toISOString(),
  }
  try {
    const system = ctx.host.system()
    if (system.build.id) state.build = system.build.id
    state.generation = system.process.generation
  } catch {
    // A host whose system snapshot is not ready has no build to report: the fields stay absent.
  }
  const clone = await cloneState(ctx)
  if (clone) {
    state.restart = clone.restart
    state.behind = clone.behind
    state.install = clone.install
  }
  return state
}

/**
 * Where the panel's repo chip comes from: `git remote get-url origin`, then one `gh repo view --json
 * visibility`. Both are bounded and both fail silently — no `gh`, no network, no `origin`, another forge, a
 * token that expired: the project simply has no chip, which says nothing about the project. No credential is
 * read or passed on, no output reaches a log, and why a read failed stays here: it would only be noise in the
 * panel. `gh` is asked for the visibility and nothing else, and a chip is drawn only with both halves — the
 * name and how private it is —, never with a guessed lock.
 *
 * The answer is kept for the process, per root: a hit, and a "there is nothing there". A reading never waits
 * on it — `list` looks the root up, starts the read the first time it sees one, and returns what it already
 * knows. This is the one place in the extension that runs a program, and it only asks.
 */
const REPO_WAIT = 4_000

const repos = new Map<string, Repo | null>()
const repoReads = new Set<string>()

const run = promisify(execFile) as (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number; env: NodeJS.ProcessEnv },
) => Promise<{ stdout: string; stderr: string }>

/** What a program said, or nothing: a program that must not prompt, and whose refusal nobody reads. */
async function say(program: string, args: readonly string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run(program, args, {
      timeout: REPO_WAIT,
      maxBuffer: 64 * 1024,
      env: {
        ...process.env,
        // Nothing to prompt for, no update notice, and no colour codes to strip.
        GH_PROMPT_DISABLED: '1',
        GH_NO_UPDATE_NOTIFIER: '1',
        NO_COLOR: '1',
        GIT_TERMINAL_PROMPT: '0',
      },
    })
    return stdout
  } catch {
    return undefined
  }
}

async function readRepo(root: string): Promise<Repo | null> {
  const name = repoSlug(await say('git', ['-C', root, 'remote', 'get-url', 'origin']))
  if (!name) return null
  const visibility = repoVisibility(
    await say('gh', ['repo', 'view', name, '--json', 'visibility']),
  )
  return visibility ? { name, visibility } : null
}

/** The repo known for that root — and, the first time the root is seen, the read that will know it. */
function cachedRepo(root: string | undefined): Repo | undefined {
  if (!root) return undefined
  if (!repos.has(root) && !repoReads.has(root)) {
    repoReads.add(root)
    void readRepo(root)
      .then((repo) => repos.set(root, repo))
      .catch(() => repos.set(root, null))
      .finally(() => repoReads.delete(root))
  }
  return repos.get(root) ?? undefined
}

/**
 * A row of the section from what was measured: it never invents a number that did not come, and it never
 * hands the screen an address that did not pass `hostOrigin` — not to fetch, not to link.
 */
function toRow(
  project: HostProject,
  measurements?: Measurements,
  shownAt?: number,
  restart?: boolean,
  display?: string,
  override?: LabelOverride,
): Project {
  const cmd = command(project.root)
  const origin = project.running ? hostOrigin(project.running.url) : undefined
  const reason = measurements?.reason ?? (project.running && !origin ? REFUSED_LOCK : undefined)
  const repo = cachedRepo(project.root)
  return {
    name: project.name,
    ...(display && display !== project.name ? { display } : {}),
    root: project.root ?? '',
    home: project.home,
    current: project.current,
    ...(repo ? { repo } : {}),
    ...(shownAt === undefined ? {} : { shownAt }),
    ...(typeof project.openedAt === 'number' ? { openedAt: project.openedAt } : {}),
    ...(project.running && origin ? { running: { pid: project.running.pid, url: origin } } : {}),
    ...(cmd ? { command: cmd } : {}),
    ...(reason ? { reason } : {}),
    ...(restart ? { restart: true } : {}),
    ...(override ? { override } : {}),
    ...(measurements
      ? {
          working: measurements.working,
          openQuestions: measurements.openQuestions,
          ...(measurements.at ? { measuredAt: measurements.at } : {}),
        }
      : {}),
  }
}

/** Attaches each project's `projects.labels` override from `settings` once, before `projectLabels`. */
function withOverrides(
  projects: readonly HostProject[],
  settings: unknown,
): (HostProject & { override?: LabelOverride })[] {
  const overrides = projectOverrides(settings, userHome())
  return projects.map((project) => {
    const override = overrideFor(project.home, overrides, userHome())
    return override ? { ...project, override } : project
  })
}

/** Extracts a required `home` argument for actions where `name` carries new data rather than identity. */
function homeArgument(args: JsonValue): string {
  const value =
    args && typeof args === 'object' && !Array.isArray(args)
      ? (args as { home?: unknown }).home
      : undefined
  if (typeof value !== 'string' || !value.trim()) throw new Error('home must be a project home')
  return value.trim()
}

/** The project by home (preferred) or unique name, read from disk now (`host.projects()` reads the lock on
 * every call). The list is the one the actions address — one row per project, the homes the rail hides
 * included: hiding is a display decision, and a hidden project is still a project. */
async function findProject(ctx: Context, target: ProjectTarget): Promise<HostProject> {
  return resolveProject(uniqueByRoot(await ctx.host.projects()), target, userHome())
}

/** What a lock that names no address of this machine is reported as. */
const REFUSED_LOCK = 'the lock names no port of this machine'

/** Is the pid alive? A process of another owner (EPERM) counts as alive. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

/** A home's lock, re-read now: a `pid` with no live process is still a lock, but it is not a host. The
 * port is the only part of the lock that ends up in a URL, so it is validated here: `4748@evil.com`
 * inside the template would be another host's address. */
async function readLock(home: string): Promise<{ pid: number; port?: number } | undefined> {
  try {
    const parsed = JSON.parse(await readFile(join(home, 'ultimate.lock'), 'utf8')) as {
      pid?: unknown
      port?: unknown
    }
    if (typeof parsed.pid !== 'number' || !Number.isSafeInteger(parsed.pid) || parsed.pid < 1)
      return undefined
    const port = lockPort(parsed.port)
    return { pid: parsed.pid, ...(port === undefined ? {} : { port }) }
  } catch {
    return undefined
  }
}

/** The pid this extension brought up for that home, if it was this extension and it is still the
 * record's. */
async function remembered(home: string): Promise<number | undefined> {
  try {
    const parsed = JSON.parse(await readFile(join(home, RECORD), 'utf8')) as { pid?: unknown }
    return typeof parsed.pid === 'number' && Number.isSafeInteger(parsed.pid) ? parsed.pid : undefined
  } catch {
    return undefined
  }
}

async function remember(home: string, pid: number, port: number) {
  await writeFile(
    join(home, RECORD),
    JSON.stringify({ pid, port, at: new Date().toISOString() }) + '\n',
  )
}

/** Forgets the record, only when it still names `pid`: another one's pid is not erased by mistake. */
async function forgetRecord(home: string, pid: number | undefined) {
  if ((await remembered(home)) === pid) await rm(join(home, RECORD), { force: true })
}

/** The environment of the user's home, as the harness resolves it: `ULTIMATE_USER_HOME` when there is
 * one (an isolated preview, a test home), otherwise the system's. The projects and the settings come from
 * it. */
function userHome(): string {
  return process.env.ULTIMATE_USER_HOME ?? homedir()
}

/**
 * This machine's settings, read on the spot: the object, or the problem it has for a write (which the
 * caller refuses with). A missing file is an empty object — turning the splash off creates the file,
 * turning it on has nothing to create.
 */
async function readSettings(): Promise<{
  settings?: Record<string, unknown>
  problem?: string
}> {
  const path = userSettings(userHome())
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    return { problem: `${path}: ${reason(error)}` }
  }
  try {
    const value: unknown = JSON.parse(text)
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('settings must be a JSON object')
    return { settings: value as Record<string, unknown> }
  } catch (error) {
    return { problem: `${path}: ${reason(error)}` }
  }
}

/**
 * Writes the settings through a temporary beside it and a `rename`: a half JSON does not exist for whoever
 * reads the file in the middle of the way. If the file is a link (settings in dotfiles), it is the target
 * that is rewritten — the link stays. The **mode** of the file survives too: `rename` replaces the inode,
 * so without this a `0600` settings would come back with `0666 & ~umask`. The JSON is written normalised,
 * in two spaces: the formatting from before is lost.
 */
async function writeSettings(path: string, settings: Record<string, unknown>) {
  const target = await realpath(path).catch(() => path)
  await mkdir(dirname(target), { recursive: true })
  // A file that does not exist yet is born private, as the core creates it.
  const mode = await stat(target).then(
    (info) => info.mode & 0o777,
    () => 0o600,
  )
  const temporary = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(settings, null, 2) + '\n', { flag: 'wx', mode })
    // The umask narrows what `writeFile` is asked for; the file keeps exactly the mode it had.
    await chmod(temporary, mode)
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

/**
 * A file of this extension that is a hint rather than a document — the stamps of the rails that were opened,
 * the restarts that were attempted — read on the spot: a missing file is nothing at all, and one that cannot
 * be read whole is read as nothing. A broken hint is not worth a refusal in the middle of a page load, and
 * nothing is rewritten because of it.
 */
async function readHint(
  path: string,
  parse: (value: unknown) => Record<string, number>,
): Promise<Record<string, number>> {
  const text = await readFile(path, 'utf8').catch(() => '')
  if (!text.trim()) return {}
  try {
    return parse(JSON.parse(text))
  } catch {
    return {}
  }
}

/** This machine's stamps of the rails that were opened: `~/.ultimate/projects-shown.json`. */
const readShown = () => readHint(shownFile(userHome()), shownStamps)

/** The restarts the update button attempted, by home+build: `~/.ultimate/projects-restarts.json`. */
const readRestarts = () => readHint(restartsFile(userHome()), restartLog)

/**
 * One of those hint files, written through a temporary beside it and a `rename`: a `list` running at that
 * moment never reads half a JSON. Like the settings, a link here is followed — the file that is rewritten is
 * the target, not the link. It is born private — the stamps say which projects this machine's windows have
 * opened, the attempts which restarts it tried — and it is created on the first write.
 */
async function writeHint(path: string, value: Record<string, number>) {
  await writeJsonAtomic(path, value)
}

/**
 * A JSON file of this extension written whole or not at all: through a temporary beside it and a `rename`,
 * private from birth, following a link if the file is one. What reads it in the middle of the way never sees
 * half a document.
 */
async function writeJsonAtomic(path: string, value: unknown) {
  const target = await realpath(path).catch(() => path)
  await mkdir(dirname(target), { recursive: true })
  const temporary = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

/**
 * The writes to a file of this extension, one at a time and in order **within this host process**: the
 * settings (this extension writes `splash`, `projects.hidden` and `projects.labels`, the model settings
 * write other keys) and the stamps file. Two read-modify-write passes in the middle of each other lose
 * one of them in silence.
 * Every project window is its own host, so a write of another window is not queued with this one — for the
 * stamps that costs one line, which the next page load of that project writes again. The queue is keyed by
 * the path and is a `host.resource`, so a hot reload keeps the same one.
 */
async function serialised<T>(ctx: Context, path: string, work: () => Promise<T>): Promise<T> {
  const queue = ctx.host.resource('projects.file-writes', () => new Map<string, Promise<unknown>>())
  const previous = queue.get(path) ?? Promise.resolve()
  const done = previous.then(work, work)
  queue.set(path, done)
  try {
    return await done
  } finally {
    // Nobody queued behind this one: the map does not grow with every write.
    if (queue.get(path) === done) queue.delete(path)
  }
}

/**
 * Takes a home out of the hidden list, as `forget` puts it in: only the `projects.hidden` entry is
 * touched, every other key of the file stays, and what cannot be rewritten whole is refused without
 * writing anything.
 */
async function showAgain(ctx: Context, home: string): Promise<void> {
  const path = userSettings(userHome())
  await serialised(ctx, path, async () => {
    const parsed = await readSettings()
    if (parsed.problem)
      throw new Error(`Cannot show the project again: ${parsed.problem}. Nothing was written`)
    const before = parsed.settings ?? {}
    let after: Record<string, unknown>
    try {
      after = adjustHidden(before, home, false, userHome())
    } catch (error) {
      throw new Error(
        `Cannot show the project again: ${path}: ${reason(error)}. Nothing was written`,
      )
    }
    if (after !== before) await writeSettings(path, after)
  })
}

/**
 * The reason a hidden home cannot leave the list, read **before** a host is brought up for it: the write
 * would refuse a file it cannot rewrite whole, and refusing only afterwards would leave a running host
 * behind a tile that never came back.
 */
function unhideProblem(
  parsed: { settings?: Record<string, unknown>; problem?: string },
  home: string,
): string | undefined {
  if (parsed.problem) return parsed.problem
  try {
    adjustHidden(parsed.settings ?? {}, home, false, userHome())
    return undefined
  } catch (error) {
    return `${userSettings(userHome())}: ${reason(error)}`
  }
}

/**
 * The environment of the host that is brought up: the identity of this host is not worth anything to
 * another project.
 */
function environment(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ULTIMATE_HOME: home,
    // The child reads this host's same `~/.ultimate` — in an isolated preview, the private copy, not the
    // system's.
    ULTIMATE_USER_HOME: userHome(),
    ULTIMATE_NO_OPEN: '1',
  }
  for (const name of [
    'ULTIMATE_PORT',
    'ULTIMATE_PROJECT',
    'ULTIMATE_SUPERVISED',
    'ULTIMATE_GENERATION',
    'ULTIMATE_PREVIOUS_BUILD',
    'ULTIMATE_PUBLIC_URL',
  ])
    delete env[name]
  return env
}

/**
 * Brings the detached process up, with the output in the project's log; `detached` is the `setsid` that
 * lets it go.
 */
function launch(
  program: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; log: string },
): ChildProcess {
  const output = openSync(options.log, 'w')
  try {
    const child = spawn(program, args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ['ignore', output, output],
    })
    child.unref()
    return child
  } finally {
    closeSync(output)
  }
}

/**
 * Does the port answer? One try, with the short deadline: the health of a host that has just been brought
 * up is the HTTP answer, not the bind. Until the core opens, the supervisor holds the connection without
 * answering, so the deadline decides that one try.
 */
async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/`, { signal: AbortSignal.timeout(1500) })).ok
  } catch {
    return false
  }
}

/** The log line of the host that was brought up that says why it did not come up, for the tile's panel. */
async function logTail(log: string): Promise<string> {
  const text = await readFile(log, 'utf8').catch(() => '')
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  // The **first** line the process names as an error is the one that says why; the stack below it is
  // noise, and the last lines are usually the crash handler's.
  const error = lines.find((line) => /^(?:Error|\[error\])/.test(line))
  return (error ?? lines.slice(-2).join(' · ')).slice(0, 240)
}

/** Terminates a process this extension has just brought up: TERM and, past the deadline, KILL. */
async function terminate(pid: number) {
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    return
  }
  const deadline = Date.now() + STOP_WAIT
  while (alive(pid) && Date.now() < deadline) await sleep(100)
  if (!alive(pid)) return
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // It exited between the test and the signal.
  }
}

/**
 * Did the host stop and the lock vanish? It waits until that becomes true, and returns whether it did: a
 * lock of a pid other than ours counts as stopped (another host took the project).
 */
async function waitForGone(home: string, pid: number, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout
  for (;;) {
    const parsed = await readLock(home)
    if (!alive(pid) && parsed?.pid !== pid) return true
    if (Date.now() > deadline) return false
    await sleep(100)
  }
}

/**
 * Stops the host of pid `pid` and checks that that project's lock is gone. It kills **only** that pid: no
 * group, no `pkill`, no killing by port.
 */
async function shutDown(home: string, pid: number) {
  try {
    process.kill(pid, 'SIGTERM')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH')
      throw new Error(`Cannot stop pid ${pid}: ${reason(error)}`)
    // The pid vanished before the signal: there is nothing to stop. If its lock stayed, the row says so.
    if ((await readLock(home))?.pid === pid)
      throw new Error(`pid ${pid} was already gone, and its lock file was left behind`)
    return
  }
  if (await waitForGone(home, pid, STOP_WAIT)) return
  // It did not go down by itself: SIGKILL on the same pid. A host killed that way does not close the lock —
  // and the row says so.
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // It exited between the test and the signal.
  }
  const deadline = Date.now() + 3000
  while (alive(pid) && Date.now() < deadline) await sleep(100)
  if (alive(pid)) throw new Error(`pid ${pid} did not exit, even with SIGKILL`)
  if ((await readLock(home))?.pid === pid)
    throw new Error(`pid ${pid} only stopped with SIGKILL: its lock file was left behind`)
}

/** The port a project's lock publishes, when it is a port of this machine: the one address this extension
 * will ask: `http://127.0.0.1:<port>`. */
function publishedPort(project: HostProject): number | undefined {
  const origin = project.running ? hostOrigin(project.running.url) : undefined
  return origin === undefined ? undefined : Number(new URL(origin).port)
}

/** Is that port another project's host? A port another project's lock publishes is not ours to claim. */
async function claimedElsewhere(
  ctx: Context,
  home: string,
  port: number,
): Promise<boolean> {
  return (await ctx.host.projects()).some(
    (project) => project.home !== home && publishedPort(project) === port,
  )
}

/**
 * Did the action ask for a measurement? The rail calls `list({ measure: false })`: no number appears on a
 * tile.
 */
function wantsMeasurement(args: JsonValue): boolean {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return true
  return (args as { measure?: unknown }).measure !== false
}

/** Did the splash button ask for on or off: a boolean, never what one guesses from an `undefined`. */
function enabledArgument(args: JsonValue): boolean {
  const value =
    args && typeof args === 'object' && !Array.isArray(args)
      ? (args as { enabled?: unknown }).enabled
      : undefined
  if (typeof value !== 'boolean') throw new Error('enabled must be true or false')
  return value
}

/** The path the `+` dialog sent, as text: empty is not a path, and the dialog asks for one. */
function pathArgument(args: JsonValue): string {
  const value =
    args && typeof args === 'object' && !Array.isArray(args)
      ? (args as { path?: unknown }).path
      : undefined
  if (typeof value !== 'string' || !value.trim())
    throw new Error('Enter a folder path, such as ~/src/my-project')
  return value
}

/**
 * Deletes the home a first start created and that never became a project. The directory exists only because
 * the child process made it (`bin/ultimate.ts` creates `ULTIMATE_HOME` before opening the core); if it died
 * before writing the `project.json`, that home is rubbish — and `list` reads every directory under
 * `~/.ultimate/projects`, so it would appear for ever as a tile without a path. A `project.json`
 * written, or a live host holding the lock, mean that the project is real and nothing is touched.
 */
async function discardHome(home: string) {
  const written = await readFile(join(home, 'project.json'), 'utf8').then(
    () => true,
    () => false,
  )
  if (written) return
  const owner = await readLock(home)
  if (owner && alive(owner.pid)) return
  await rm(home, { recursive: true, force: true })
}

/**
 * Brings a project's host up and only returns when the port answers; what does not come up in the
 * deadline is terminated and the error leaves with the tail of the log. A project that has no home yet
 * (`newFolder`) writes the log in a temporary directory and only gains the pid's record after answering —
 * the home is the host's, not this extension's.
 */
/**
 * Brings a project's host up and only returns when **our** host answers on the port its own lock publishes.
 *
 * The port is not chosen here (see `startArgs`): the program takes it and writes it in the lock, which is
 * the only statement of "this address is mine". So the loop waits for the lock to name the pid just
 * spawned **twice in a row** — the supervisor first writes the port it asked for and then the one it got
 * after listening, and only the second one answers for this project — and only then asks the port. The
 * success condition is `owner.pid === pid && alive(pid)` plus "no other project of this machine publishes
 * that port": a port that answers without our lock is somebody else's host, it is reported as a failure,
 * and the process this extension started is terminated.
 *
 * A project that has no home yet (`newFolder`) writes the log in a temporary directory; the home is the
 * host's, not this extension's, and a start that never became a project does not leave one behind.
 */
async function bringUp(
  ctx: Context,
  project: HostProject,
  options: { log: string; newFolder?: boolean },
): Promise<Project> {
  const root = project.root
  if (!root) throw new Error(`No path for ${project.name}`)
  const child = launch(
    process.execPath,
    [startProgram(ctx.host.ultimateRoot), ...startArgs(root)],
    { cwd: root, env: environment(project.home), log: options.log },
  )
  const pid = child.pid
  let output: string | undefined
  child.once('error', (error) => {
    output = `could not run ${process.execPath}: ${error.message}`
  })
  child.once('exit', (code, signal) => {
    output ??= `the process exited (${signal ?? `code ${code}`})`
  })
  // Without a pid the process was not even born, and the project's path is what usually is missing.
  if (pid === undefined) throw new Error(`Could not start ${project.name} in ${root}`)
  const deadline = Date.now() + START_WAIT
  /** Nothing that did not become a host keeps what it wrote: the process, the record, and the home of a
   * folder that never became a project. */
  const fail = async (cause: string): Promise<never> => {
    await terminate(pid)
    await forgetRecord(project.home, pid)
    if (options.newFolder) await discardHome(project.home)
    const tail = await logTail(options.log)
    throw new Error(`${project.name} did not come up — ${cause}${tail ? `: ${tail}` : ''}`)
  }
  /** The port the lock published on the previous pass: the same one twice is the one this host took. */
  let seen: number | undefined
  for (;;) {
    const owner = await readLock(project.home)
    // Another live host owns this home: the program refuses to start a second one, and ours exits.
    if (owner && owner.pid !== pid && alive(owner.pid))
      return await fail(`the home is already served by pid ${owner.pid}`)
    if (owner?.pid === pid && owner.port !== undefined) {
      const port = owner.port
      if (port === seen) {
        const url = `http://127.0.0.1:${port}`
        if (await answers(url)) {
          // The port answered: is it ours? The lock names it, the pid is alive, and no other project of
          // this machine publishes that port.
          const settled = await readLock(project.home)
          if (
            settled?.pid === pid &&
            settled.port === port &&
            alive(pid) &&
            !(await claimedElsewhere(ctx, project.home, port))
          ) {
            await remember(project.home, pid, port)
            return toRow({ ...project, running: { pid, url } })
          }
        }
      } else seen = port
    } else seen = undefined
    if (output !== undefined) return await fail(output)
    if (Date.now() > deadline)
      return await fail(
        `no lock and no answer in ${START_WAIT / 1000}s (a first boot on a cold disk can take longer: try again)`,
      )
    await sleep(150)
  }
}

/**
 * Asks a host to look at the clone again (`update`'s `check`): `restart` is computed when it looks, so a host
 * that has not looked since the clone moved still answers "nothing to do", and the list would come out empty
 * one click after the pull that moved it. `undefined` when that host does not have the update extension, or did
 * not answer — the cached answer is then the best there is.
 */
async function askRefreshed(origin: string, signal: AbortSignal): Promise<boolean | undefined> {
  try {
    const response = await fetch(`${origin}/api/extensions/update/actions/check`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: '{}',
      // Its own deadline: a `check` may fetch origin, which is slower than the loopback answer of a `state`.
      signal: AbortSignal.any([AbortSignal.timeout(CHECK_WAIT), signal]),
    })
    const body = (await response.json().catch(() => ({}))) as {
      result?: { restart?: unknown }
    }
    if (!response.ok) return undefined
    const restart = body.result?.restart
    return typeof restart === 'boolean' ? restart : undefined
  } catch {
    return undefined
  }
}

/**
 * Every host of this machine that can be asked to restart, in the order the rail draws them — this window's
 * host included, because the question is the same for it (`localState` answers without a trip). A host that
 * does not answer is left out: there is nothing to ask, and the wave already shows it as unavailable. Each one
 * is asked to look at the clone **again** first: the answer that matters is the one after the pull, and a host
 * that has not looked since then would say it owes nothing. The answer each gives is what decides whether it is
 * restarted; this function decides nothing.
 */
async function candidatesOf(ctx: Context, signal: AbortSignal): Promise<Candidate[]> {
  const stamps = await readShown()
  const rows = ordered(
    withOverrides(
      uniqueByRoot((await ctx.host.projects()).filter((project) => project.root)),
      (await readSettings()).settings,
    ).map((project) => ({
      ...project,
      shownAt: stamps[project.home],
    })),
  )
  const labels = projectLabels(rows)
  const displayOf = (row: HostProject) => {
    const label = labels.get(projectKey(row))?.display
    return label && label !== row.name ? label : undefined
  }
  return Promise.all(
    rows.map(async (row): Promise<Candidate> => {
      const display = displayOf(row)
      if (row.current) {
        const here = await localState(ctx)
        return {
          name: row.name,
          ...(display ? { display } : {}),
          home: row.home,
          self: true,
          restart: here.restart,
          ...(here.build ? { build: here.build } : {}),
          ...(here.generation === undefined ? {} : { generation: here.generation }),
        }
      }
      // The lock is third-party input, so its address passes `hostOrigin` here as it does everywhere else;
      // one that names no address of this machine is nowhere to ask, and is not a candidate.
      const origin = row.running ? hostOrigin(row.running.url) : undefined
      if (!origin) return { name: row.name, ...(display ? { display } : {}), home: row.home, self: false }
      const [answer, refreshed] = await Promise.all([
        ask(origin, signal).catch(() => undefined),
        askRefreshed(origin, signal),
      ])
      return {
        name: row.name,
        ...(display ? { display } : {}),
        home: row.home,
        self: false,
        origin,
        // A host that did not answer `state` is not a candidate even when its `check` says it owes a restart:
        // its build and generation are what the attempt is stamped under and what proves it back, and the rail
        // does not count it either (`list` shows it as unavailable). Restarting it blind would be reported as a
        // failure whatever happens.
        ...(answer === undefined ? {} : { restart: refreshed ?? answer.restart }),
        ...(answer?.build ? { build: answer.build } : {}),
        ...(answer?.generation === undefined ? {} : { generation: answer.generation }),
      }
    }),
  )
}

/**
 * Restarts one host of the machine and waits for it to be back — the new generation, not merely the port.
 *
 * The request goes to the host itself, on loopback, with **that host's** `Origin`: the same trip `ask` makes,
 * and the one its `admit` accepts. The supervisor type-checks and prepares the new core before it answers `202`
 * with the generation it is about to serve, and keeps proxying to the **old** core until the new one is up — so
 * the port answering proves nothing, and the proof is that the announced generation is the one answering
 * `state` now. A host that does not come back is not ready, and its reason says which of the two silences it
 * was: the answer that never came (two minutes, the swap's own) or the generation that never served (twenty
 * seconds, counted from the answer, since the type-checking before it is not time the new core had).
 */
async function restartHost(
  target: { name: string; display?: string; origin: string },
  signal: AbortSignal,
): Promise<RestartOutcome> {
  const identity = {
    name: target.name,
    ...(target.display ? { display: target.display } : {}),
  }
  const started = Date.now()
  try {
    const response = await fetch(`${target.origin}/api/restart`, {
      method: 'POST',
      headers: { Origin: target.origin, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.any([AbortSignal.timeout(SWAP_WAIT), signal]),
    })
    const body = (await response.json().catch(() => ({}))) as {
      generation?: unknown
      error?: unknown
    }
    if (!response.ok)
      return {
        ...identity,
        result: 'failed',
        reason: `refused: ${typeof body.error === 'string' ? body.error : `HTTP ${response.status}`}`,
      }
    const announced = asCount(body.generation)
    if (announced === null)
      return { ...identity, result: 'failed', reason: 'the answer named no generation' }
    // The serving deadline starts **now**, when the new core is prepared: the time the supervisor spent
    // type-checking is not time the new generation had to serve, and a slow acceptance must not turn a host
    // that came back into a failure.
    const deadline = Date.now() + START_WAIT
    let answered = false
    for (;;) {
      const answer = await ask(target.origin, signal).catch(() => undefined)
      if (answer) {
        answered = true
        if (restartServed(answer, announced))
          return {
            ...identity,
            result: 'restarted',
            seconds: Math.round((Date.now() - started) / 1000),
          }
      }
      if (Date.now() > deadline)
        return {
          ...identity,
          result: 'failed',
          reason: answered
            ? `no new generation in ${START_WAIT / 1000}s`
            : `no answer in ${START_WAIT / 1000}s`,
        }
      await sleep(250)
    }
  } catch (error) {
    if ((error as Error | undefined)?.name === 'TimeoutError')
      return { ...identity, result: 'failed', reason: `no answer in ${SWAP_WAIT / 1000}s` }
    return { ...identity, result: 'failed', reason: reason(error) }
  }
}

/**
 * **Update and restart the machine**, once: the pull, then every host that runs old code, one at a time.
 * It is the `update` action's own body, and the nightly update runs exactly this — the button and the night
 * cannot drift apart, and there is one place where the refusals mean what they mean.
 *
 * The pull goes through the `update` extension's action (`host.invoke`): this extension never touches git,
 * pnpm or the clone's lock. It is asked only when there is something to bring in or an install is owed
 * (`pullOwed`), and a **refusal** is handed back whole. The one refusal it goes on from is a **diverged**
 * clone (`afterRefusal`): clean and committed, only lacking the fast-forward, and the restart loads the
 * code already on disk. Every other refusal stops everything — nothing is restarted onto a clone that is
 * half-way through something.
 *
 * Every attempt is stamped per home+build in `~/.ultimate/projects-restarts.json` **before** the first
 * restart, and the same pair is left alone for ten minutes: a host that came back still old for another
 * reason turns up again later instead of looping now.
 *
 * It runs on its **own** deadlines, never on the caller's signal: the pull can change the extension bundle
 * and so reload the window that clicked, and a window that reloads mid-way must not leave half the machine
 * restarted.
 */
async function updateAndRestart(ctx: Context): Promise<UpdateReport> {
  // Nothing is aborted from outside: the click was made (or the night came), and the machine's restarts are
  // not the page's.
  const own = new AbortController().signal
  const update = ctx.host.want<UpdateService>(Update)
  // Look at the clone before deciding: a fetch that is due may reveal commits, and this run should bring
  // them in rather than leave them for the next one.
  if (update) await ctx.host.invoke('update', 'check', {}, own).catch(() => undefined)
  const clone = await cloneState(ctx)
  let pull: PullResult | undefined
  // A diverged clone is the one refusal the restarts go on from, and the night says why the pull waited:
  // how many commits of yours origin lacks and the range `update` offers. The rule (`afterRefusal`) is the
  // same one it always was.
  let diverged: Diverged | undefined
  if (pullOwed(clone)) {
    if (!update)
      throw new Error('The update extension is not enabled in this window, so the clone cannot be updated')
    const result = (await ctx.host.invoke('update', 'update', {}, own)) as PullResult | undefined
    pull = result ?? { ok: false, refused: 'the update extension answered nothing' }
    // A refusal is reported as it came, and the rest of the run does not happen — except for the clone that
    // has diverged, which is clean and committed: the restart loads what is already on disk (see
    // `afterRefusal`).
    if (!pull.ok) {
      if (afterRefusal(pull.refused) === 'stop') return { pull, projects: [], restartSelf: false }
      diverged = divergedOf(clone, pull.refused)
    }
  }
  // After the pull this host's own view is fresh (the update refreshes it); `candidatesOf` asks every other
  // host to look again, so none of them answers with what it knew before the clone moved.
  const hosts = await candidatesOf(ctx, own)
  const now = Date.now()
  const path = restartsFile(userHome())
  let plan: Planned[] = []
  await serialised(ctx, path, async () => {
    const attempts = await readRestarts()
    plan = restartPlan(hosts, attempts, now)
    // Stamped before the first restart: a process that dies in the middle of them does not loop either.
    await writeHint(
      path,
      stampsAfter(
        attempts,
        plan.filter((target) => target.held === undefined).map((target) => target.key),
        now,
      ),
    )
  })
  const projects: RestartOutcome[] = []
  let restartSelf = false
  for (const target of plan) {
    const identity = {
      name: target.name,
      ...(target.display ? { display: target.display } : {}),
    }
    // Held first, this window's own host included: the anti-loop is about the pair home+build, not about who
    // restarts it, so a swap that was rolled back is not asked for again inside the window.
    if (target.held !== undefined) {
      projects.push({
        ...identity,
        result: 'held',
        reason: `tried ${ago(target.held, now)}`,
      })
      continue
    }
    if (target.self) {
      restartSelf = true
      projects.push({ ...identity, result: 'self' })
      continue
    }
    if (!target.origin) continue
    projects.push(await restartHost({ ...identity, origin: target.origin }, own))
  }
  return { ...(pull ? { pull } : {}), ...(diverged ? { diverged } : {}), projects, restartSelf }
}

/** Fastest a second run of the night may follow one that could not even take its turn. */
const NIGHTLY_FLOOR = 60_000

/**
 * The night of one install: its one timer. The `running` flag lives in a `host.resource`, so a reload cannot
 * put two runs of the night side by side — the resource survives the reload that the timer does not.
 */
interface NightlyState {
  timer?: NodeJS.Timeout
  /** When this process last tried a run: what keeps a failure from looping through the timer. */
  attemptedAt?: number
}

/** The record of one night, read now: a missing file is no record, and so is one that cannot be read. */
async function readNightly(day: string): Promise<NightlyRecord | undefined> {
  const text = await readFile(nightlyFile(userHome(), day), 'utf8').catch(() => '')
  if (!text.trim()) return undefined
  try {
    return nightRecord(JSON.parse(text))
  } catch {
    return undefined
  }
}

/**
 * The last night this machine recorded: today's, or — after midnight and before the hour — the one before
 * it, which is what the morning reads until the next night replaces it.
 */
async function latestNightly(): Promise<NightlyRecord | undefined> {
  const today = await readNightly(localDay(new Date()))
  if (today) return today
  const names = await readdir(join(userHome(), '.ultimate')).catch(() => [] as string[])
  for (const day of nightlyDays(names)) {
    const record = await readNightly(day)
    if (record) return record
  }
  return undefined
}

/**
 * The records of the nights before this one leave: one file of the election and of the record stays in this
 * machine's `~/.ultimate/`, the newest. Only the night's own winner does this, and only files that are
 * nightly records are ever removed.
 */
async function dropPastNights(day: string) {
  const directory = join(userHome(), '.ultimate')
  const names = await readdir(directory).catch(() => [] as string[])
  for (const name of names) {
    const other = nightlyDays([name])[0]
    if (other !== undefined && other < day) await rm(join(directory, name), { force: true })
  }
}

/**
 * Is the machine idle? Every host of it that is up is asked what only it knows — `state`, in parallel, the
 * same question the rail's wave asks — and the night steps aside for any that reports a conversation
 * working. A host that does not answer is not working (and is not restarted either), so it does not block
 * the night: its silence is not a reason to skip.
 */
async function workingElsewhere(ctx: Context, signal: AbortSignal): Promise<string[]> {
  const rows = withOverrides(
    uniqueByRoot((await ctx.host.projects()).filter((project) => project.root)),
    (await readSettings()).settings,
  )
  const labels = projectLabels(rows)
  const labelOf = (row: HostProject) => labels.get(projectKey(row))?.display ?? row.name
  const answers = await Promise.all(
    rows.map(async (row): Promise<{ name: string; working: number | null }> => {
      const name = labelOf(row)
      if (row.current) return { name, working: workingNow(ctx) }
      // The lock is third-party input: an address that does not pass `hostOrigin` is nowhere to ask.
      const origin = row.running ? hostOrigin(row.running.url) : undefined
      if (!origin) return { name, working: null }
      const answer = await ask(origin, signal).catch(() => undefined)
      return { name, working: answer?.working ?? null }
    }),
  )
  return workingNames(answers)
}

/**
 * Arms the one timer of the night — from the settings as they are **now**, never from a copy in memory —
 * and returns: the wait is a `setTimeout` for the next occurrence of the hour, or for the one retry a busy
 * night has left, or nothing at all when `projects.update.at` is absent.
 *
 * The three cases the task has to get right are all in `nightPlan` and `retryPlan`: the hour still ahead,
 * the hour that passed with no run that day (**the machine slept, or its window was closed: it runs now**),
 * and the day that already had its run (tomorrow's hour, never a second run).
 */
async function armNightly(ctx: Context, state: NightlyState): Promise<void> {
  if (state.timer) clearTimeout(state.timer)
  state.timer = undefined
  const settings = await readSettings()
  const nightly = nightlyAt(settings.settings)
  if (nightly.problem) {
    // A value nobody can read is not guessed into midnight: the night is off, and the notice names the value.
    ctx.host.notice(`Nightly update is off — ${nightly.problem}`)
    return
  }
  const at = nightly.at
  if (at === undefined) return
  const now = new Date()
  const record = await readNightly(localDay(now))
  const retry = retryPlan(record, ctx.host.home, now.getTime())
  const next = (delayMs: number, why: 'due' | 'retry') => {
    state.timer = setTimeout(() => {
      runNightly(ctx, state, why).catch((error: unknown) =>
        ctx.host.notice(`Nightly update: ${reason(error)}`),
      )
    }, delayMs)
    // A timer that keeps the process alive is not the point: the host serves, the night waits.
    state.timer.unref()
  }
  if (retry.kind === 'run') return next(0, 'retry')
  if (retry.kind === 'wait') return next(retry.delayMs, 'retry')
  const plan = nightPlan(now, at, record?.day)
  if (plan.kind === 'run') {
    // A run that could not even take its turn (a home it cannot write, a disk that is full) leaves no record,
    // and "run now" would come straight back: one minute between attempts, never a hot loop.
    const since = state.attemptedAt === undefined ? Infinity : now.getTime() - state.attemptedAt
    if (since < NIGHTLY_FLOOR) return next(NIGHTLY_FLOOR - since, 'due')
    // A run is **scheduled**, never awaited here: the harness-open callback is awaited by the core before it
    // serves the API and resumes the harness, and a night that pulls the clone and installs packages must not
    // hold the window of the user who opened the app in the morning. The timer is `unref`'d and the run reads
    // the settings and the record again, so nothing depends on what was true when it was armed.
    return next(0, 'due')
  }
  next(plan.delayMs, 'due')
}

/**
 * One run of the night: the turn, the idle check, the very flow of the update button, the record and the
 * line of the morning.
 *
 * The turn is taken by **creating** that day's record with `O_EXCL` (`wx`): exactly one host of the machine
 * can create it, so seven windows arming the same hour produce one run, and the others write nothing and do
 * nothing. The retry after a busy machine is not a second election — only the host that took the turn tries
 * again, and only once.
 *
 * Nothing happens on a machine where a conversation is working: the record says `skipped`, one retry follows
 * 45 minutes later (or the next night, if this was the retry). There is no `userActions` guard here: the
 * night is the process's own work, not a click.
 */
async function runNightly(
  ctx: Context,
  state: NightlyState,
  why: 'due' | 'retry',
): Promise<void> {
  const busy = ctx.host.resource('projects.nightly', () => ({ running: false }))
  if (busy.running) return
  busy.running = true
  state.attemptedAt = Date.now()
  try {
    // Read now: the key may have been taken out since the timer was armed, and then there is no night.
    const settings = await readSettings()
    const at = nightlyAt(settings.settings).at
    if (at === undefined) return
    const now = new Date()
    const day = localDay(now)
    const path = nightlyFile(userHome(), day)
    let record: NightlyRecord
    if (why === 'due') {
      const claim: NightlyRecord = {
        day,
        at: clock(at),
        by: ctx.host.home,
        claimedAt: now.toISOString(),
        attempts: 1,
      }
      try {
        // **O_EXCL**: the creation is the election, and it is not made through a temporary.
        await writeFile(path, JSON.stringify(claim, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
      } catch (error) {
        // Another host of the machine took tonight's turn: this one writes nothing at all.
        if (!tookTurn(error)) return
        throw error
      }
      await dropPastNights(day)
      record = claim
    } else {
      const existing = await readNightly(day)
      // The retry belongs to the host that took the turn, and to today's record only — and it is still owed
      // only while the record says so: the same three conditions `retryPlan` decided on, read again, because
      // a timer can fire on a record that moved on (or a reload left an older timer behind).
      if (!existing || existing.by !== ctx.host.home) return
      if (retryPlan(existing, ctx.host.home, Date.now()).kind !== 'run') return
      const { retryAt: _retry, ...rest } = existing
      record = { ...rest, attempts: 2 }
      await writeJsonAtomic(path, record)
    }
    const working = await workingElsewhere(ctx, new AbortController().signal)
    if (working.length) {
      const retry = (record.attempts ?? 1) < 2
      const result = nightReport({ kind: 'busy', working, retry }, new Date().toISOString())
      await writeJsonAtomic(path, {
        ...record,
        result,
        ...(retry ? { retryAt: new Date(Date.now() + NIGHTLY_RETRY).toISOString() } : {}),
      })
      if (result.line) ctx.host.notice(result.line)
      return
    }
    let report: UpdateReport | undefined
    let trouble: string | undefined
    try {
      report = await updateAndRestart(ctx)
    } catch (error) {
      trouble = reason(error)
    }
    const result = report
      ? nightReport({ kind: 'ran', report }, new Date().toISOString())
      : nightReport(
          { kind: 'failed', reason: trouble ?? 'the update stopped without an answer' },
          new Date().toISOString(),
        )
    let final: NightlyRecord = { ...record, result }
    if (report?.restartSelf) {
      // The record is written **before** the swap: the process that swaps may not come back to write it.
      await writeJsonAtomic(path, final)
      const refused = await ctx.host
        .restart(async () => {})
        .catch((error: unknown) => reason(error))
      if (refused) {
        const line = `${result.line ?? 'Nightly update'} · this host did not restart: ${refused}`
        final = { ...final, result: { ...result, line, lines: [...(result.lines ?? []), line] } }
      }
    }
    await writeJsonAtomic(path, final)
    if (final.result?.line) ctx.host.notice(final.result.line)
  } finally {
    busy.running = false
    // The next one — tomorrow's hour, or the retry this night has left — is armed whatever came of this run.
    await armNightly(ctx, state).catch((error: unknown) =>
      ctx.host.notice(`Nightly update: ${reason(error)}`),
    )
  }
}

export const actions = {
  /**
   * This machine's projects, with the state and the command, **in the order the rail draws them**: this
   * window's first, then the project shown most recently, and so on, the stopped ones below. With no
   * argument, it measures each host that is up (it is what the phone's list shows); `{ measure: false }` is
   * the rail's cheap read, which shows no number. A project whose home this machine hides
   * (`projects.hidden` in the settings) is not among them: the rail draws what this returns, so hiding is
   * all it takes.
   */
  async list(args: JsonValue, ctx: Context): Promise<Section> {
    // A home without a `project.json` (a start that died before registering) is no project of anyone's:
    // it has no path, it is neither brought up nor measured — showing its tile would lie about the machine.
    // Two homes of the same project are one project: the tile is one, and the actions address the home the
    // row says.
    // This machine's settings are read on every call, nothing in memory: the splash button's state and the
    // homes the rail hides come from the same file, now. The stamps of the rails that were opened are read
    // from their own file, also now: a page load in another window changes the order of this one.
    const settings = await readSettings()
    const stamps = await readShown()
    // The clone is one for every host of this machine, and the `update` extension's last check answers it
    // without a request: it is what the button at the foot of the rail counts, so the cheap read carries it
    // too. Absent when that extension is not enabled here.
    const clone = await cloneState(ctx)
    // The last night of the automatic update, read from its record: one line the morning reads, and nothing
    // at all when the night had nothing to say or the reader put it away.
    const nightly = nightlyView(await latestNightly(), localDay(new Date()))
    const projects = withOverrides(
      withoutHidden(
        uniqueByRoot((await ctx.host.projects()).filter((project) => project.root)),
        hiddenHomes(settings.settings),
        userHome(),
      ),
      settings.settings,
    )
    const splash = splashEnabled(settings.settings)
    const labels = projectLabels(projects)
    const displayOf = (project: HostProject) => labels.get(projectKey(project))?.display
    const at = new Date().toISOString()
    // The stamp of a row is the one of **its** home; a stamp of a home that is not a project of this
    // machine any more matches no row and is simply not used.
    const stamp = (project: HostProject) => stamps[project.home]
    if (!wantsMeasurement(args))
      return {
        projects: ordered(
          projects.map((project) =>
            toRow(project, undefined, stamp(project), undefined, displayOf(project), project.override),
          ),
        ),
        at,
        splash,
        ...(clone ? { clone } : {}),
        ...(nightly ? { nightly } : {}),
      }
    const here: Measurements = {
      working: workingNow(ctx),
      openQuestions: await countOpenQuestions(ctx),
      at: new Date().toISOString(),
    }
    // This host's own restart is the `update` extension's answer about this process, exactly as another
    // host's is that host's answer: the row carries it and nothing else does.
    const lines = await Promise.all(
      projects.map(async (project): Promise<Project> => {
        const display = displayOf(project)
        const custom = project.override
        // This window's project: the measurements are this host's, with no trip at all.
        if (project.current) return toRow(project, here, stamp(project), clone?.restart, display, custom)
        // Stopped: there is no one to ask, and the screen shows the command in place of the measurement.
        if (!project.running)
          return toRow(project, undefined, stamp(project), undefined, display, custom)
        const origin = hostOrigin(project.running.url)
        if (!origin) return toRow(project, undefined, stamp(project), undefined, display, custom)
        try {
          const answer = await ask(origin, ctx.signal)
          return toRow(
            project,
            { ...answer, at: new Date().toISOString() },
            stamp(project),
            answer.restart,
            display,
            custom,
          )
        } catch (error) {
          return toRow(
            project,
            {
              working: null,
              openQuestions: null,
              reason: reason(error),
              at: new Date().toISOString(),
            },
            stamp(project),
            undefined,
            display,
            custom,
          )
        }
      }),
    )
    return {
      projects: ordered(lines),
      at,
      splash,
      ...(clone ? { clone } : {}),
      ...(nightly ? { nightly } : {}),
    }
  },

  /**
   * This project's rail was just opened: it stamps this host's home in this machine's
   * `~/.ultimate/projects-shown.json`, which is what orders the rail in every window — the project whose
   * rail was opened last is the first tile, so coming back to this one makes it the second: where you came
   * from. `web.solid.tsx` calls it once per page load, when the rail mounts.
   *
   * It is not a user action: loading a page is not a gesture, and the only thing it writes is the order of
   * the tiles. The write goes through a temporary and a `rename`, and the file keeps the `SHOWN_CAP` newest
   * homes so it does not grow for ever. What cannot be read is treated as empty — this file is a hint, not
   * a document, and a crooked one is not worth an error in the middle of a page load.
   */
  async shown(_args: JsonValue, ctx: Context): Promise<Shown> {
    const path = shownFile(userHome())
    const shownAt = await serialised(ctx, path, async () => {
      const at = Date.now()
      await writeHint(path, stamped(await readShown(), ctx.host.home, at))
      return at
    })
    return { shownAt }
  },

  /**
   * Turns the splash animation on or off in **this machine's** settings
   * (`<user home>/.ultimate/settings.json`): `splash` enters `extensions.disable` (turning off) or leaves
   * it (turning on), and every other key of the file stays as it is — this extension's `projects.hidden`
   * and `projects.labels` included, `modelFamilies` or whatever else there is. A project's own settings is
   * never touched: a project can say the opposite on top, and that is its decision. Three actions write this
   * file: this one, `forget` and `rename` (see the header of this file).
   *
   * What could not be preserved is refused **without writing**: invalid JSON, a file that is not an object,
   * an `extensions` that is not an object, a `disable` that is not a list of names — the core would reject
   * the whole file, and the user would lose the other keys. The write is through a temporary and a
   * `rename`, keeps the file's mode, and is serialised with the other writers of that path: two
   * read-modify-write passes in the middle of each other would lose one of the two keys in silence.
   */
  async splash(args: JsonValue, ctx: Context): Promise<Splash> {
    const enabled = enabledArgument(args)
    const path = userSettings(userHome())
    await serialised(ctx, path, async () => {
      const parsed = await readSettings()
      if (parsed.problem)
        throw new Error(`Cannot change the splash: ${parsed.problem}. Nothing was written`)
      // With no file, the starting point is an empty object: turning it off creates the file, turning it on
      // creates nothing.
      const before = parsed.settings ?? {}
      let after: Record<string, unknown>
      try {
        after = adjustSplash(before, enabled)
      } catch (error) {
        throw new Error(`Cannot change the splash: ${path}: ${reason(error)}. Nothing was written`)
      }
      // `adjustSplash` returns the same object when nothing changes: nothing is rewritten for nothing.
      if (after !== before) await writeSettings(path, after)
    })
    return { splash: enabled }
  },

  /**
   * What was measured in a project now: the conversations working and the questions without an answer,
   * with the time — the tile's panel asks for this when it opens, and only it shows those numbers. A host
   * that does not answer returns `null` on both and the reason, never zero.
   */
  async measure(args: JsonValue, ctx: Context): Promise<Measurement> {
    const project = await findProject(ctx, targetArgument(args))
    // This window's project: the measurements are this host's, with no trip at all.
    if (project.current)
      return {
        working: workingNow(ctx),
        openQuestions: await countOpenQuestions(ctx),
        at: new Date().toISOString(),
      }
    if (!project.running)
      return {
        working: null,
        openQuestions: null,
        reason: 'the host is stopped',
        at: new Date().toISOString(),
      }
    const origin = hostOrigin(project.running.url)
    if (!origin)
      return {
        working: null,
        openQuestions: null,
        reason: REFUSED_LOCK,
        at: new Date().toISOString(),
      }
    try {
      // The time is the one the answer came at: a host that took 3 s must not be reported as measured 3 s
      // ago.
      return { ...(await ask(origin, ctx.signal)), at: new Date().toISOString() }
    } catch (error) {
      return {
        working: null,
        openQuestions: null,
        reason: reason(error),
        at: new Date().toISOString(),
      }
    }
  },

  /**
   * This host only: how many of its conversations are working now and how many questions wait for an
   * answer — and, for the button at the foot of every rail of this machine, the build and generation of this
   * process and whether the clone has moved past it. It is what another host of the machine asks to measure a
   * tile and to know which hosts need a restart; it never leaves here to ask anyone else.
   */
  async state(_args: JsonValue, ctx: Context): Promise<State> {
    return localState(ctx)
  },

  /**
   * The line of the night was read and put away: the record of that night keeps the time, and the rail stops
   * drawing the item — one line, once. Not a user action: putting away a note is not a change to the machine,
   * and the record is only written again by it.
   */
  async seen(_args: JsonValue, _ctx: Context): Promise<Seen> {
    const record = await latestNightly()
    if (record)
      await writeJsonAtomic(nightlyFile(userHome(), record.day), {
        ...record,
        seenAt: new Date().toISOString(),
      })
    return { seen: true }
  },

  /**
   * The button at the foot of the rail — **update and restart the machine** — and only a person's click. In
   * this order:
   *
   * 1. The pull, once, through `update`'s own action (`host.invoke`): this extension never touches git,
   *    pnpm or the clone's lock, and it never brings an update of its own. It is asked only when there is
   *    something to bring in or an install is owed (`pullOwed`); a **refusal** is handed back whole. The one
   *    refusal the click survives is a **diverged clone** (`afterRefusal`): it is clean and committed, the
   *    fast-forward is all it lacks, and the restart loads the code already on disk. Every other refusal
   *    stops everything — nothing is restarted onto a clone that is half-way through something.
   * 2. Every host of the machine asked what only it knows: does the clone run past this process?
   * 3. Those that said yes are restarted **one at a time**, in the rail's order, this window's own last and
   *    never here: the process answering this call cannot swap itself, so the answer carries `restartSelf`
   *    and `web.solid.tsx` asks the SDK's `restart()` — the core does that swap, with its own rollback.
   *
   * Every attempt is stamped per home+build in `~/.ultimate/projects-restarts.json` **before** the first
   * restart, and the same pair is left alone for ten minutes: a host that came back still old for another
   * reason turns up again later instead of looping now.
   *
   * Everything here runs on this action's **own** deadlines, never on the caller's signal: the pull can change
   * the extension bundle and so reload the window that clicked, and a window that reloads mid-way must not
   * leave half the machine restarted.
   */
  async update(_args: JsonValue, ctx: Context): Promise<UpdateReport> {
    return updateAndRestart(ctx)
  },

  /**
   * Brings a stopped project's host up, on the port the host itself takes (see `bringUp`); a host that
   * already runs is not touched — the row comes back as it is, and the tile's panel says on which port it
   * is.
   */
  async start(args: JsonValue, ctx: Context): Promise<Project> {
    const project = await findProject(ctx, targetArgument(args))
    // The guard is the live pid: a dead pid's lock is a stopped project, and it is the `undefined` here.
    if (project.running) return toRow(project)
    if (project.current) throw new Error(`${project.name} runs this window`)
    return bringUp(ctx, project, { log: join(project.home, LOG) })
  },

  /**
   * Creates a project from a folder: it expands `~`, demands a real directory, and brings its host up as
   * `start` does. A folder that is already a project of the list is selected — and, if it is stopped,
   * brought up — instead of a second host for the same root. That project's first run, the onboarding and
   * its trust decision happen in its window: this extension decides nothing for it. The new project's home
   * is born with the host, not here.
   */
  async create(args: JsonValue, ctx: Context): Promise<CreateResult> {
    // `~` is the home of whoever is using this Ultimate — in an isolated instance its private copy, not
    // the system's.
    const absolute = absolutePath(pathArgument(args), userHome())
    if (!absolute) throw new Error('Enter a full path, such as ~/src/my-project')
    const root = await realpath(absolute).catch(() => undefined)
    if (!root) throw new Error(`No such folder: ${absolute}`)
    const info = await stat(root).catch(() => undefined)
    if (!info?.isDirectory()) throw new Error(`Not a folder: ${root}`)
    const projects = uniqueByRoot(await ctx.host.projects())
    const existing = projects.find((project) => project.root === root)
    if (existing) {
      // Asking for that folder again is asking for the project: one hidden from the rail comes back, and
      // the answer says so. It is the only case in which this extension takes a home out of the list.
      const parsed = await readSettings()
      const hidden = isHidden(existing.home, hiddenHomes(parsed.settings), userHome())
      // What would be refused after the host came up is refused before it: a file that cannot be rewritten
      // whole is not worth a running host.
      if (hidden) {
        const problem = unhideProblem(parsed, existing.home)
        if (problem)
          throw new Error(`Cannot show ${existing.name} again: ${problem}. Nothing was written`)
      }
      const origin = existing.running ? hostOrigin(existing.running.url) : undefined
      const project =
        (existing.running && origin) || existing.current
          ? toRow(existing)
          : await bringUp(ctx, existing, { log: join(existing.home, LOG) })
      if (hidden) await showAgain(ctx, existing.home)
      return { created: false, project, ...(hidden ? { unhidden: true } : {}) }
    }
    // New folder: the home is born with the host, so the log stays in a temporary directory until it
    // answers. Actions address projects by `home`, so two folders with the same basename coexist cleanly.
    const temp = await mkdtemp(join(tmpdir(), 'ultimate-projects-'))
    try {
      const project: HostProject = {
        name: basename(root),
        root,
        home: projectHome(root, userHome()),
        current: false,
      }
      const brought = await bringUp(ctx, project, { log: join(temp, LOG), newFolder: true })
      const registered = (await ctx.host.projects()).find((item) => item.home === project.home)
      return {
        created: true,
        project: registered
          ? toRow({ ...registered, ...(brought.running ? { running: brought.running } : {}) })
          : brought,
      }
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  },

  /**
   * Brings a project's host down: only the pid of that project's lock, checking that the lock is gone. A
   * host this extension did not bring up asks for confirmation — the action returns `needsConfirm`
   * and nothing is touched until the same action arrives with `confirm: true`.
   */
  async stop(args: JsonValue, ctx: Context): Promise<StopResult> {
    const confirm =
      args && typeof args === 'object' && !Array.isArray(args)
        ? (args as { confirm?: unknown }).confirm === true
        : false
    const project = await findProject(ctx, targetArgument(args))
    if (project.current)
      throw new Error(`${project.name} runs this window: stop it from another window`)
    const decision = stopDecision(project.running, await remembered(project.home), confirm)
    if (decision.action === 'confirm') {
      const url = project.running ? hostOrigin(project.running.url) : undefined
      return { stopped: false, needsConfirm: true, pid: decision.pid, ...(url ? { url } : {}) }
    }
    if (decision.action === 'stop') {
      await shutDown(project.home, decision.pid)
      await forgetRecord(project.home, decision.pid)
    }
    return { stopped: true, project: toRow(await findProject(ctx, { home: project.home })) }
  },

  /**
   * Hides a project from the rail: its home enters `projects.hidden` of **this machine's** settings
   * (`<user home>/.ultimate/settings.json`), and `list` stops returning it — which is all the rail needs.
   * **Nothing is deleted**: the home stays where it is, with the project's conversations, and taking the
   * home out of that list is the way back (README).
   *
   * This window's project is refused: what serves the screen does not make itself disappear. So is a host
   * that is up (stop it first — a living host is not lost behind a hidden tile) and a target this machine
   * has no project for (`findProject`). As `splash`, it reads the file now, keeps every other key and
   * refuses, without writing, what it cannot rewrite whole — invalid JSON, a `projects` that is not an
   * object, a `hidden` that is not a list.
   */
  async forget(args: JsonValue, ctx: Context): Promise<ForgetResult> {
    const project = await findProject(ctx, targetArgument(args))
    if (project.current)
      throw new Error(
        `${project.name} runs this window: a window does not hide the project that serves it`,
      )
    if (project.running)
      throw new Error(`${project.name} is running: stop it before hiding it from the rail`)
    const path = userSettings(userHome())
    await serialised(ctx, path, async () => {
      const parsed = await readSettings()
      if (parsed.problem)
        throw new Error(`Cannot forget ${project.name}: ${parsed.problem}. Nothing was written`)
      const before = parsed.settings ?? {}
      let after: Record<string, unknown>
      try {
        after = adjustHidden(before, project.home, true, userHome())
      } catch (error) {
        throw new Error(
          `Cannot forget ${project.name}: ${path}: ${reason(error)}. Nothing was written`,
        )
      }
      // `adjustHidden` returns the same object when the home is already hidden: nothing is rewritten for
      // nothing, and forgetting twice keeps a single entry.
      if (after !== before) await writeSettings(path, after)
    })
    return { hidden: true, project: toRow(project) }
  },

  /**
   * Sets or clears a project's display override (`name` and/or `initials`) in `projects.labels` of
   * `<user home>/.ultimate/settings.json`. Keyed by `home`, preserving every other key and refusing
   * malformed settings without writing. Passing empty `name` and `initials` removes the override.
   */
  async rename(args: JsonValue, ctx: Context): Promise<RenameResult> {
    const project = await findProject(ctx, { home: homeArgument(args) })
    const override = parseOverrideInput(args)
    const path = userSettings(userHome())
    let saved: Record<string, unknown> = {}
    await serialised(ctx, path, async () => {
      const parsed = await readSettings()
      if (parsed.problem)
        throw new Error(`Cannot rename ${project.name}: ${parsed.problem}. Nothing was written`)
      const before = parsed.settings ?? {}
      let after: Record<string, unknown>
      try {
        after = adjustLabels(before, project.home, override, userHome())
      } catch (error) {
        throw new Error(
          `Cannot rename ${project.name}: ${path}: ${reason(error)}. Nothing was written`,
        )
      }
      if (after !== before) await writeSettings(path, after)
      saved = after
    })
    const visible = withOverrides(
      withoutHidden(
        uniqueByRoot((await ctx.host.projects()).filter((item) => item.root)),
        hiddenHomes(saved),
        userHome(),
      ),
      saved,
    )
    const display = projectLabels(visible).get(projectKey(project))?.display
    return {
      project: toRow(project, undefined, undefined, undefined, display, override),
      ...(override ? { override } : {}),
    }
  },
}

/**
 * The actions only a click may take: stopping a host, creating one, hiding one from the rail, renaming a
 * tile's label, turning this machine's splash animation on or off, and updating the clone and restarting
 * the machine's hosts. An agent calling the extension cannot do them behind the screen — which is also what
 * makes the confirmation of `stop` mean something, since `confirm: true` from an agent is not a person
 * saying yes. The last of them is the one that must not happen behind the screen: restarting another window
 * **interrupts the turn running there** (it resumes from the checkpoint), and an agent cannot decide that.
 * `list`, `measure`, `state` and `start` stay open: the rail, the phone and another project's window read
 * them, and a host that is down is brought up by whoever needs it.
 */
export const userActions = ['stop', 'create', 'splash', 'forget', 'rename', 'update']

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * The game tables the importer reads, as published by the community
 * repository BitCraftToolBox/BitCraft_GameData (branch cereal/cs, static/).
 */
export const GAME_TABLES = [
  'item_desc',
  'cargo_desc',
  'item_list_desc',
  'crafting_recipe_desc',
  'construction_recipe_desc',
  'building_desc',
  'building_type_desc',
  'skill_desc',
  'tool_type_desc',
  'claim_tech_desc',
  'extraction_recipe_desc',
  'enemy_desc',
  'traveler_task_desc',
  'traveler_task_knowledge_requirement_desc',
  'npc_desc',
  'traveler_trade_order_desc',
  // Farming: how a crop is planted, fertilized, watered, grows and is harvested
  'placeable_placement_desc',
  'placeable_interaction_desc',
  'placeable_growth_desc',
  // Resources born from others, for the map ("Onde encontrar")
  'resource_desc',
  'resource_growth_recipe_desc',
] as const

export type GameTable = (typeof GAME_TABLES)[number]

/** The game data is untyped JSON: the transform checks what it relies on */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RawRow = any

export interface SourceInfo {
  source: 'github' | 'local' | 'memory'
  commitSha: string | null
  date: Date | null
}

export interface GameDataSource {
  describe(): Promise<SourceInfo>
  read(table: GameTable): Promise<RawRow[]>
}

const REPOSITORY = 'BitCraftToolBox/BitCraft_GameData'
const BRANCH = 'cereal/cs'

/**
 * Downloads the tables from GitHub at one commit (the latest on the branch
 * when none is given), so every table comes from the same snapshot.
 */
export class GitHubSource implements GameDataSource {
  #commit?: string
  #resolved?: SourceInfo

  constructor(commit?: string) {
    this.#commit = commit
  }

  async describe(): Promise<SourceInfo> {
    if (this.#resolved) return this.#resolved

    const ref = encodeURIComponent(this.#commit ?? BRANCH)
    // Without a token GitHub allows 60 calls an hour per IP, shared by every
    // Actions runner on it: the workflow passes its own GITHUB_TOKEN
    const token = process.env.GITHUB_TOKEN
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/commits/${ref}`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'bitcraft-companion',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    })
    if (!response.ok) {
      const { message } = ((await response.json().catch(() => null)) ?? {}) as { message?: string }
      throw new Error(
        `GitHub respondeu ${response.status} ao buscar o commit ${decodeURIComponent(ref)}` +
          (message ? `: ${message}` : '')
      )
    }
    const body = (await response.json()) as { sha: string; commit: { committer: { date: string } } }

    this.#resolved = {
      source: 'github',
      commitSha: body.sha,
      date: new Date(body.commit.committer.date),
    }
    return this.#resolved
  }

  async read(table: GameTable): Promise<RawRow[]> {
    const { commitSha } = await this.describe()
    const url = `https://raw.githubusercontent.com/${REPOSITORY}/${commitSha}/static/${table}.json`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`GitHub respondeu ${response.status} ao baixar ${table}.json`)
    return (await response.json()) as RawRow[]
  }
}

/**
 * Reads the same JSON files from a local folder (a clone of the repository's
 * static/ folder).
 */
export class LocalSource implements GameDataSource {
  constructor(private dir: string) {}

  async describe(): Promise<SourceInfo> {
    return { source: 'local', commitSha: null, date: null }
  }

  async read(table: GameTable): Promise<RawRow[]> {
    return JSON.parse(await readFile(join(this.dir, `${table}.json`), 'utf8'))
  }
}

/**
 * Tables held in memory. Used by the tests to tweak a fixture between runs.
 */
export class MemorySource implements GameDataSource {
  constructor(
    public tables: Record<GameTable, RawRow[]>,
    /** As if it came from this commit of the game data */
    private commitSha: string | null = null
  ) {}

  async describe(): Promise<SourceInfo> {
    return { source: 'memory', commitSha: this.commitSha, date: null }
  }

  async read(table: GameTable): Promise<RawRow[]> {
    return this.tables[table]
  }
}

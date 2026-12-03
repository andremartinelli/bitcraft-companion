# BitCraft Companion

Companion app for BitCraft Online 1.0, with open sign-up. It looks up recipes and items, calculates costs (calculator and plans) and tracks the inventory of each account's character and of the people in its plans, read from the public BitJita API. It runs for free on Vercel, with the database on Neon (Postgres).

- Approved design: `docs/design/2026-11-24-vercel.md`. The old AdonisJS app's design docs exist only in git history.
- Reference prototype (look and behavior): `docs/reference/bitcraft-receitas.html`.
- **History:** the old AdonisJS app was ported and removed from the repository in the merge to `main` (2026-11-24). To look at it, check the git history before that merge (the `legacy/` folder on branch `claude/fork-vercel-e03995`, or `main` up to commit `c4a56b3`).
- **Language:** code, comments, documentation, commits and PRs are in English. The app's interface is in Portuguese (pt-BR) and stays that way; so do messages only the owner reads (CLI script errors, Telegram or merge-bot notices). `README.md` is English and `README.pt-BR.md` is Portuguese, each linking to the other.
- **Private notes:** the deploy and release steps (Vercel, Neon, GitHub secrets, previews, production data import) are not in this repository. They are in the owner's private notes, folder `projetos/bitcraft-companion`.

## Claude Code cloud sessions

Development runs in Claude Code cloud sessions (claude.ai/code), in an environment for this repository only.

- **When the session opens,** the SessionStart hook (`.claude/settings.json` → `scripts/workspace/session-start.sh`) first checks the branch. A session opened on a branch that the environment cache already holds may start at the cache's commit instead of the last push. If the tree is clean and the branch is only behind GitHub, the hook fast-forwards it (`git merge --ff-only`) and says so in the summary. If the branch has changes or has diverged, the hook only warns. Then it runs `scripts/workspace/cloud-start.sh`:
  - starts Docker and a Postgres 17 on `127.0.0.1:54320`, with the databases `bitcraft_dev` (the app) and `bitcraft_test` (integration tests);
  - runs `npm ci` if `package-lock.json` changed, generates the Prisma client and applies the branch's migrations to both databases.

  The last line of the log (`.workspace/cloud-start.log`) is the summary. If the hook warns that it failed, read the log before running the app or the tests.
- **The environment cache** is built by `scripts/workspace/cloud-setup.sh`: Node and Postgres in the CI versions, a `.env` with local values only, dependencies, migrations, game data in `bitcraft_dev` and the `db:seed` user. The cache keeps files, not processes; that is why the hook starts everything again in each session.
- **Node:** the cloud image only ships a few Node versions in `/opt/nodeNN`. When the CI's version is not among them, the recipe downloads it from `nodejs.org` (checked against `SHASUMS256.txt`) into `/opt/nodeNN`. If the download fails, it uses the newest one in the image and says so in the summary.
- **Sessions with several repositories do not run hooks.** Run `bash scripts/workspace/cloud-start.sh` by hand before the app or the integration tests.
- **Dev login:** `dev@example.com` / `dev-password-local` (`prisma/seed.ts`).
- **Nothing from the cloud reaches production.** The `.env` points only to the local Postgres, and the scripts refuse any other URL. There are no production secrets in the cloud: releases (deploy and migrations on Neon) and the game data import on Neon run through GitHub Actions workflows: the release by the repository owner, the import by every release, by a daily schedule and by hand.
- **Network:** tests use fixtures and need no network.
  - The session's GitHub proxy only lets `api.github.com` read the repositories attached to the session. The normal import asks that API for the BitCraft_GameData commit and gets a 403. So the recipe downloads the same tables from the branch tip through `raw.githubusercontent.com` and imports from the folder (`--path`).
  - The dev app's inventory reads `bitjita.com`, which must be allowed in the environment's network. Without it, pages open but the sync fails.
- **Next docs:** the installed version ships its documentation in `node_modules/next/dist/docs/`. Look there instead of trusting memory. `agentRules: false` in `next.config.ts` stops `next dev` from generating an `AGENTS.md` with that same notice on every run.
- **Pull requests:** work on a branch and open the PR; merging and releases are the repository owner's. CI (`.github/workflows/ci.yml`) runs typecheck, lint and tests on every PR. Merging goes through GitHub auto-merge (below).

## Merging PRs

`main` has a GitHub ruleset ("Main protection"): only commits with green CI ("Tests") on a branch up to date with `main` get in, and nobody can force-push or delete `main`. The merge is a squash, through GitHub auto-merge. Merging to `main` publishes nothing: production only changes with a release.

- **When the owner says to merge a PR,** turn on auto-merge. GitHub then squash-merges (the only method enabled in the repository) once CI passes. Never turn on auto-merge or merge without that request.
  - In the cloud the proxy refuses GitHub's GraphQL, and `gh pr merge --auto` uses GraphQL. Use the cloud REST route: `gh api -X PUT repos/andremartinelli/bitcraft-companion/pulls/<n>/ccr/auto_merge -f merge_method=squash`. Without `merge_method` it asks for a merge commit and GitHub refuses. Outside the cloud: `gh pr merge <n> --auto --squash`.
  - A PR that is already up to date with green CI does not accept auto-merge: merge it directly, `gh api -X PUT repos/andremartinelli/bitcraft-companion/pulls/<n>/merge -f merge_method=squash`.
  - `.claude/settings.json` sets "ask" on the commands and GitHub MCP tools that merge or turn on auto-merge. In a cloud session with more than one repository that file does not apply: there, the owner's request in the chat is the only approval.
  - In the cloud `gh` writes even when `gh auth status` says the token is invalid: the session proxy adds the credential.
- **PR behind `main`** (another PR went in first): auto-merge waits. Update it with `gh api -X PUT repos/andremartinelli/bitcraft-companion/pulls/<n>/update-branch` (`gh pr update-branch` uses GraphQL; or the PR's "Update branch" button); CI runs again and the merge happens when it passes.
- Do not wait for CI: say that auto-merge is on and that the result shows on the PR. With red CI the merge does not happen. To cancel: `gh api -X DELETE repos/andremartinelli/bitcraft-companion/pulls/<n>/ccr/auto_merge`.
- A new commit from someone without write access (a fork) turns auto-merge off: the owner turns it on again after reviewing.

## Code graph (graphify)

[graphify](https://github.com/safishamsi/graphify) builds a code graph in `graphify-out/` (outside git): who calls whom and which files change together.

- **In the cloud,** `cloud-start.sh` installs the version pinned in `scripts/workspace/lib.sh` (`GRAPHIFY_VERSION`) and rebuilds the branch's graph every session, from the syntax tree only: no AI, about 4 s. Outside the cloud: `uv tool install graphifyy==<version>` and `graphify update .`.
- **Before the first grep or file read** on a question about the code:
  - run `graphify query "<question>"`;
  - for the link between two things, `graphify path "<A>" "<B>"`;
  - for a concept, `graphify explain "<X>"`.
  Read only the lines the graph pointed to, and repeat this rule in the request of every subagent that explores the code. The `PreToolUse` hooks in `.claude/settings.json` remind of this (`scripts/workspace/graphify-hook.sh`, which does nothing where graphify is not installed).
- `graphify-out/GRAPH_REPORT.md` only for an architecture overview.
- **After changing code,** run `graphify update .`.
- Each session's graph does not read the `.md` files with AI. `/graphify .` does the full read with subagents and spends the plan: only when the owner asks.
- **Changing versions:** read the new one's changelog and hooks, change `GRAPHIFY_VERSION` and prove it in a fresh session.

## Stack

Next.js 16 (App Router, Turbopack) with TypeScript, Prisma 7 on Postgres (`@prisma/adapter-pg`), Chakra UI 3, Zod for validation and Vitest for tests.

## Conventions (Rails → Next)

The project follows Rails conventions. When in doubt, do what Rails would do.

| Rails | Here |
|---|---|
| RESTful `resources` | Folders in `src/app/(app)/` with resource URLs (`/plans`, `/plans/[id]`, `/recipes`, `/items/[id]`, `/game_player`). Mutations are server actions, one `actions.ts` per resource, with Rails-style action names (`createPlan`, `updatePlan`, `destroyPlan`). Route handlers (`src/app/api/`) only for what is not a form action: search-as-you-type, the cron and the BitJita sync. Next runs one tab's actions one at a time, so an action that takes several seconds holds the others and the page looks frozen. |
| Thin controllers | Pages (server components) and actions only read the input, validate, call, and render or redirect. Rules live in `src/models/` or `src/services/`. |
| Service objects / POROs | `src/services/<area>/<name>.ts`, one class or module per use case. |
| Models | Prisma has no classes: each table's queries and rules live in `src/models/<model>.ts`. Game data queries always filter out removed rows with `active` (`removedAt: null`). |
| Strong params + validations | Zod in `src/validators/<resource>.ts`, one schema per resource and action. Invalid input becomes a message in Portuguese (it is shown in the UI), never a 500 error. |
| Migrations | `prisma migrate`. Never edit a migration that was already applied; create a new one. A pushed branch counts: its Vercel preview applies the migrations to its own Neon branch at once, and a migration changed after that fails there (P3009) on every later deploy. SQL that Prisma cannot express (such as a partial index) goes in the migration itself, with a comment. |
| `db/seeds.rb` | Seeders for dev and test only. Game data comes from `npm run game-data:import`. |
| Rake tasks | Scripts in `scripts/`, run with `tsx` through `npm run`. |
| Partials and layouts | App Router layouts and React components with Chakra in `src/components/<area>/`. A client component (`'use client'`) only where there is interaction or Chakra; the page fetches the data and passes plain data. |
| Model and request specs | Vitest: `tests/unit/` without a database and `tests/integration/` with the test Postgres (wiped on each test), with fixtures in `tests/fixtures/`. Test the services and models that the actions call. |
| Names | Tables plural in snake_case (`@@map`), models singular in PascalCase, fields in camelCase (`@map` to snake_case), files in snake_case. Code in English, interface in Portuguese (pt-BR). Item names stay as they come from the game, in English. |

**Login (the app is public on the internet):**

- `src/proxy.ts` sends anyone without a session to `/login`, and answers 401 on `/api` routes. It is only the first barrier.
- **Every page, action and route handler checks again:**
  - pages and actions use `requireUser()`;
  - route handlers use `userFromRequest(request)`;
  - both are in `src/lib/session.ts`.
- Only `/login`, `/signup` and `/api/cron/*` are open. The cron has its own key, `CRON_SECRET`.
- Sign-up at `/signup` is open, with a password of at least 8 characters and at most 5 new accounts per IP per day (`src/services/auth/signup.ts`). The "Nick do seu personagem" field is optional: when filled in, the app checks it on BitJita after the per-IP limit and before creating the account; if BitJita does not find the nick or is down, the account is not created and the form says why. Each attempt with a failing nick counts toward the per-IP limit like an account (`signup_nick_failures`, decided 2026-11-25), so made-up nicks cannot query BitJita without limit. `npm run users:create` still exists.
- Passwords use scrypt (`src/services/auth/password.ts`). After 10 wrong attempts in a row, the e-mail is locked for 15 minutes.

**Accounts (decided 2026-11-24):**

- **Plans:** each plan belongs to whoever created it (`created_by_id`). The owner shares it with their groups: whoever receives it sees and edits it, only the owner deletes it. Every plan query goes through `findPlanFor`, `canEditPlan` or `listPlans(userId)`.
- **Groups (decided 2026-11-25, `src/models/group.ts`):**
  - each account creates up to 5 groups and can be in as many groups of other accounts as it wants; each group has up to 50 people, counting pending invites;
  - only the creator invites and removes people. The invite is a link (`/invites/[token]`) that the owner copies and sends; whoever opens it accepts or declines, and login and sign-up return to it (`next`). The app neither sends nor confirms e-mail: so the invite only shows on the Account page (`/account`) of an account that already had that e-mail when invited, and registering the invited e-mail later grants nothing;
  - on a plan, the "Compartilhar com o grupo" menu has, per group, "Todos do grupo" (`plan_group_shares`, also applies to whoever joins later) and people one by one (`plan_shares`, only with people in a group with the owner);
  - "share with the group automatically" is per account and group (`group_members.auto_share_plans`): a new plan is born with "Todos do grupo";
  - whoever leaves or is removed from a group stops seeing the group's plans, and the group stops seeing theirs. One-to-one sharing between two people only ends when they have no group in common. E-mail shares from before groups remain, and the owner removes them on the plan.
- **Character (decided 2026-11-25, `src/models/game_player.ts`):** each account has one, its own (`users.game_player_id`, "Meu personagem" page at `/game_player`). A character exists once and is read once, even if two accounts say it is theirs. With no account left, it is deleted.
  - An account without a character sees a ⚠️ notice in the menu's Inventory tab and in the inventory row of the calculator and the plan, with a link to Meu personagem (`NoCharacterNotice`).
  - Before, each account followed up to 5 (`user_game_players`). Whoever followed 1 left the migration with it; whoever followed 2 or more and did not choose types the nick, guided by the notice (decided 2026-11-25). That table, the `plans.use_inventory` column and the characters with no account were removed in the `legacy_player_cleanup` migration (issue #17).
- **Inventory (decided 2026-11-25, `src/services/inventory/scope.ts`):** always on; the typed "already have" wins.
  - outside a plan (quick calculator, Inventory page, an item's "Você tem"): only the account's character;
  - in a plan: my character and the plan's people's characters (the owner and whoever received it, one by one or "Todos do grupo"), each character once;
  - in a plan, the "Inventários" menu (`src/components/inventory/inventory_menu.tsx`) lists those characters (mine too) and the counted claims, and each person leaves some out for themselves, per plan (`plan_user_settings.excluded_game_player_ids` and `excluded_claim_ids`); it does not change what others see. It replaced "Usar apenas meu inventário" (decided 2026-11-26): the `inventory_choices` migration turned that on into the other people's characters and the claims only they count left out.
- **Claim chests (decided 2026-11-26, `src/models/counted_claim.ts`):** off by default. On "Meu personagem", each account ticks the claims of its character whose chests count (`counted_claims`); the server refuses any other claim, and any claim where the character has no inventory permission (BitJita's `memberPermissions`, or owner, co-owner or officer; stored as `inventory` in `game_players.claims`). Without it, the claim can't be ticked and its chests never count.
  - a counted claim comes along with its account's character: outside a plan only mine; in a plan also the plan's people's, each claim once;
  - in a plan, the "Inventários" menu lists those claims next to the characters, and each person leaves some out for themselves (`plan_user_settings.excluded_claim_ids`);
  - the sync reads only counted claims, and a claim stops counting when the character leaves it. Chests of a claim nobody counts leave the database;
  - whole claims, not chest by chest: BitJita does not say which chests a member can open (issue #25). Instead, "Construções que contam" picks by kind of building, per account, for all its claims (`claim_building_choices`, `src/models/claim_building_choice.ts`; in a plan, the choice of whoever is looking). Default from the game data (`buildings.interact_permission`): "Claim" kinds (chests, cargo bins, stockpiles) count, "All" (barter stalls) don't, "Empire" (Hexite Reserve) never and isn't listed. A chest whose kind is unknown counts. Another page that needs the same choice calls `claimBuildingKinds`/`excludedBuildingIds` and passes `excludedBuildingIds` in `StockOwners`.
- **Tasks (decided 2026-11-26, `src/services/tasks/task_board.ts`, page `/tasks`):** the travelers' tasks (`traveler_task_desc`), not quests.
  - "Suas tasks agora": the character's current tasks, read from BitJita with the inventory (`/api/players/{id}/traveler-tasks`, stored in `game_player_tasks`);
  - "Podem aparecer": every task of the character's tier in each traveler's skill, up to its level. The tier is the one the character's quests unlocked, not its level's: each quest of a chain ("The Best Ingredients (I)" for Heimlich) asks for a level in the skill and rewards an "Unlock Tier N … Tasks" knowledge item (`task_tier_unlocks`, from `quest_chain_desc`); none → T1. The completed quests come from BitJita with the inventory (`/api/players/{id}/quests`, stored in `game_players.completed_quest_chain_ids`). Checked on 60 real characters (26/11/2026): no task above the unlocked tier, and the level's tier was too high for 54% of characters × travelers;
  - Hunting (Ramparte) has no tiers: each creature's tasks take its own quest, which the game data does not tie to the tasks, so its tier is the level's (20 → T2 ... 100 → T10, below 20 → T1), with a notice. The level comes from the skill's XP (`game_players.skills`, table in `src/services/tasks/skill_level.ts`, copied from BitJita);
  - "você tem" (decided 2026-11-26, `taskInventoryScope`): the "Inventários" menu at the top, the same as the plan's, saved per account (`task_inventory_settings`). By default my character and my counted claims, each can be left out; the characters of people of my groups (any group I am in) are listed unticked and count when ticked, only their character, not their claims; one who leaves my groups stops counting. The tasks are always my character's. The page's sync (`tasks: true`) reads my character, even when left out, and the ticked ones.
- **Recipes (decided 2026-11-25, `src/models/user_recipe_choice.ts`):**
  - in the Steps, an item with 2 or more recipes has "Trocar receita" (`src/components/calculator/recipe_picker.tsx`), recipes only; "Tratar como matéria-prima" stays in the Production tree;
  - choosing a recipe (in the Steps or the tree) changes the plan and saves it as the account's default (`user_recipe_choices`), also on a shared plan;
  - a new plan is born with its creator's defaults and then keeps its own choices: changing the default changes no plan. The quick calculator uses the defaults where the URL did not choose.
  - "Tier anterior" in the plan's list (decided 2026-11-30): marked, "já tenho" of the previous tier is all the list takes (2 Emarium Quill: 2 Pyrelite Quill), and it follows the quantity; only part of it shows the box half-marked (`previousTierNeed`, `previousTierMark` in `state_params.ts`);
  - without a choice, the app's default recipe (`defaultProducer`) follows how players normally make the item (decided 2026-11-27 with the owner, `src/services/calculator/recipe_preferences.ts`): never a recipe with a special input (Hexite Wood Fragment, Ancient Mortar, Uncharted Silk Cloth, Stone Diagrams: nothing crafts them and no gathering profession gathers them) when something else makes it; never a cooking "Experiment" or a "Trophy" fish; equipment (tools, weapons, armor, clothing) from the previous tier at the lowest rarity, since the rarity only changes the chance (and one craft counts as one piece of the lowest rarity, whatever comes out: the next tier has a recipe for each rarity; `rarityFloor` in `recipe_graph.ts`, decided 2026-11-30); Fish Oil from the lake fish of its tier; Amber Resin from splitting the trunk; Water Bucket from the Well; Sturdy Leather from the Sturdy Tanned Pelt (`STANDARD_INPUT`); a plant from its own seeds (below). New exceptions go in `STANDARD_INPUT`.
- **Farming seeds (decided 2026-11-30, `replantedSeed` in `src/services/calculator/recipe_graph.ts`):** a plant's harvest gives its seeds back, more than were planted (an Infused Wispweave Plant, husked, gives ≈ 1.6 Infused Wispweave Seeds). So the Steps show only the planting of each tier the plan uses ("[0/88 Infused Wispweave Seeds] + [0/88 Infused Fertilizer] + [88/88 Water Bucket] → [0/88 Infused Wispweave Plant]") and never make those seeds: no Upgrade chain down to T1, not in "Coletar" nor "Outras fontes" (node reason `replanted`).
  - by default a plant grows from its own seeds, not from 5 plants of the tier below or 3 wild seeds (`recipePenalty`); a recipe chosen for the plant or the seeds is followed;
  - the seed card's tooltip ("Semente") says what each plant gives back and how to get the first ones: the Upgrade from the tier below, or in T1 the planting of wild seeds;
  - seeds as an ingredient (a Chemical Catalyst takes 10) are made as before 2026-11-30: their plant then grows from wild seeds, since the harvested seeds go to the ingredient and don't come back.
- **Professions and Steps (decided 2026-11-27, `src/models/user_profession.ts`, `src/services/calculator/steps_view.ts`):**
  - "Minhas profissões" on `/account`: one checkbox per profession, per account (`user_professions`). The list comes from the data: skills with active crafting or gathering recipes, without `NOT_PROFESSIONS` (ANY, Construction, Taming, Sailing, Slayer, Hexite Gathering, Cooking); a skill marked before it left the list is ignored;
  - the Steps (plan and quick calculator) have "Por rodada | Por profissão". By profession, each profession has "Coletar" and "Fabricar" (collapsible; Farming's planting recipes, verb `Grow`, go to a "Plantar" box after "Fabricar"), each in round order; the gathering professions (`GATHERING_PROFESSIONS`: Fishing, Foraging, Hunting, Mining, Forestry) come first within mine and within the others; the buildings stay last. The view is remembered per plan in the browser (`steps-view:<storageKey>`), like "Concluídos" (`done-steps:<storageKey>`);
  - the account's professions come first. "Etapas de outras profissões": Mostrar, Colapsar (their boxes start closed) or Esconder (they leave, and a line says how many still to do). The default is per account (`users.other_steps`); in a plan, each person changes it only for themselves (`plan_user_settings.other_steps`, null = the account's default). The quick calculator uses the default;
  - "Qualquer profissão" and no recipe or other sources always show; an account with no profession marked filters nothing. Skills that are not professions (Construction, Taming, Sailing, Cooking...: outside the list) always show for everyone (decided 2026-11-27);
  - "Concluídos (N)": Mostrar, Colapsar (finished boxes start closed) or Esconder (finished lines and boxes leave), in both views; one selector, remembered per plan in the browser (decided 2026-11-27).
  - each craft line reads "inputs → output": "[300/456 Unfired Sturdy Brick] + [160/160 Sturdy Wood Log] → [0/160 Sturdy Brick] Trocar receita · Kiln T3"; the "Construir" lines too, with "1× Kiln" as the output. Every card of the Steps (gathering, inputs, outputs) says all they have / what it takes, even "900/600" (an item two steps take shows the same stock in both), and only what they have is colored (`haveTone`): under 60% red, up to 99% yellow, complete green; a complete card also gets a green border (`StepChip`). Nothing before the first card (no quantity column, no round badge) and no "espera ..." (decided 2026-11-29). A done line keeps only the output. Hovering or focusing a card shows its tooltip (`CardTip`, Chakra's tooltip, as wide as its longest line up to the screen's width; a line breaks only between two items): "Vai para", each route of the item to the plan's target or a building, one per line after a bullet, with each item's icon ("80 Basic Berry → 40 Basic Fertilizer → 40 Basic Starbulb Plant", "20 Basic Fertilizer → 1× Kiln"; the item alone is the part kept as a target: "→ alvo do plano"). Each place takes its share of what flows in, in proportion to what it asks for, and the stock takes its share too; the extra of whole crafts goes nowhere. The 8 largest, then "+ N outros caminhos"; none for an item only kept as a target (decided 2026-12-03, `routesOf` in `presenter.ts`, replacing one "480 para Sturdy Stripped Wood (Rodada 2)" line per place, shown only for two or more). And "Onde está": each character or claim and each of its places with its quantity, a chest by the nickname given in the game or else its kind ("Sturdy Large Chest"); no "Onde está" when no inventory has it or the quantity was typed (decided 2026-11-29). When a later round (or the plan's target) takes an input of a step as it is and what they have of it doesn't cover both, one line below the cards says how much to make: "⚠️ Faça só 480 Sturdy Stripped Wood" ("Construa só 1× Kiln" in "Construir"), what whole crafts give; where the input goes stays in its card's "Vai para". Uses in the same round don't count (decided 2026-11-30, replacing one "Transforme só ...: guarde ..." line per input).
- **Outras fontes (decided 2026-11-29, `src/services/calculator/presenter.ts`):** the raw materials no gathering gives are the first box of the Steps, in both views, out of "Rodada 1 · Coletar". Each line says where to buy it with Hex Coin, from the travelers' shops (`traveler_trade_order_desc` → `traveler_trades`, `traveler_trade_costs`; in the recipe graph as `purchases`): the offer paid in Hex Coin alone with the lowest price per unit, even one that asks for a skill level or a quest ("exige Cooking Nv 40", "exige missão"), bought whole (15 Aidunno take 2 purchases of 10). The box's header adds the Hex Coin to buy what is missing and the Hex Coin the plan's recipes and buildings ask for themselves: "Total: 650 Hex Coin (150 para comprar + 500 do plano)". A snapshot from before the prices loads without them, until the next import (every release imports).
- **Rarity calculator (decided 2026-12-03, design `docs/design/2026-12-03-rarity-calculator.md`, page `/rarity`, `src/services/rarity/`):** how much to make to get an equipment piece at a rarity, with a chance of 50, 75, 90, 95 or 99% (never 100%).
  - the ladder (the piece at each tier down to T1, each rarity's roll, Scrap yields and Recraft costs) is read with its own query (`src/models/rarity_ladder.ts`): the recipe graph folds the item lists' chances into yields;
  - a seeded Monte Carlo simulation (`simulate.ts`) plays two strategies, "Só no tier final" and "Degrau por degrau", both "keep the best piece below the rarity needed, scrap the rest, Recraft when the scrap pays, stop at the target". Over 1% of runs past 20,000 actions: "improvável demais";
  - each strategy shows what it is clearly better at, at the chosen chance (decided 2026-12-03 with the owner, `badgesOf` in `rarity_calculator.ts`): "Menos matéria-prima" (raw material units), "Menos Hex Coin" (to buy what is missing plus what the recipes ask for) "Menos esforço nos crafts" (Crafts, Recrafts and Scraps) and "Menos crafts no T<n>" (crafts at the target's tier, which take the scarcest materials and the highest skill level). A label needs a gap of at least 10% (`clearWinner`: smaller gaps are simulation noise), so a tie or a strategy too unlikely gets none. It replaced a single "(Mais eficiente)" by raw material units, which counts almost only the T1/T2 seeds and berries and ignores the actions;
  - batches are chance steps up to the chosen one, each with a joint chance (the share of runs within all its quantities, `batches.ts`). The scrap the account's character and counted claims have counts first;
  - "Criar plano" makes a normal plan with batch 1 (the Common piece of each tier and the solvents as targets, "já tenho" 0 for the pieces, never scrap) and its goal (`plan_rarity_goals`, one row per piece in `plan_rarity_pieces` with its starting scrap frozen); "Mais um lote" adds the next batch from the same simulation.
  - quick plans of rarity (decided 2026-12-03 with the owner): "…ou um plano rápido" on `/rarity` takes a set or the tools of a tier from "Planos rápidos" (`/rarity?set=tools&tier=3`). The chance is for all its pieces: each one gets chance^(1/pieces) (90% for 12 tools: 99.1% each, `batchesFor`). The scrap they have is split evenly between the pieces that take it. In the plan, each piece has "já saiu", and "Mais um lote" adds the next batch only to the pieces not done. Pieces with the same numbers are simulated once. For these sets a plan takes up to 60 targets (`MAX_TARGETS`, 30 before).
  - "Por degrau" (decided 2026-12-03 with the owner, `src/services/rarity/rung_view.ts`, computed on the server in `plans/[id]/page.tsx`): the default Steps view of a rarity plan, for both strategies.
    - The materials come first as "Preparar · Rodada N"; then one box per tier, "Degrau i · T<n> <Material>", each with its rule and "Neste plano: até N Recrafts (com <Solvent>) e M Scraps …".
    - Rung lines ignore "Etapas de outras profissões" (they are the plan's goal) and follow "Concluídos". A rung with no steps is hidden.
  - Chance in words (decided 2026-12-03 with the owner, `src/services/rarity/chance_text.ts`): one line per batch, on `/rarity` and in the plan, where the batch the plan is at ends with "← o plano está aqui". Each piece's chance is step^(1/n), with no decimals below 99%, one from 99% (two if one would round to 100%), never 100%. Example: "Depois do lote 1: 50% de chance de as 12 ferramentas saírem Raras. Cada ferramenta sozinha tem cerca de 94% (0,944¹² ≈ 50%)." The `/rarity` intro of a set adds the per-piece chance.
  - "Voltar um lote" (decided 2026-12-03 with the owner): goes back down to batch 1, driven by the `plan_rarity_batches` history (one row per "Mais um lote" with the item ids; the migration backfills it). Every piece in the latest row goes back one batch, a "já saiu" one too. The button carries the id of the latest row the page showed (`undoBatchId`), and the undo only runs while that row is still the latest: a stale page or a second tab, or a lost race, answers "Outro lote acabou de mudar neste plano." and changes nothing.
  - "Como funciona" (`src/components/rarity/rarity_explainer.tsx`), folded, on `/rarity` and in the plan; "Como fazer" is folded too. A new rarity plan's notes hold only the goal line ("Raridade: …, lote 2 de 3 (até 75%)."), which "Mais um lote" and "Voltar um lote" move; the goal panel doesn't repeat it (decided 2026-12-03 with the owner).
  - The simulation cache is module-level, 64 entries (`strategyReport`'s default memo), so the plan page does not simulate again after each change; the batch math runs once per distinct simulation in each call, and a summary reads each piece's ladder once (the ladders are not cached: about 0.35 s per render on a 12-piece plan).
- **Developer items (decided 2026-11-29, `isDeveloperItem` in `src/services/game_data/transform.ts`):** items only the game's developers get never show in the app: the import leaves out the "DEVELOPER ITEM" tag (Developer Axe, Master Tool...) and the deeds described as "you shouldn't have this" (Deed: Dev). One imported before gets `removed_at` on the next import. A new rule goes in `isDeveloperItem`.

Details that already cost time:

- **Chakra on the App Router:** Emotion's styles go to the `<head>` through `EmotionRegistry` (`src/components/ui/emotion_registry.tsx`); without it, hydration fails. The light and dark theme is a class on `<html>` set by a `beforeInteractive` script (`src/components/ui/color_mode.ts`), without `next-themes`. Light by default, whatever the system's theme, until the person picks dark with the button (decided 2026-12-03).
- **The Prisma client is generated** in `src/generated/prisma` (outside git) and imported from `@/generated/prisma/client.ts`. Use `db` from `src/lib/db.ts`, which only connects on first use.
- **Dates:** Vercel runs in UTC. Format with `src/lib/format.ts`, which uses the `America/Sao_Paulo` time zone.
- **Item icons:** the name comes from the game data (`items.icon_asset_name`) and the image from BitJita; only `src/lib/item_icon.ts` knows the address. Some icons do not exist there: `ItemIcon` hides them, including those that fail before hydration.
- **Random outputs:** the game data's `probability` in an item list is a weight (the game rolls between 0 and the sum: 299 and 1 are 299/300 and 1/300; a lone 0.9 always comes out). The import stores it as a chance from 0 to 1 (`toItemListRows`), so every reader uses it as is (fixed 2026-12-01: 1 "Tan Sturdy Cleaned Pelt" counted as 300 pelts).
- **Text search:** Postgres is case-sensitive in `LIKE`. Use `ILIKE` (or `mode: 'insensitive'`) with the escape of `%` and `_` (`namesMatch` and `containsWord` in `src/lib/search.ts`).
- **Inventory sync:** per character, by `last_attempt_at`, up to 15 at a time (`MAX_PLAYERS_PER_SYNC`), least recently attempted first. On demand (a page that shows the inventory calls `POST /api/inventory/sync` with `onlyIfStale`, which reads the page's characters not attempted in the last minute; on a plan, with `planId`, the plan's), by the button (the same route) and by a daily cron (`/api/cron/inventory-sync`, with `CRON_SECRET`: characters not read in the last hour). Never a timer. The lock between instances is the partial index `sync_runs_one_running`: a second `running` raises P2002.
- **`prisma dev`:** if the local database starts closing connections ("Server has closed the connection"), stop it and start it again (`npx prisma dev stop bitcraft-dev`, then `npm run db:dev`). The data stays on disk.

## Free plan limits (non-negotiable)

- **Neon:** the free plan caps compute hours, storage and transfer per month (exact numbers in the owner's private notes). When a limit is exceeded, the database is suspended until the next cycle and the app goes down. Therefore:
  - no timer, polling or frequent cron that wakes the database (it sleeps after 5 idle minutes);
  - the calculator's recipe graph comes compressed from `recipe_graph_snapshots`, not from the tables;
  - queries that do not need large columns use `select`.
- **Vercel Hobby:** no persistent disk, cron at most once a day and functions of up to 300 s. The game data import never runs on Vercel: in production it runs through GitHub Actions (decided 2026-11-29), always with the code of the latest release, never main's unreleased code: in every release (`release.yml`, job "Dados do jogo", since the import builds the recipe graph snapshot), once a day only when BitCraft_GameData has a new commit (`game-data-import.yml`, schedule, `--if-new`), and by hand from the same workflow. Their logs are public: each job that reaches Neon masks its address first.
- **Previews:** each Vercel preview has its own Neon branch and goes straight into a test account (`src/lib/preview.ts`, `scripts/preview_prepare.ts`). Only with `VERCEL_ENV=preview`: in production and dev, `/preview_session` returns 404. The preview account also gets a rarity plan of T4 tools (Épico, degrau por degrau, 90%); a failure becomes a warning (`src/services/preview/preview_account.ts`).
- **Deploy:** production only changes when a release is published on GitHub (`.github/workflows/release.yml`: tests, `prisma migrate deploy` on Neon and `vercel deploy --prod`). A push to `main` does not publish (`vercel.json`).

## Game rules (non-negotiable)

- No modifying the client, macros, gameplay automation or reading the game's memory.
- The game sync only reads public data and never calls reducers.
- **Never connect to the game servers (SpacetimeDB) with a player's token.** The connection counts as a new login and kicks that person's game session (tested 2026-11-21). Also never store a player token: sharing a token is "account sharing" and gets a ban.
- The inventory source is BitJita's public API (no token). An official source only with a Clockwork Labs Developer Program token. The old plan is in git history (`docs/design/2026-11-21-inventario.md`, before it was removed).

## Commands

```bash
npm run dev                  # development server at http://localhost:3100
npm test                     # all tests (unit and integration)
npm run test:unit            # only the ones without a database
npm run typecheck
npm run lint
npx prisma migrate dev       # creates and applies migrations on the dev database
npm run game-data:import     # imports game data into the dev database (latest BitCraft_GameData commit)
npm run users:create -- --email=you@example.com --name="Name"   # creates an account (the password is asked for)
npm run inventory:sync       # reads the inventories from BitJita now (same as the button)
npm run db:seed              # local only: the development user (see prisma/seed.ts)
```

**Outside the cloud (plan B):** without Docker, the local Postgres is `prisma dev`. Run `npm run db:dev` and `npm run db:test`, each in a terminal that stays open, with the URLs from `.env.example`. `prisma dev` only respects the `.env` ports when running in the foreground (`--detach` picks other ones).

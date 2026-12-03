# BitCraft Companion

**English** · [Português](README.pt-BR.md)

A companion app for BitCraft Online 1.0: look up recipes and items, calculate costs, keep plans, and see the inventory of your character and of the people in your plans. It runs for free on Vercel, with the database on Neon.

Stack: Next.js, Prisma, Postgres and Chakra UI. The project's conventions (Rails style) are in [CLAUDE.md](CLAUDE.md), and the design in [docs/design/2026-11-24-vercel.md](docs/design/2026-11-24-vercel.md). The app's interface is in Portuguese (pt-BR); code and documentation are in English.

Production changes with each release published on GitHub: the workflow runs the tests, the migrations on Neon and the deploy to Vercel. The deploy steps are kept outside this repository. This version replaced the AdonisJS app that ran on a PC; it stays in the git history, before the merge of 24/11/2026.

## Requirements

- Node.js 24 or newer
- Git

## Development in Claude Code cloud sessions

The project is developed in Claude Code cloud sessions (claude.ai/code). The environment runs `scripts/workspace/cloud-setup.sh` once (Node and Postgres in the CI versions, a `.env` with local values only, dependencies, migrations, game data and a development user), and each session starts Postgres on its own through the start hook (`scripts/workspace/cloud-start.sh`). Then just `npm test` or `npm run dev`. The details are in [CLAUDE.md](CLAUDE.md).

## Local setup (without the cloud)

```bash
npm install
cp .env.example .env          # and fill in SESSION_SECRET and CRON_SECRET
```

Local Postgres runs with `prisma dev`, without installing a service or Docker. Open two terminals and leave them open:

```bash
npm run db:dev                # dev database, port 51214
npm run db:test               # test database, port 51224
```

Then, in another terminal:

```bash
npx prisma migrate dev        # creates the tables in the dev database
npx prisma migrate deploy     # and in the test one, with DATABASE_URL_UNPOOLED pointing to port 51224
npm run game-data:import      # game data (about 15 s); run it again on every patch
npm run dev                   # http://localhost:3100
```

`game-data:import` downloads the data from the community repository [BitCraftToolBox/BitCraft_GameData](https://github.com/BitCraftToolBox/BitCraft_GameData) and writes it to the `DATABASE_URL_UNPOOLED` database. In production it runs through GitHub Actions, against Neon, and never on Vercel: in every release, once a day when the game data has a new commit, and by hand from the "Importar dados do jogo" workflow (see `.github/workflows/game-data-import.yml`):
- what is new comes in;
- what left the game is marked as removed (nothing is deleted);
- renamed items show up in the summary.

Options: `-- --commit=<sha>` imports a specific commit, `-- --path=<folder>` reads the JSONs from a local folder, and `-- --if-new` imports only a commit newer than the latest import.

## Accounts

The app is public on the internet and **always asks for a login**. Anyone can create an account at `/signup`, with a password of at least 8 characters. To stay within the free plans, each IP creates at most 5 accounts a day. The character's nick is optional on sign-up: when given, the app checks it on BitJita before creating the account, and the account starts with that character. If BitJita does not find the nick or is down, the account is not created and the form says why; the field can be cleared to go on. Each failed nick attempt counts toward the limit of 5 per IP per day, like an account. An account can also be created from the command line:

```bash
npm run users:create -- --email=you@example.com --name="Your name"
```

For development, `npm run db:seed` creates a test user. Its e-mail and password are in `prisma/seed.ts`, and the seed refuses to run outside a local database.

After 10 wrong passwords in a row for the same e-mail, it is locked for 15 minutes, even with the right password. A session lasts 30 days, and "Sair" ends it in that browser.

Each account has its own plans. For shared plans, an account creates a group in **Conta** and sends the invite link to the others. A plan's owner shares it with the whole group ("Todos do grupo") or with people of the group one by one: whoever receives it sees and edits it, and only the owner deletes it.

In **Conta**, "Minhas profissões" marks the professions the account does. The Steps of the plans and the calculator, by round or by profession ("Por rodada | Por profissão", remembered per plan in the browser), put those professions first; by profession, the gathering professions (Fishing, Foraging, Hunting, Mining, Forestry) come next, and each profession splits into "Coletar" and "Fabricar", both collapsible (Farming also has "Plantar", after "Fabricar"). The steps of the other professions can be shown, collapsed or hidden: the account's default, which each person can change for themselves in each plan. Hidden steps leave a line saying how many are still to do. "Any profession", items without a recipe and skills that are not professions (Construction, Taming, Sailing, Cooking) always show, and an account with no profession marked hides nothing. "Concluídos" shows, collapses (finished boxes start closed) or hides the finished steps, remembered per plan in the browser. Each craft reads "inputs → output", with the item cards; every card says what they have / what it takes, what they have in red under 60%, yellow up to 99% and green when complete. Hovering a card says where the item goes, when more than one step takes it, and where it is (each character or claim and each chest by its name). When a later round needs an input of a step as it is and the stock does not cover both, the step says how much to make: "Faça só 480 Sturdy Stripped Wood". Above the Steps, "Outras fontes" lists what no gathering gives, with the cheapest traveler that sells it for Hex Coin and the total in Hex Coin: buying what is missing plus the Hex Coin the plan asks for itself.

## Inventory

Inventories come from the public [BitJita](https://bitjita.com) API, without any player token. Each account has one character, given on sign-up or in **Meu personagem** (`/game_player`); the nick is checked on BitJita before it is saved. A character of two accounts is read only once. An account without a character sees a ⚠️ warning on the Inventário tab and in the calculator, with a link to Meu personagem. The inventory page, the quick calculator and each item's "Você tem" use the account's character. A plan also uses the characters of the plan's people (its owner and whoever received it), each once; the plan's **Inventários** menu lets you leave any character (yours too) or claim out, for yourself only. The typed "já tenho" wins over the inventory.

Claim chests count only when you tick the claim on **Meu personagem** (off by default, and only where your character has inventory permission; whole claims, since BitJita does not say which chests a member can open). Below, **Construções que contam** picks which kinds of building count, for all your claims: chests, cargo bins and stockpiles start ticked, barter stalls don't, and the empire's Hexite Reserve never counts. A ticked claim comes along with your character: in a plan, the claims ticked by the plan's people count too, each once, and the plan's **Inventários** menu lets each person leave some out for themselves. The sync reads only ticked claims.

The app reads BitJita in three ways, and never on a timer (the Neon database sleeps when nobody uses the app):

- **When a page that shows the inventory opens** (the inventory, the calculator and the plans): the page's characters not read in the last `INVENTORY_STALE_MINUTES` minutes (1, like the old app) are read again, with the page already open. Up to 15 at a time, the oldest first.
- **"Sincronizar agora"**, on the same pages, for the page's characters (up to 15). From a PC, `npm run inventory:sync` reads all of them.
- **A daily Vercel cron** (`vercel.json`, at 6 a.m. Brasília time) calls `/api/cron/inventory-sync` with the `CRON_SECRET` key and reads up to 15 characters nobody looked at in the last hour.

Only one sync runs at a time. If BitJita fails, the previous data stays, and the page says who was not read.

## Rarity

The **Raridade** page (`/rarity`, also "Calcular raridade" on an equipment item's page) answers how much to make to get a piece at a rarity (a Rare Sturdy Woven Shorts, for example) with the chance you choose: 50, 75, 90, 95 or 99%, never 100%. Each craft of a tier rolls the rarity of the piece it takes, or one above; Recraft rolls it again for scrap and a Reforging Solvent, and Scrap turns failures into scrap. The page simulates two strategies side by side, with the game data's chances, yields and costs: "Só no tier final" (every piece goes up; keep, scrap and Recraft only at the target tier) and "Degrau por degrau" (only pieces at the step's rarity go up). Each shows batches by chance step (crafts, Recrafts with their solvents, Scraps), the average and the raw materials, and the scrap your character and counted claims have counts first. "Criar plano" makes a normal plan with batch 1; "Mais um lote" on the plan adds the next one, from the same simulation. "…ou um plano rápido" does the same for a whole set or every tool of a tier (all of them at the rarity, with the chosen chance); in its plan, each piece is ticked once it comes out, and the next batch leaves it out.

## Tasks

The **Tasks** page (`/tasks`) lists the travelers' tasks (not quests). On top, the tasks your character has now, read from BitJita with the inventory. Below, every task of your tier with each traveler, from the game data: the tier is the one your quests unlocked with that traveler (for Heimlich, "The Best Ingredients (I)" unlocks T2, "(II)" T3 and so on; without them, T1). Ramparte has no tiers: each creature's tasks take its own quest, so his go by your level. Travelers sometimes give tasks of lower tiers, too. Each item shows how many you have and how many are missing. The **Inventários** menu at the top picks what counts there, saved for your account: your character and your ticked claims (each can be left out), and the characters of people of your groups you tick (only their character, not their claims).

## Tests

```bash
npm test                      # unit (no database) and integration (test Postgres)
npm run test:unit
npm run typecheck
npm run lint
```

The integration tests erase everything in the test database before each test. They refuse to run if `TEST_DATABASE_URL` is not set or is the dev database.

## Game rules

The app only reads data. It does not modify the game client or automate anything. Inventories come from BitJita's public API: the app never connects to the game servers with a player's token (that drops the player's game session) and stores nobody's token. Sharing a player's token is "account sharing" and gets you banned.

## Conventions (Rails → Next)

The project follows Rails conventions. When in doubt, do what Rails would do.

| Rails | Here |
|---|---|
| RESTful `resources` | Folders in `src/app/(app)/` with resource URLs (`/plans`, `/plans/[id]`, `/recipes`, `/items/[id]`, `/game_player`). Mutations in server actions, one `actions.ts` per resource, with Rails action names (`createPlan`, `updatePlan`, `destroyPlan`). Route handlers (`src/app/api/`) only for what is not a form action: search as you type, the cron and the BitJita sync. Next runs a tab's actions one at a time, so an action of several seconds holds the others and the page looks frozen. |
| Thin controllers | Pages (server components) and actions only read the input, validate, call and render or redirect. Rules live in `src/models/` or `src/services/`. |
| Service objects / POROs | `src/services/<area>/<name>.ts`, one class or module per use case. |
| Models | Prisma has no classes: each table's queries and rules live in `src/models/<model>.ts`. Game data always filters out removed rows with `active` (`removedAt: null`). |
| Strong params + validations | Zod in `src/validators/<resource>.ts`, one schema per resource and action. Invalid input becomes a message in Portuguese, never a 500 error. |
| Migrations | `prisma migrate`. Never edit a migration already applied; create a new one. SQL Prisma cannot express (like a partial index) goes in the migration itself, with a comment. |
| `db/seeds.rb` | Seeders for dev and test only. Game data comes from `npm run game-data:import`. |
| Rake tasks | Scripts in `scripts/`, run with `tsx` through `npm run`. |
| Partials and layouts | App Router layouts and React components with Chakra in `src/components/<area>/`. Client components (`'use client'`) only where there is interaction or Chakra; the page fetches the data and passes plain data. |
| Model and request specs | Vitest: `tests/unit/` without a database and `tests/integration/` with the test Postgres (reset for each test), with fixtures in `tests/fixtures/`. Test the services and models the actions call. |
| Names | Plural snake_case tables (`@@map`), singular PascalCase models, camelCase fields (`@map` to snake_case), snake_case files. Code in English, interface in Portuguese (pt-BR). Item names stay as they come from the game, in English. |

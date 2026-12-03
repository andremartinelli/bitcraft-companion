import { z } from 'zod'
import { CHANCE_STEPS } from '@/services/rarity/batches'
import { METAL_STYLES } from '@/services/plans/quick_plans'
import { RARITY_SETS } from '@/services/rarity/plan_state'
import { STRATEGIES } from '@/services/rarity/simulate'
import { queryInt } from '@/validators/search_params'

export const DEFAULT_CHANCE = 90

const chance = z.coerce
  .number()
  .refine((value) => CHANCE_STEPS.includes(value), 'Escolha uma chance da lista.')

/** GET /rarity?q=&item=&rarity=&chance=: the search, the piece (or set=&tier=&style=) and what to aim for */
export const rarityQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  item: queryInt(1, 2_147_483_647),
  set: z.enum(RARITY_SETS).optional(),
  tier: queryInt(1, 10),
  style: z.enum(METAL_STYLES).optional(),
  /** Index of the rarity: 1 Uncommon ... 5 Mythic */
  rarity: queryInt(1, 5),
  chance: chance.optional(),
})

const MESSAGE = 'Escolha o item, a raridade e a chance de novo.'

/** POST /rarity/plans: "Criar plano" of a strategy */
export const rarityPlanSchema = z.object(
  {
    subject: z.union(
      [
        z.object({ itemId: z.number().int().positive().max(2_147_483_647) }),
        z.object({
          set: z.object({
            key: z.enum(RARITY_SETS),
            tier: z.number().int().min(1).max(10),
            style: z.enum(METAL_STYLES),
          }),
        }),
      ],
      { error: MESSAGE }
    ),
    rarity: z.number({ error: MESSAGE }).int().min(1).max(5),
    strategy: z.enum(STRATEGIES, { error: MESSAGE }),
    chance,
  },
  { error: MESSAGE }
)

/** PATCH /plans/[id]/rarity_pieces/[itemId]: "Já saiu" on a piece of a set */
export const rarityPieceSchema = z.object(
  {
    itemId: z.number().int().positive().max(2_147_483_647),
    done: z.boolean(),
  },
  { error: 'Não deu para marcar essa peça. Recarregue a página.' }
)

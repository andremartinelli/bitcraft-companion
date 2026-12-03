import { z } from 'zod'
import { CHANCE_STEPS } from '@/services/rarity/batches'
import { STRATEGIES } from '@/services/rarity/simulate'
import { queryInt } from '@/validators/search_params'

export const DEFAULT_CHANCE = 90

const chance = z.coerce
  .number()
  .refine((value) => CHANCE_STEPS.includes(value), 'Escolha uma chance da lista.')

/** GET /rarity?q=&item=&rarity=&chance=: the search, the piece and what to aim for */
export const rarityQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  item: queryInt(1, 2_147_483_647),
  /** Index of the rarity: 1 Uncommon ... 5 Mythic */
  rarity: queryInt(1, 5),
  chance: chance.optional(),
})

const MESSAGE = 'Escolha o item, a raridade e a chance de novo.'

/** POST /rarity/plans: "Criar plano" of a strategy */
export const rarityPlanSchema = z.object(
  {
    itemId: z.number({ error: MESSAGE }).int().positive().max(2_147_483_647),
    rarity: z.number({ error: MESSAGE }).int().min(1).max(5),
    strategy: z.enum(STRATEGIES, { error: MESSAGE }),
    chance,
  },
  { error: MESSAGE }
)

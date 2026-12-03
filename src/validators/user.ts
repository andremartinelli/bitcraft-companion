import { z } from 'zod'
import { optionalNick } from '@/validators/game_player'

/** E-mails are stored and compared in lowercase */
export const email = () =>
  z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Informe um e-mail válido.' }).max(254))

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

const password = () =>
  z
    .string({ error: `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.` })
    .min(PASSWORD_MIN, { error: `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.` })
    .max(PASSWORD_MAX, { error: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.` })

/** A new account: the sign-up page and `npm run users:create` */
export const createUserSchema = z.object({
  email: email(),
  fullName: z.string().trim().max(100).optional().nullable(),
  password: password(),
})

/** POST /signup: the account, with the password typed twice and, optionally, the character's nick */
export const signupSchema = z
  .object({
    fullName: z
      .string({ error: 'Informe o seu nome.' })
      .trim()
      .min(1, { error: 'Informe o seu nome.' })
      .max(100, { error: 'O nome pode ter no máximo 100 caracteres.' }),
    email: email(),
    password: password(),
    passwordConfirmation: z.string(),
    gamePlayerUsername: optionalNick(),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    error: 'As senhas não conferem.',
    path: ['passwordConfirmation'],
  })

/** Where the seeds a plan takes and they don't have come from (users.ingredient_seeds) */
export const INGREDIENT_SEEDS_MODES = ['farm', 'upgrade'] as const
export const ingredientSeedsSchema = z.enum(INGREDIENT_SEEDS_MODES)

/** The longest the seed farms may wait, in hours (users.farm_wait_hours); null: no limit */
export const FARM_WAIT_HOURS = [2, 4, 8, 12, 24] as const
export const farmWaitHoursSchema = z
  .number()
  .int()
  .refine((hours) => (FARM_WAIT_HOURS as readonly number[]).includes(hours))
  .nullable()

/** The login form. Only the format here: whether it is right is the login's business */
export const loginSchema = z.object({
  email: email(),
  password: z.string().min(1).max(PASSWORD_MAX),
})

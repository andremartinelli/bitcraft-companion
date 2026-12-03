-- CreateEnum
CREATE TYPE "ingredient_seeds_mode" AS ENUM ('farm', 'upgrade');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "ingredient_seeds" "ingredient_seeds_mode" NOT NULL DEFAULT 'farm';

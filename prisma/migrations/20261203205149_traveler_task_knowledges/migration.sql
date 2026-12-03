-- The traveler tasks follow the game server's rule (roll_task_id): level range
-- and secondary knowledges, read from BitJita, instead of the tiers inferred
-- from completed quest chains. Both dropped columns and the table are derived
-- data: the next game data import and inventory sync fill the new ones.

-- DropForeignKey
ALTER TABLE "task_tier_unlocks" DROP CONSTRAINT "task_tier_unlocks_skill_id_fkey";

-- AlterTable
ALTER TABLE "game_players" DROP COLUMN "completed_quest_chain_ids",
ADD COLUMN     "acquired_knowledge_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "traveler_tasks" ADD COLUMN     "blocking_knowledge_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "max_level" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "required_knowledge_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- DropTable
DROP TABLE "task_tier_unlocks";


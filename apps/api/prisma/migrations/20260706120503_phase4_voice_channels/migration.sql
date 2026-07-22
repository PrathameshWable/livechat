-- AlterEnum
ALTER TYPE "ChannelType" ADD VALUE 'VOICE';

-- AlterTable
ALTER TABLE "channels" ADD COLUMN     "userLimit" INTEGER NOT NULL DEFAULT 0;

-- MIG-6: users.session_version (Doc 4 TBL-1). Bumped on credential change to invalidate other sessions.
ALTER TABLE "users" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 1;

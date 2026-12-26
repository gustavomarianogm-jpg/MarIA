import { router, profileProcedure } from '../trpc';
import { ensureCredits } from '../profile';

export const userRouter = router({
  me: profileProcedure.query(async ({ ctx }) => ({
    ...ctx.profile,
    credits: await ensureCredits(ctx.profile.id),
  })),
});

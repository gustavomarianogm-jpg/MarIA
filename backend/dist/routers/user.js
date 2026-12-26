"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.userRouter = void 0;
const trpc_1 = require("../trpc");
const profile_1 = require("../profile");
exports.userRouter = (0, trpc_1.router)({
    me: trpc_1.profileProcedure.query(async ({ ctx }) => ({
        ...ctx.profile,
        credits: await (0, profile_1.ensureCredits)(ctx.profile.id),
    })),
});

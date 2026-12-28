import express from "express";

import {
  requireAuth,
  verifyCsrfToken,
} from "../middleware/auth";
import { restrictedCors } from "../middleware/cors";
import { AuthenticateRequest } from "../types/users";
import { asyncHandler } from "../utils/asyncHandler";

import { ForbiddenError, UserNotFoundError } from "../constants/errors";
import { userGetByIdSchema } from "../validations/users";
import { deleteUser, findUserById, getUsersPaginated } from "../models/users";
import { searchQueryProps } from "../validations/sites";

const router = express.Router();

router.get(
  "/",
  restrictedCors,
  requireAuth,
  asyncHandler(async (req: AuthenticateRequest, res: express.Response) => {
    if (req.user?.is_admin !== true) {
      throw new ForbiddenError();
    }

    const parsed = searchQueryProps.parse({
      limit: Number(req.query.limit ?? 10),
      offset: Number(req.query.offset ?? 0),
      searchText: String(req.query.searchText ?? ""),
    });

    const users = await getUsersPaginated(parsed);
    res.set("Cache-Control", "private, no-store").status(200).json(users);
  })
);

router.delete(
  "/:user_id",
  restrictedCors,
  requireAuth,
  verifyCsrfToken,
  asyncHandler(async (req: AuthenticateRequest, res: express.Response) => {
    const parsed = userGetByIdSchema.parse(req.params);

    const existingUser = await findUserById(parsed.user_id);
    if (!existingUser) throw new UserNotFoundError(parsed.user_id);

    const isOwnerOrAdmin =
      req.user &&
      (req.user.user_id === existingUser.user_id || req.user.is_admin);

    if (!isOwnerOrAdmin) throw new ForbiddenError();

    const deletedUser = await deleteUser(parsed.user_id, req.user!.user_id);

    if (!deletedUser) throw new ForbiddenError();

    if (req.user!.user_id === deletedUser.user_id) {
      const COOKIE_NAME = process.env.COOKIE_NAME!;
      res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        path: "/",
      });
    }

    res.set("Cache-Control", "private, no-store").status(200).json({
      user_id: deletedUser.user_id,
      name: deletedUser.name,
      email: deletedUser.email,
      is_admin: deletedUser.is_admin === true,
      picture: deletedUser.picture ?? undefined,
    });
  })
);

export default router;

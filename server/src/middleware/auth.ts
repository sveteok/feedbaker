import express from "express";
import jwt from "jsonwebtoken";
import MESSAGES from "../constants/messages";

import { AuthenticateRequest } from "../types/users";
import { findUserById } from "../models/users";

export const verifyCsrfToken = (
  req: AuthenticateRequest,
  res: express.Response,
  next: express.NextFunction
) => {
  const COOKIE_NAME = process.env.COOKIE_NAME!;
  const authToken = req.cookies[COOKIE_NAME];

  if (!authToken) {
    return next();
  }

  const csrfHeader = req.headers["x-csrf-token"];
  const csrfCookie = req.cookies["XSRF-TOKEN"];

  if (!csrfHeader || csrfHeader !== csrfCookie) {
    return res.status(403).json({ error: "Invalid CSRF token" });
  }

  next();
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function authenticate(required: boolean) {
  return async (req: AuthenticateRequest, res: express.Response, next: express.NextFunction) => {
    const token = req.cookies[process.env.COOKIE_NAME!];
    const unauthorized = () => {
      if (!required) return next();
      return res.set("Cache-Control", "private, no-store")
        .status(401).json({ error: "Authentication required" });
    };
    if (!token) return unauthorized();

    const secret = process.env.JWT_SECRET;
    if (!secret) return next(new Error(MESSAGES.SECRET_ENV_NOT_SET));

    let claims;
    try {
      claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) return unauthorized();
      return next(error);
    }

    if (
      typeof claims === "string" ||
      typeof claims.user_id !== "string" ||
      !uuid.test(claims.user_id) ||
      typeof claims.exp !== "number"
    ) return unauthorized();

    try {
      const current = await findUserById(claims.user_id);
      if (!current) return unauthorized();
      // Identity is signed. Account details and privileges come from PostgreSQL.
      req.user = { ...current, picture: current.picture ?? undefined, exp: claims.exp };
    } catch {
      console.error("Authentication database lookup failed");
      return res.set("Cache-Control", "private, no-store")
        .status(503).json({ error: "Unable to verify current permissions" });
    }

    next();
  };
}

export const optionalAuth = authenticate(false);
export const requireAuth = authenticate(true);

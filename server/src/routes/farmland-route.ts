import express from "express";
import { Analyse, ChangeDetection } from "../controllers/farmland-controller.js";
import { validate } from "../middlewares/validate-middleware.js";
import { changeDetectionSchema, polygonSchema } from "../validations/farmland-validation.js";
import { createRateLimiter } from "../middlewares/rate-limiter.js";
const router = express.Router();

const Limiter = createRateLimiter({
  points: 5,
  duration: 60,
  blockDuration: 120,
  keyPrefix: "polygon_analyse",
});

const ChangeDetectionLimiter = createRateLimiter({
  points: 5,
  duration: 60,
  blockDuration: 120,
  keyPrefix: "farmland_change",
});

router.route("/analyse").post(Limiter,validate(polygonSchema), Analyse);
router.route("/change").post(ChangeDetectionLimiter, validate(changeDetectionSchema), ChangeDetection);

export default router;
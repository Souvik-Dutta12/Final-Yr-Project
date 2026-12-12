import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import type { ChangeDetectionSchema, PolygonSchema } from "../validations/farmland-validation.js";
import type { Request, Response } from "express";
import addJobForEndpoint, { queueNameFromEndpoint, getJobFromQueue, waitForJobResult } from "../services/queue-service.js";
import { get, set, getPending, setPending, delPending, makeCacheKey } from "../services/cache-service.js";

type PolygonRequest = Request<{}, {}, PolygonSchema>;
type ChangeDetectionRequest = Request<{}, {}, ChangeDetectionSchema>;

const Analyse = asyncHandler(async (req: PolygonRequest, res: Response): Promise<Object> => {
  const { polygon } = req.body;
  if (!polygon) {
    console.error("[farmland] Farmland polygon validation failed");
    throw new ApiError(400, "Polygon is required!");
  }

  const endpoint = "/analyse";
  const cacheKey = makeCacheKey(endpoint, { polygon });

  const cached = await get(cacheKey);
  if (cached) {
    console.log("[farmland] Farmland analysis returned from cache");
    return res.status(200).json(new ApiResponse(200, cached, "Farmland analyse (cached)"));
  }

  const pending = await getPending(cacheKey);
  if (pending) {
    const queueName = queueNameFromEndpoint(endpoint);
    const existingJob = await getJobFromQueue(queueName, pending);
    if (existingJob) {
      try {
        const result = await waitForJobResult(existingJob);
        await set(cacheKey, result);
        await delPending(cacheKey);
        console.log(`[farmland] Job ${existingJob.id} completed successfully for farmland analysis`);
        return res.status(200).json(new ApiResponse(200, result, "Farmland analyse completed"));
      } catch (err) {
        console.error(`[farmland] Job ${existingJob.id} failed for farmland analysis`);
        await delPending(cacheKey);
        throw err;
      }
    }
  }

  const job = await addJobForEndpoint(endpoint, "POST", { polygon });
  console.log(`[farmland] Job ${job.id} queued for farmland analysis`);
  await setPending(cacheKey, String(job.id));
  try {
    const result = await waitForJobResult(job);
    await set(cacheKey, result);
    await delPending(cacheKey);
    console.log(`[farmland] Job ${job.id} completed successfully for farmland analysis`);
    return res.status(200).json(new ApiResponse(200, result, "Farmland analyse completed"));
  } catch (err) {
    console.error(`[farmland] Job ${job.id} failed for farmland analysis`);
    await delPending(cacheKey);
    throw err;
  }
});

const ChangeDetection = asyncHandler(async (req: ChangeDetectionRequest, res: Response): Promise<Object> => {
  const { polygon, date_from, date_to } = req.body;
  const endpoint = "/change";
  const payload = { polygon, date_from, date_to };
  const cacheKey = makeCacheKey(endpoint, payload);

  const cached = await get(cacheKey);
  if (cached) {
    console.log("[farmland] Farmland change detection returned from cache");
    return res.status(200).json(new ApiResponse(200, cached, "Change detection (cached)"));
  }

  const pending = await getPending(cacheKey);
  if (pending) {
    const queueName = queueNameFromEndpoint(endpoint);
    const existingJob = await getJobFromQueue(queueName, pending);
    if (existingJob) {
      try {
        const result = await waitForJobResult(existingJob);
        await set(cacheKey, result);
        await delPending(cacheKey);
        console.log(`[farmland] Job ${existingJob.id} completed successfully for farmland change detection`);
        return res.status(200).json(new ApiResponse(200, result, "Change detection completed"));
      } catch (err) {
        console.error(`[farmland] Job ${existingJob.id} failed for farmland change detection`);
        await delPending(cacheKey);
        throw err;
      }
    }
  }

  const job = await addJobForEndpoint(endpoint, "POST", payload);
  console.log(`[farmland] Job ${job.id} queued for farmland change detection`);
  await setPending(cacheKey, String(job.id));
  try {
    const result = await waitForJobResult(job);
    await set(cacheKey, result);
    await delPending(cacheKey);
    console.log(`[farmland] Job ${job.id} completed successfully for farmland change detection`);
    return res.status(200).json(new ApiResponse(200, result, "Change detection completed"));
  } catch (err) {
    console.error(`[farmland] Job ${job.id} failed for farmland change detection`);
    await delPending(cacheKey);
    throw err;
  }
});

export { Analyse, ChangeDetection };

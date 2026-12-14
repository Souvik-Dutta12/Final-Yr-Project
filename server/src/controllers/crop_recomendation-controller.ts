import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import type { Response, Request } from "express";
import type {
  CropInsightsInput,
  CropInsightsPolygonSchema,
} from "../validations/crop-validation.js";
import addJobForEndpoint, { queueNameFromEndpoint, getJobFromQueue, waitForJobResult } from "../services/queue-service.js";
import { get, set, getPending, setPending, delPending, makeCacheKey } from "../services/cache-service.js";

type CropRequest = Request<{}, {}, CropInsightsInput>;
type CropRequestPolygon = Request<{}, {}, CropInsightsPolygonSchema>;

const cropInsights = asyncHandler(
  async (req: CropRequest, res: Response): Promise<Object> => {
    const { features } = req.body;
    if (!features) {
      console.error("[crop] Crop insights feature validation failed");
      throw new ApiError(400, "Features are required!");
    }

    const endpoint = "/crops-reccomendation/crop-insights";
    const cacheKey = makeCacheKey(endpoint, { features });

    const cached = await get(cacheKey);
    if (cached) {
      console.log("[crop] Crop insights lookup returned from cache");
      return res.status(200).json(new ApiResponse(200, cached, "Crop insights (cached)"));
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
          console.log(`[crop] Job ${existingJob.id} completed successfully for crop insights`);
          return res.status(200).json(new ApiResponse(200, result, "Crop insights completed"));
        } catch (err) {
          console.error(`[crop] Job ${existingJob.id} failed for crop insights`);
          await delPending(cacheKey);
          throw err;
        }
      }
    }

    const job = await addJobForEndpoint(endpoint, "POST", { features });
    console.log(`[crop] Job ${job.id} queued for crop insights`);
    await setPending(cacheKey, String(job.id));
    try {
      const result = await waitForJobResult(job);
      await set(cacheKey, result);
      await delPending(cacheKey);
      console.log(`[crop] Job ${job.id} completed successfully for crop insights`);
      return res.status(200).json(new ApiResponse(200, result, "Crop insights completed"));
    } catch (err) {
      console.error(`[crop] Job ${job.id} failed for crop insights`);
      await delPending(cacheKey);
      throw err;
    }
  },
);

const cropInsightsPolygon = asyncHandler(
  async (req: CropRequestPolygon, res: Response): Promise<Object> => {
    const URL = process.env.URL;
    const { soil_data } = req.body;
    if (!soil_data) {
      console.error("[crop] Crop polygon soil data validation failed");
      throw new ApiError(400, "Features or Types are required!");
    }

    const endpoint = "/crops-reccomendation/crop-insights/polygon";
    const cacheKey = makeCacheKey(endpoint, { soil_data });

    const cached = await get(cacheKey);
    if (cached) {
      console.log("[crop] Crop polygon insights lookup returned from cache");
      return res.status(200).json(new ApiResponse(200, cached, "Crop polygon insights (cached)"));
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
          console.log(`[crop] Job ${existingJob.id} completed successfully for crop polygon insights`);
          return res.status(200).json(new ApiResponse(200, result, "Crop polygon insights completed"));
        } catch (err) {
          console.error(`[crop] Job ${existingJob.id} failed for crop polygon insights`);
          await delPending(cacheKey);
          throw err;
        }
      }
    }

    const job2 = await addJobForEndpoint(endpoint, "POST", { soil_data });
    console.log(`[crop] Job ${job2.id} queued for crop polygon insights`);
    await setPending(cacheKey, String(job2.id));
    try {
      const result = await waitForJobResult(job2);
      await set(cacheKey, result);
      await delPending(cacheKey);
      console.log(`[crop] Job ${job2.id} completed successfully for crop polygon insights`);
      return res.status(200).json(new ApiResponse(200, result, "Crop polygon insights completed"));
    } catch (err) {
      console.error(`[crop] Job ${job2.id} failed for crop polygon insights`);
      await delPending(cacheKey);
      throw err;
    }
  },
);

export { cropInsights, cropInsightsPolygon };

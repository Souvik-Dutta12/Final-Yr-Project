import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import addJobForEndpoint, { queueNameFromEndpoint, getJobFromQueue, waitForJobResult } from "../services/queue-service.js";
import { get, set, getPending, setPending, delPending, makeCacheKey } from "../services/cache-service.js";

const LatLonSoilType = asyncHandler(async (req, res) => {
  const { lat, lon } = req.query;
  if (!lat || !lon) {
    console.error("[soil] Soil latitude and longitude validation failed");
    throw new ApiError(400, "Latitude and Longitude required");
  }

  const job = await addJobForEndpoint("/soil/", "GET", undefined, {
    lat: String(lat),
    lon: String(lon),
  });
  console.log(`[soil] Job ${job.id} queued for latitude and longitude soil lookup`);
  // Use cache key for this request
  const cacheKey = makeCacheKey("/soil/", undefined, { lat: String(lat), lon: String(lon) });

  // Check cache
  const cached = await get(cacheKey);
  if (cached) {
    console.log("[soil] Latitude and longitude soil lookup returned from cache");
    return res.status(200).json(new ApiResponse(200, cached, "Soil lookup (cached)"));
  }

  // If another job is pending for same key, wait for it
  const pending = await getPending(cacheKey);
  if (pending) {
    const queueName = queueNameFromEndpoint("/soil/");
    const existingJob = await getJobFromQueue(queueName, pending);
    if (existingJob) {
      try {
        const result = await waitForJobResult(existingJob);
        await set(cacheKey, result);
        await delPending(cacheKey);
        console.log(`[soil] Job ${existingJob.id} completed successfully for latitude and longitude soil lookup`);
        return res.status(200).json(new ApiResponse(200, result, "Soil lookup completed"));
      } catch (err) {
        console.error(`[soil] Job ${existingJob.id} failed for latitude and longitude soil lookup`);
        await delPending(cacheKey);
        throw err;
      }
    }
  }

  // No cache and no pending job -> enqueue and wait
  const job2 = job;
  await setPending(cacheKey, String(job2.id));
  try {
    const result = await waitForJobResult(job2);
    await set(cacheKey, result);
    await delPending(cacheKey);
    console.log(`[soil] Job ${job2.id} completed successfully for latitude and longitude soil lookup`);
    return res.status(200).json(new ApiResponse(200, result, "Soil lookup completed"));
  } catch (err) {
    console.error(`[soil] Job ${job2.id} failed for latitude and longitude soil lookup`);
    await delPending(cacheKey);
    throw err;
  }
});

const PolygonSoilType = asyncHandler(async (req, res) => {
  const { polygon } = req.body;
  if (!polygon || !polygon.coordinates) {
    console.error("[soil] Soil polygon validation failed");
    throw new ApiError(400, "Polygon coordinates are required!");
  }

  if (polygon.coordinates[0].length < 3) {
    console.error("[soil] Soil polygon coordinate validation failed");
    throw new ApiError(400, "At least 3 coordinates are required");
  }

  const endpoint = "/soil/polygon";
  const cacheKey = makeCacheKey(endpoint, { polygon });

  const cached = await get(cacheKey);
  if (cached) {
    console.log("[soil] Soil polygon lookup returned from cache");
    return res.status(200).json(new ApiResponse(200, cached, "Soil polygon (cached)"));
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
        console.log(`[soil] Job ${existingJob.id} completed successfully for soil polygon lookup`);
        return res.status(200).json(new ApiResponse(200, result, "Soil polygon lookup completed"));
      } catch (err) {
        console.error(`[soil] Job ${existingJob.id} failed for soil polygon lookup`);
        await delPending(cacheKey);
        throw err;
      }
    }
  }

  const job3 = await addJobForEndpoint(endpoint, "POST", { polygon });
  console.log(`[soil] Job ${job3.id} queued for soil polygon lookup`);
  await setPending(cacheKey, String(job3.id));
  try {
    const result = await waitForJobResult(job3);
    await set(cacheKey, result);
    await delPending(cacheKey);
    console.log(`[soil] Job ${job3.id} completed successfully for soil polygon lookup`);
    return res.status(200).json(new ApiResponse(200, result, "Soil polygon lookup completed"));
  } catch (err) {
    console.error(`[soil] Job ${job3.id} failed for soil polygon lookup`);
    await delPending(cacheKey);
    throw err;
  }
});

export { LatLonSoilType, PolygonSoilType };

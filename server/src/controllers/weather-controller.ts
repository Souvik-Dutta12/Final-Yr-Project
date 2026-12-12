import axios from "axios";
import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";

const getWeather = asyncHandler(async (req: Request, res: Response): Promise<Object> => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    console.error("[weather] Weather coordinates validation failed");
    throw new ApiError(400, "Valid latitude and longitude are required");
  }

  try {
    const response = await axios.get("https://api.open-meteo.com/v1/forecast", {
      params: {
        latitude: lat,
        longitude: lon,
        current: "temperature_2m,relative_humidity_2m",
        daily: "precipitation_sum",
        timezone: "auto",
        forecast_days: 7,
      },
      timeout: 20_000,
    });

    const data = response.data;
    const result = {
      temperature: data.current?.temperature_2m ?? null,
      humidity: data.current?.relative_humidity_2m ?? null,
      rainfall: Array.isArray(data.daily?.precipitation_sum)
        ? data.daily.precipitation_sum.reduce((sum: number, value: number | null) => sum + (value || 0), 0)
        : null,
    };

    console.log("[weather] Weather lookup completed successfully");
    return res.status(200).json(new ApiResponse(200, result, "Weather lookup completed"));
  } catch (err) {
    console.error("[weather] Weather lookup failed");
    throw err;
  }
});

export { getWeather };

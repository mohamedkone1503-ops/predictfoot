import type { DataProvider } from "../types";
import { demoProvider } from "./demo";
import { footballDataProvider } from "./footballData";

/** Real data when FOOTBALL_DATA_API_KEY is set, demo data otherwise. */
export function provider(): DataProvider {
  return process.env.FOOTBALL_DATA_API_KEY ? footballDataProvider : demoProvider;
}

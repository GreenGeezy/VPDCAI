import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("ai housekeeping", { hours: 1 }, internal.ai.cleanup, {});
export default crons;

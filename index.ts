import express from "express";
import bundledApp from "./server/vercel/entry.js";

const app = express();
app.use(bundledApp);

export default app;

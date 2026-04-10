import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import poolRouter from "./pool.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(poolRouter);

export default router;

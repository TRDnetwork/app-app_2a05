import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { config } from './config';
import authRoutes from './routes/auth';
import shiftsRoutes from './routes/shifts';
import shiftSwapsRoutes from './routes/shift-swaps';
import searchRoutes from './routes/search';
import payrollRoutes from './routes/payroll';
import auditLogsRoutes from './routes/audit-logs';
import billingRoutes from './routes/billing';
import notificationsRoutes from './routes/notifications';
import adminRoutes from './routes/admin';
import documentsRoutes from './routes/documents'; // New RAG routes
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';

dotenv.config();

const app = express();

// Built-in middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// CORS
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}));

// Request logging
app.use(requestLogger);

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/shifts', shiftsRoutes);
app.use('/api/shift-swaps', shiftSwapsRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/audit-logs', auditLogsRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', documentsRoutes); // Mount RAG routes at /api

// Error handling
app.use(errorHandler);

export default app;
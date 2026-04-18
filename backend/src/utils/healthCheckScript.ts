#!/usr/bin/env node
import axios from 'axios';
import fs from 'fs';
import path from 'path';

const API_URL = process.env.HEALTH_CHECK_API_URL || 'http://localhost:3001';
const LOG_FILE = path.join(__dirname, '../../logs/health-check.log');

async function runHealthCheck() {
  const timestamp = new Date().toISOString();
  let status = 'passed';
  const results: Record<string, any> = {};

  try {
    // Check main health endpoint
    const healthRes = await axios.get(`${API_URL}/api/health`);
    results.health = healthRes.data;

    // Check database connection
    const dbRes = await axios.get(`${API_URL}/api/health/db`);
    results.db = dbRes.data;

    // Check dependencies
    const depsRes = await axios.get(`${API_URL}/api/health/deps`);
    results.deps = depsRes.data;

    // Overall status
    if (
      healthRes.data.status !== 'ok' ||
      dbRes.data.status !== 'ok' ||
      depsRes.data.status !== 'ok'
    ) {
      status = 'failed';
    }
  } catch (error: any) {
    status = 'failed';
    results.error = {
      message: error.message,
      code: error.code,
      response: error.response?.data,
    };
  }

  // Log result
  const logEntry = {
    timestamp,
    status,
    results,
  };

  const logLine = JSON.stringify(logEntry) + '\n';
  fs.appendFileSync(LOG_FILE, logLine);

  // Exit with error code if failed
  if (status === 'failed') {
    console.error(`Health check failed at ${timestamp}`);
    process.exit(1);
  } else {
    console.log(`Health check passed at ${timestamp}`);
    process.exit(0);
  }
}

// Run if called directly
if (require.main === module) {
  runHealthCheck().catch(console.error);
}

export { runHealthCheck };
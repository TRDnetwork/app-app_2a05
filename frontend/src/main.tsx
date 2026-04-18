import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import { BrowserTracing } from '@sentry/tracing';
import { useLocation, useNavigationType, createRoutesFromChildren, matchRoutes } from 'react-router-dom';
import App from './App';
import ErrorBoundary from './components/common/ErrorBoundary';

// Initialize Sentry
Sentry.init({
  dsn: '/* SENTRY_DSN */',
  environment: import.meta.env.MODE,
  release: `shiftpilot-frontend@${import.meta.env.PACKAGE_VERSION || '1.0.0'}`,
  integrations: [
    new BrowserTracing({
      routingInstrumentation: Sentry.reactRouterV6Instrumentation(
        React.useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes
      ),
    }),
    new Sentry.Replay(),
  ],
  tracesSampleRate: 0.1,
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  beforeSend(event) {
    // Filter out sensitive data
    if (event.request?.url?.includes('magiclink')) {
      delete event.request?.cookies;
      delete event.request?.headers?.['Authorization'];
    }
    return event;
  },
});

// Web Vitals tracking
const vitalsUrl = 'https://vitals.vercel-analytics.com/v1/vitals';

function sendToVitals(metric: any) {
  const body = JSON.stringify(metric);
  if (navigator.sendBeacon) {
    navigator.sendBeacon(vitalsUrl, body);
  } else {
    fetch(vitalsUrl, { body, method: 'POST', keepalive: true });
  }
}

// Track Web Vitals
import { getLCP, getFID, getCLS, getFCP, getTTFB } from 'web-vitals';

[getLCP, getFID, getCLS, getFCP, getTTFB].forEach(metric => {
  metric(sendToVitals);
});

// Render app with error boundary
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Sentry.ErrorBoundary fallback={<p>An error has occurred</p>}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
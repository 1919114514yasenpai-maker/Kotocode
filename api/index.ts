import { createApiApp } from '../src/server/apiApp';

const app = createApiApp({
  runtime: 'vercel',
  wsSignal: false,
});

export default app;

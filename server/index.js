import { createPokerServer } from './app.js';
import { CLIENT_ORIGINS, PORT } from './config.js';

const server = createPokerServer({ clientOrigins: CLIENT_ORIGINS });
const port = await server.listen(PORT);
console.log(`[server] listening on ${port} (client origins: ${CLIENT_ORIGINS.join(', ')})`);

const shutdown = async () => {
  await server.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

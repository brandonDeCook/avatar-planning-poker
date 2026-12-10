// Settings read from the environment. App Service sets PORT and CLIENT_ORIGINS
// (M6); locally the defaults match `npm run dev` in client/.

export const PORT = Number(process.env.PORT) || 5200;

/** Browser origins allowed to open a socket, comma-separated. */
export const CLIENT_ORIGINS = parseOrigins(process.env.CLIENT_ORIGINS)
  ?? ['http://localhost:3200', 'http://127.0.0.1:3200'];

export function parseOrigins(value) {
  if (!value) return null;
  const origins = value.split(',').map(s => s.trim()).filter(Boolean);
  return origins.length > 0 ? origins : null;
}
